import { readdir, writeFile, readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
const names = (await readdir('dist', { recursive: true, withFileTypes: true }))
  .filter((d) => d.isFile() && d.name !== 'sw.js')
  .map(
    (d) =>
      './' +
      d.parentPath
        .replaceAll('\\', '/')
        .replace(/^dist\/?/, '')
        .split('/')
        .filter(Boolean)
        .concat(d.name)
        .join('/'),
  )
const hash = createHash('sha256')
for (const file of names.sort()) hash.update(file).update(await readFile('dist/' + file))
await writeFile(
  'dist/sw.js',
  `
// Hash-versioned cache. New build: install → skipWaiting → activate drops old caches → clients.claim.
// Navigations are network-first (offline falls back to cached index.html), so a reload picks up a new upload.
const prefix='overload:'+self.registration.scope+'|'
const cacheName=prefix+'${hash.digest('hex').slice(0, 12)}'
const files=${JSON.stringify(names)}
self.addEventListener('install',e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll(files.map(url=>new Request(url,{cache:'reload'})))).then(()=>self.skipWaiting())))
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const k of await caches.keys()){
    if(k.startsWith(prefix)&&k!==cacheName)await caches.delete(k)
    // Previous versions shared a hash across different install paths.
    // Retire a legacy cache only if all its URLs belong to this copy.
    if(/^overload-[a-f0-9]{12}$/.test(k)){
      const old=await caches.open(k)
      const own=new URL('index.html',self.registration.scope).href
      const entries=await old.keys()
      if(entries.some(r=>r.url===own)&&entries.every(r=>r.url.startsWith(self.registration.scope)&&!r.url.endsWith('/index.html')||r.url===own))await caches.delete(k)
    }
  }
  await self.clients.claim()
})()))
self.addEventListener('message',e=>{if(e.data==='install')self.skipWaiting()})
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET'||!e.request.url.startsWith(self.registration.scope))return
 if(e.request.mode==='navigate'){
  e.respondWith(fetch(e.request.url,{cache:'no-cache',credentials:'same-origin'}).catch(async()=>(await caches.open(cacheName)).match('./index.html')))
  return
 }
 e.respondWith(caches.open(cacheName).then(async c=>await c.match(e.request,{ignoreVary:true})||fetch(e.request)))
})`,
)
