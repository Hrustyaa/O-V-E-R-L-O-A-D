// node docs/release/pwa.mjs <new extracted web build> <pre-merge cache-first build> [output]
// Use a fresh browser context, including for the deliberately incomplete test deployment.
import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, cp, appendFile } from 'node:fs/promises'
import { extname, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'

const [current, legacy, out = 'release/pwa/check'] = process.argv.slice(2)
assert.ok(current && legacy, 'Need two extracted builds')
await mkdir(out, { recursive: true })
const next = await mkdtemp(out + '/fixture-')
await cp(current, next + '/dist', { recursive: true })
// Same gameplay and filenames, different release ID. No project file is modified.
await appendFile(next + '/dist/THIRD_PARTY_NOTICES.txt', '\n')
execFileSync(process.execPath, [resolve('scripts/cache.mjs')], { cwd: next })
const revision = async (dir) =>
  /name="overload-build" content="(\w+)"/.exec(await readFile(dir + '/index.html', 'utf8'))[1]
const now = await revision(current),
  later = await revision(next + '/dist')
assert.notEqual(now, later)
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.webmanifest': 'application/manifest+json',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.json': 'application/json',
}
let dir = legacy,
  incomplete = false,
  staleRequests = 0
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname.slice(1) || 'index.html'
  if (!/^[\w./-]+$/.test(path) || path.includes('..')) return res.writeHead(403).end()
  try {
    const stale = incomplete && path === 'THIRD_PARTY_NOTICES.txt'
    if (stale) staleRequests++
    const file = await readFile((stale ? current : dir) + '/' + path)
    res.writeHead(200, {
      'content-type': types[extname(path)] || 'text/plain',
      'cache-control': path === 'sw.js' ? 'no-cache' : 'public,max-age=3600',
    })
    res.end(file)
  } catch {
    res.writeHead(404).end()
  }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const origin = 'http://127.0.0.1:' + server.address().port + '/'
