import { arenas, parts } from './content'
import { copyMeasurements } from './sim/measurements'
import type { ImpactEvent, MatchConfig, PartState, ReplayFrame } from './shared'
export interface Recording {
  version: 1
  config: MatchConfig
  frames: ReplayFrame[]
  /** Actual opening condition for diagnostics when rolling storage trims the first keys. */
  initial?: ReplayFrame
  player: number
  date: number
}
// v1 batches non-destructive contacts between two stored keys. Presentation
// follows their source ticks while state and poses still follow seek().
export type Cue = Pick<ReplayFrame, 'tick' | 'events'>
export function timeline(record: Recording): Cue[] {
  const byTick = new Map<number, Cue>()
  const ids = new Set<string>()
  for (const f of record.frames)
    for (const e of f.events) {
      if (ids.has(e.id) || e.tick < record.frames[0].tick || e.tick > f.tick) continue
      ids.add(e.id)
      let key = byTick.get(e.tick)
      if (!key) byTick.set(e.tick, (key = { tick: e.tick, events: [] }))
      key.events.push(e)
    }
  return [...byTick.values()].sort((a, b) => a.tick - b.tick)
}
export function collectCues(keys: readonly Cue[], from: number, to: number, out: ImpactEvent[]) {
  if (to <= from || !keys.length) return
  let l = 0,
    r = keys.length
  while (l < r) {
    const mid = (l + r) >>> 1
    if (keys[mid].tick <= from) l = mid + 1
    else r = mid
  }
  for (; l < keys.length && keys[l].tick <= to; l++) out.push(...keys[l].events)
}
export class Recorder {
  record: Recording
  pending: ImpactEvent[] = []
  recent: ReplayFrame[] = []
  constructor(config: MatchConfig, player: number) {
    this.record = { version: 1, config, frames: [], player, date: Date.now() }
  }
  take(f: ReplayFrame) {
    const frames = this.record.frames
    this.recent.push(f)
    if (this.recent.length > 300) this.recent.shift()
    this.pending.push(...f.events)
    const last = frames.at(-1)
    if (last && f.tick - last.tick < 6 && !f.done && !f.events.some((e) => e.kind === 'detach')) return
    const saved = { ...f, events: this.pending }
    if (last && last.tick === f.tick) {
      saved.events = last.events.concat(saved.events)
      frames.pop()
    }
    this.pending = []
    frames.push(saved)
    // Bounded even during un-timed testing. Preserve the latest six minutes.
    if (frames.length > 3600) {
      this.record.initial ??= frames[0]
      frames.splice(0, 120)
    }
  }
}
// A render-only endpoint. Keep the earlier telemetry (including audio RPM)
// until its tick, but let the renderer reconstruct fast motion between keys.
export type PosePart = PartState & { nextRpm?: number }
export function seek(record: Recording, tick: number) {
  const a = record.frames
  let l = 0,
    r = a.length - 1
  while (l < r) {
    const mid = (l + r) >> 1
    if (a[mid].tick < tick) l = mid + 1
    else r = mid
  }
  const next = a[l],
    prev = a[Math.max(0, l - 1)]
  if (next.tick <= tick || next === prev) return { frame: next, pose: next, prev: next, alpha: 1 }
  // Only blend transforms. Hold earlier damage, links, scores and event timing
  // until the recorded tick. A separation switches topology without a cross-fade.
  const pose: ReplayFrame = {
    ...prev,
    tick: next.tick,
    robots: prev.robots.map((bot, i) => {
      const target = next.robots[i]
      return {
        ...bot,
        p: target.p,
        q: target.q,
        parts: bot.parts.map((part, j) => {
          const dest = target.parts[j]
          if (dest.detached !== part.detached) return part
          // Retain the last measured forces only for in-memory keys. Serialized v1 frames stay unchanged.
          const sampled: PosePart = {
            ...part,
            p: dest.p,
            q: dest.q,
            jaws: dest.jaws,
            angle: dest.angle,
            nextRpm: dest.rpm,
          }
          copyMeasurements(part, sampled)
          return sampled
        }),
      }
    }),
    hazards: prev.hazards.map((h, i) =>
      next.hazards[i]?.id === h.id ? { ...h, p: next.hazards[i].p, q: next.hazards[i].q } : h,
    ),
  }
  return { frame: prev, pose, prev, alpha: (tick - prev.tick) / (next.tick - prev.tick) }
}
function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('overload-races', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('clips')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
export async function archive(record: Recording) {
  const db = await open()
  try {
    const store = db.transaction('clips', 'readwrite'),
      table = store.objectStore('clips')
    table.put(record, record.date)
    const keys = table.getAllKeys()
    keys.onsuccess = () => keys.result.slice(0, -2).forEach((k) => table.delete(k))
    await new Promise<void>((ok, no) => {
      store.oncomplete = () => ok()
      store.onabort = () => no(store.error)
    })
  } finally {
    db.close()
  }
}
// IndexedDB snapshots from older v1 builds lack per-frame connections. Keep
// those recordings, but never hand a truncated pose/roster to Stage or seek().
export function playable(record: Recording | undefined) {
  if (!record || record.version !== 1 || !Array.isArray(record.frames) || !record.frames.length) return false
  const { config, player, frames } = record
  const bots = config?.robots
  if (
    !Array.isArray(bots) ||
    !Number.isInteger(player) ||
    !bots[player] ||
    !Number.isInteger(config.arena) ||
    !arenas[config.arena] ||
    !Number.isFinite(config.duration)
  )
    return false
  const vec = (v: number[], n = 3) => Array.isArray(v) && v.length === n && v.every(Number.isFinite)
  const pose = (v: { p: number[]; q: number[] }) => v && vec(v.p) && vec(v.q, 4)
  if (
    !bots.every(
      (bp) =>
        Array.isArray(bp?.parts) &&
        bp.parts.length &&
        bp.parts.every((p) => p && Object.hasOwn(parts, p.type) && vec(p.p) && vec(p.rot)),
    )
  )
    return false
  return frames.every(
    (f, k) =>
      Number.isInteger(f?.tick) &&
      (k === 0 || f.tick > frames[k - 1].tick) &&
      Array.isArray(f.events) &&
      f.events.every((e) => e && vec(e.p) && vec(e.n) && Number.isFinite(e.impulse)) &&
      Array.isArray(f.hazards) &&
      f.hazards.every((h) => pose(h) && vec(h.size)) &&
      Array.isArray(f.robots) &&
      f.robots.length === bots.length &&
      f.robots.every(
        (r, i) =>
          pose(r) &&
          vec(r.com) &&
          vec(r.v) &&
          vec(r.w) &&
          Number.isFinite(r.mass) &&
          (r.connections == null || Array.isArray(r.connections)) &&
          Array.isArray(r.parts) &&
          r.parts.length === bots[i].parts.length &&
          r.parts.every(
            (p, j) =>
              pose(p) &&
              p.id === bots[i].parts[j].id &&
              Number.isFinite(p.hp) &&
              (!p.jaws || (Array.isArray(p.jaws) && p.jaws.length === 2 && p.jaws.every(pose))) &&
              Array.isArray(p.dents) &&
              p.dents.every(
                (d) => d && vec(d.p) && vec(d.n) && Number.isFinite(d.depth) && Number.isFinite(d.radius),
              ),
          ),
      ),
  )
}
export async function latest() {
  const db = await open()
  try {
    return await new Promise<Recording | undefined>((ok, no) => {
      const r = db.transaction('clips').objectStore('clips').openCursor(null, 'prev')
      r.onsuccess = () => {
        const cursor = r.result
        if (!cursor) return ok(undefined)
        if (playable(cursor.value)) return ok(cursor.value)
        cursor.continue()
      }
      r.onerror = () => no(r.error)
    })
  } finally {
    db.close()
  }
}
export const speedOf = (f: ReplayFrame, i = 0) => Math.hypot(...f.robots[i].v)
export const rpmOf = (f: ReplayFrame, i = 0) => Math.max(0, ...f.robots[i].parts.map((p) => Math.abs(p.rpm)))
export function sample(f: ReplayFrame, i = 0) {
  const r = f.robots[i]
  return [
    f.tick / 60,
    speedOf(f, i),
    rpmOf(f, i),
    r.energy / 1000,
    r.temp,
    f.events.reduce(
      (peak, e) => (e.robot === i && e.kind !== 'landing' ? Math.max(peak, e.impulse) : peak),
      0,
    ),
    r.mass,
  ]
}
export function exportData(frames: ReplayFrame[], i: number) {
  const data = [
    's,m/s,rpm,kJ,degC,Ns,kg',
    ...frames.map((f) =>
      sample(f, i)
        .map((n) => n.toFixed(3))
        .join(','),
    ),
  ]
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([data.join('\n')], { type: 'text/csv' }))
  a.download = 'overload-' + Date.now() + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
