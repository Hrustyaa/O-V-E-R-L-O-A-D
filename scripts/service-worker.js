// scripts/cache.mjs prefixes this script with the release ID and SHA-256 of every file.
const scope = self.registration.scope
const prefix = 'overload:' + scope + '|'
const cacheName = prefix + version
const entry = new URL('index.html', scope).href
const isEntry = (url) => url === scope || url === entry

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      // addAll commits as a unit. Reject HTML fallbacks, stale responses and partial deployments.
      const cache = await caches.open(cacheName)
      const requests = Object.entries(integrity).map(
        ([path, digest]) => new Request(new URL(path, scope), { cache: 'reload', integrity: digest }),
      )
      try {
        await cache.addAll(requests)
      } catch (error) {
        // An aborted update must leave the last complete release available offline.
        await caches.delete(cacheName)
        throw error
      }
      await self.skipWaiting()
    })(),
  )
})

async function retireOldCaches() {
  let legacy = false
  for (const key of await caches.keys()) {
    if (key.startsWith(prefix) && key !== cacheName) {
      await caches.delete(key)
      continue
    }
    // Pre-merge cache names had no scope. Multiple games could share one.
    if (!/^overload-[a-f0-9]{12}$/.test(key)) continue
    const old = await caches.open(key)
    const entries = await old.keys()
    if (!entries.some((r) => r.url === entry)) continue
    // The old cache-first builds shipped without a public audio directory.
    // Their document knows neither version messages nor controllerchange.
    if (!entries.some((r) => r.url.startsWith(scope + 'audio/'))) legacy = true
    const roots = entries.filter((r) => r.url.endsWith('/index.html')).map((r) => new URL('.', r.url).href)
    const owned = entries.filter(
      (r) =>
        r.url.startsWith(scope) &&
        !roots.some((root) => root.length > scope.length && r.url.startsWith(root)),
    )
    if (owned.length === entries.length) await caches.delete(key)
    else await Promise.all(owned.map((req) => old.delete(req)))
  }
  return legacy
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const legacy = await retireOldCaches()
      await self.clients.claim()
      const windows = await self.clients.matchAll({ type: 'window' })
      for (const client of windows) {
        const url = new URL(client.url)
        if (!isEntry(url.origin + url.pathname)) continue
        if (legacy && client.visibilityState === 'visible') {
          // One-time handover: claiming an old page alone leaves its old JS running.
          // Don't block activation on a navigation that itself needs this worker.
          client.navigate(client.url).catch(() => {})
        } else client.postMessage({ type: 'overload-version', version })
      }
    })(),
  )
})

self.addEventListener('message', (event) => {
  if (event.data === 'install') event.waitUntil(self.skipWaiting())
  if (event.data === 'overload-version') event.source?.postMessage({ type: 'overload-version', version })
})

async function navigate(request) {
  try {
    const response = await fetch(request, { cache: 'no-store' })
    if (response.ok) {
      const html = await response.clone().text()
      const next = /<meta name="overload-build" content="([a-f0-9]+)">/.exec(html)?.[1]
      if (!next || next === version) return response
      // Never mix new HTML with the old worker’s unversioned art and audio.
      // The document checks for updates at boot and switches after a complete install.
    } else if (response.status < 500) return response
    return (await caches.match(entry, { cacheName })) || response
  } catch (error) {
    const offline = await caches.match(entry, { cacheName })
    if (offline) return offline
    throw error
  }
}
self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return
  if (request.mode === 'navigate') {
    const url = new URL(request.url)
    if (isEntry(url.origin + url.pathname)) event.respondWith(navigate(request))
    return
  }
  const path = './' + request.url.slice(scope.length)
  if (!Object.hasOwn(integrity, path)) return
  event.respondWith(
    caches.match(request, { cacheName, ignoreVary: true }).then((hit) => hit || fetch(request)),
  )
})