const browser = await chromium.launch({ channel: 'chrome' })
const p = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
p.on('response', (r) => {
  if (r.status() >= 400) errors.push(r.url())
})
p.on('websocket', (ws) => errors.push(ws.url()))
p.setDefaultTimeout(15000)
const click = (name) => p.getByRole('button', { name, exact: true }).first().click()
const tab = (name) => p.locator('.ovw-head nav button').filter({ hasText: name }).click()
const ready = async (version) => {
  await p.waitForFunction(
    (version) =>
      document.querySelector('meta[name="overload-build"]')?.content === version &&
      document.querySelector('.main-action.quick') &&
      navigator.serviceWorker.controller?.state === 'activated',
    version,
    { timeout: 30000 },
  )
  const prefix = 'overload:' + origin + '|'
  const cachesHere = (await p.evaluate(() => caches.keys())).filter((key) => key.startsWith(prefix))
  assert.deepEqual(cachesHere, [prefix + version])
}
const snapshot = async () => {
  const state = (await p.context().storageState({ indexedDB: true })).origins.find(
    (o) => o.origin === new URL(origin).origin,
  )
  const saves = state.indexedDB.find((d) => d.name === 'overload-workshop').stores[0].records
  const profile = saves.find((r) => r.key === 'current').value
  const clips = state.indexedDB.find((d) => d.name === 'overload-races').stores[0].records
  assert.ok(
    saves.some((r) => r.key === 'backup') && clips.length && profile.matches && profile.transactions.length,
  )
  assert.ok(
    profile.saved.some((bp) => bp.name === 'QA-KEEP') && profile.inventory.block && profile.credits > 0,
  )
  assert.equal(JSON.parse(state.localStorage.find((r) => r.name === 'overload-1').value).lang, 'en')
  const hash = (data) => createHash('sha256').update(JSON.stringify(data)).digest('hex')
  return {
    credits: profile.credits,
    matches: profile.matches,
    blocks: profile.inventory.block,
    saved: profile.saved.length,
    clips: clips.length,
    savesHash: hash(saves),
    replayHash: hash(clips),
    preferencesHash: hash(state.localStorage),
  }
}
try {
  await p.goto(origin)
  await p.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')
  assert.equal(await p.locator('.main-action.quick').count(), 0)
  await p.screenshot({ path: out + '/before.jpg' })
  await p.locator('.main-action').click()
  await p.locator('.vitals').waitFor()
  await p.keyboard.down('w')
  await p.keyboard.down('Space')
  await p.locator('.countdown').waitFor({ state: 'hidden' })
  await p.waitForTimeout(2250)
  await p.keyboard.up('w')
  await p.keyboard.up('Space')
  await p.keyboard.press('Escape')
  await click('Сдаться')
  await p.locator('.results').waitFor()
  await p.locator('#root>.pause').waitFor({ state: 'hidden' })
  await click('Гараж')
  await tab('Магазин')
  await p.getByPlaceholder('Поиск детали').fill('Лёгкий блок')
  await p.locator('.ovw-list button').first().click()
  await p.locator('.ovw-action').filter({ hasText: 'Купить' }).click()
  await p.locator('.ovw-toast').filter({ hasText: 'Покупка' }).waitFor()
  await tab('Чертежи')
  await p.locator('#ovw-name').fill('QA-KEEP')
  await p.locator('.ovw-right').getByRole('button', { name: 'Сохранить', exact: true }).click()
  await p.locator('.ovw-list button').filter({ hasText: 'QA-KEEP' }).waitFor()
  await tab('Гараж')
  await p.locator('.ovw-garage').waitFor()
  await p.keyboard.press('Escape')
  await click('RU')
  await p.locator('.main-nav').waitFor()
  const before = await snapshot()
  console.log('before', before)
  const oldScript = await p.evaluate(() => document.scripts[0].src)
  const oldKey = await p.evaluate(async () => {
    const key = (await caches.keys()).find((k) => /^overload-[a-f0-9]+$/.test(k))
    const other = await caches.open('unrelated')
    await other.put('/keep', new Response('intact'))
    return key
  })
  assert.ok(oldKey)
  dir = current
  // A single ordinary visit. No explicit update(), cache reset or hard reload.
  await p.goto(origin)
  await ready(now)
  const migration = await p.evaluate(async () => [
    document.scripts[0].src,
    await caches.keys(),
    await (await caches.match('/keep')).text(),
  ])
  assert.notEqual(migration[0], oldScript)
  assert.ok(!migration[1].includes(oldKey))
  assert.equal(migration[2], 'intact')
  await p.getByRole('button', { name: 'Quick fight', exact: true }).waitFor()
  assert.deepEqual(await snapshot(), before)
  await p.screenshot({ path: out + '/updated.jpg' })
  console.log('PASS cache-first migration', oldScript, migration)
  await p.context().setOffline(true)
  await p.reload()
  await ready(now)
  assert.deepEqual(await snapshot(), before)
  await p.screenshot({ path: out + '/offline.jpg' })
  console.log('PASS offline saves, backup, inventory, credits, blueprints, settings and replay')
  await p.context().setOffline(false)
  await p.waitForTimeout(900)
  dir = next + '/dist'
  incomplete = true
  // The server returns an old file with HTTP 200. Installation must still fail.
  const result = await p.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration()
    const updated = await registration.update()
    const worker = updated.installing
    if (!worker) return 'no installation'
    return new Promise((resolve) => {
      const inspect = () => {
        if (['redundant', 'activated'].includes(worker.state)) resolve(worker.state)
      }
      worker.addEventListener('statechange', inspect)
      inspect()
    })
  })
  assert.equal(result, 'redundant')
  assert.ok(staleRequests > 0)
  await p.context().setOffline(true)
  await p.reload()
  await ready(now)
  assert.deepEqual(await snapshot(), before)
  console.log('PASS stale 200 rejected, previous cache still boots')
  await click('Quick fight')
  const repair = p.locator('.pause .hot')
  await p.locator('.vitals').or(repair).first().waitFor()
  if (await repair.isVisible()) await repair.click()
  await p.locator('.vitals').waitFor()
  await p.keyboard.press('Escape')
  await p.getByRole('button', { name: 'Resume', exact: true }).waitFor()
  await p.evaluate(() =>
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      window.updated = true
    }),
  )
  incomplete = false
  await p.context().setOffline(false)
  await p.waitForFunction(
    () => window.updated && navigator.serviceWorker.controller?.state === 'activated',
    null,
    { timeout: 30000 },
  )
  assert.ok((await p.evaluate(() => caches.keys())).includes('overload:' + origin + '|' + later))
  await p.waitForTimeout(500)
  assert.equal(await p.locator('meta[name="overload-build"]').getAttribute('content'), now)
  await click('Exit')
  await ready(later)
  console.log('PASS update deferred during play, applied on menu', now, later)
  await p.context().setOffline(true)
  await p.reload()
  await ready(later)
  console.log('PASS new offline version', later)
  // A normal, online return to a previous known-good build must also work.
  await p.context().setOffline(false)
  await p.waitForTimeout(700)
  dir = current
  await p.goto(origin)
  await ready(now)
  await p.waitForTimeout(700)
  assert.equal(await p.locator('meta[name="overload-build"]').getAttribute('content'), now)
  assert.deepEqual(errors, [])
  console.log('PASS single navigation to redeployed release', now, 'errors', errors)
} catch (e) {
  console.error((await p.locator('body').innerText()).slice(0, 700), errors)
  await p.screenshot({ path: out + '/failure.jpg' })
  throw e
} finally {
  await browser.close()
  server.close()
}
