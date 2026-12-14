/** IndexedDB serializes readwrite transactions on a store, including across tabs.
 * The mutation runs synchronously inside onsuccess. A failed commit is never
 * acknowledged as a purchase. If storage is unavailable, the session can
 * continue in memory, explicitly marked volatile and exportable.
 */
export type StorageState = 'ok' | 'backup' | 'volatile' | 'writeFailed'

export class ProfileStore<T extends { revision: number }> {
  private db?: IDBDatabase
  private channel?: BroadcastChannel
  private current: T
  private state: StorageState = 'ok'
  private started?: Promise<T>
  private listeners = new Set<() => void>()

  constructor(
    private readonly create: () => T,
    private readonly parse: (data: unknown) => T,
  ) {
    this.current = create()
  }

  snapshot = () => this.current
  status = () => this.state
  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }
  private emit() {
    for (const fn of this.listeners) fn()
  }
  private restore(data: unknown): T | undefined {
    try {
      return this.parse(data)
    } catch {
      return undefined
    }
  }

  init = () => (this.started ??= this.open())
  private async open() {
    try {
      this.db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('overload-workshop', 1)
        req.onupgradeneeded = () => req.result.createObjectStore('saves')
        req.onblocked = req.onerror = () => reject(new Error('storage'))
        req.onsuccess = () => resolve(req.result)
      })
      this.db.onversionchange = () => {
        this.db?.close()
        this.db = undefined
        this.state = 'volatile'
        this.emit()
      }
      await this.refresh()
      if (this.db && typeof BroadcastChannel !== 'undefined') {
        this.channel = new BroadcastChannel('overload-workshop')
        this.channel.onmessage = () => {
          this.refresh().catch(() => {
            this.state = 'writeFailed'
            this.emit()
          })
        }
      }
    } catch {
      this.db?.close()
      this.db = undefined
      this.state = 'volatile'
      this.emit()
    }
    return this.current
  }

  private refresh() {
    return new Promise<void>((resolve, reject) => {
      if (!this.db) return resolve()
      const tx = this.db.transaction('saves', 'readonly')
      const store = tx.objectStore('saves')
      const active = store.get('current')
      const backup = store.get('backup')
      tx.onabort = () => reject(tx.error)
      tx.oncomplete = () => {
        const saved = this.restore(active.result)
        const restored = saved ?? this.restore(backup.result)
        if (restored && restored.revision >= this.current.revision) this.current = restored
        // Neither slot parsed. Keep both originals for recovery instead of
        // overwriting them with the default career on the next purchase.
        if (!restored && (active.result !== undefined || backup.result !== undefined)) {
          this.db?.close()
          this.db = undefined
          this.state = 'volatile'
        } else if (!saved && restored) this.state = 'backup'
        else if (saved) this.state = 'ok'
        this.emit()
        resolve()
      }
    })
  }

  update = async (change: (draft: T) => void): Promise<T> => {
    await this.init()
    const mutate = (before: T) => {
      const draft = structuredClone(before)
      change(draft)
      draft.revision = before.revision + 1
      return this.parse(draft)
    }
    if (!this.db) {
      this.current = mutate(this.current)
      this.emit()
      return this.current
    }
    return new Promise<T>((resolve, reject) => {
      const tx = this.db!.transaction('saves', 'readwrite')
      const store = tx.objectStore('saves')
      const req = store.get('current')
      let next: T
      let problem: unknown
      req.onsuccess = () => {
        const before = this.restore(req.result) ?? this.current
        try {
          next = mutate(before)
          store.put(before, 'backup')
          store.put(next, 'current')
        } catch (e) {
          problem = e
          tx.abort()
        }
      }
      tx.onabort = () => {
        if (!problem) {
          this.state = 'writeFailed'
          this.emit()
        }
        reject(problem ?? new Error('storage'))
      }
      tx.oncomplete = () => {
        this.current = next
        this.state = 'ok'
        this.emit()
        this.channel?.postMessage(next.revision)
        resolve(next)
      }
    })
  }
}
