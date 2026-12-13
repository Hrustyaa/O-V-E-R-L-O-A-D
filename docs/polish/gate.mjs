// Serve the same dist under a nested path, then disconnect the disposable browser context.
// Only this scenario's IndexedDB archive is modified for the legacy v1 compatibility check.
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { cp, mkdtemp, writeFile, mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
const out = process.env.OVERLOAD_SHOTS ? process.env.OVERLOAD_SHOTS + '/' : 'release/polish/gate/'
await mkdir(out, { recursive: true })
const root = await mkdtemp(out + 'host-')
await cp('dist', root + '/games/overload', { recursive: true })
const base = 'http://127.0.0.1:4198/games/overload/'
const server = spawn('python3', ['-m', 'http.server', '4198', '--bind', '127.0.0.1', '--directory', root], {
  stdio: 'ignore',
})
const errors = [],
  readings = [],
  requests = new Set()
let browser
try {
  browser = await chromium.launch({ channel: 'chrome' })
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, locale: 'ru-RU' })
  p.setDefaultTimeout(12000)
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  p.on('websocket', (ws) => errors.push(ws.url()))
  p.on('response', (r) => {
    requests.add(new URL(r.url()).pathname)
    if (r.status() >= 400) errors.push(r.url())
  })
  await p.addInitScript(() => {
    const counts = (window.resources = { contexts: 0, voices: 0, peak: 0 })
    // Both subclasses define their own start() in Chrome.
    for (const proto of [AudioBufferSourceNode.prototype, OscillatorNode.prototype]) {
      const original = proto.start
      proto.start = function (...args) {
        const result = Reflect.apply(original, this, args)
        counts.voices++
        counts.peak = Math.max(counts.peak, counts.voices)
        this.addEventListener('ended', () => counts.voices--, { once: true })
        return result
      }
    }
    const get = HTMLCanvasElement.prototype.getContext,
      known = new WeakSet()
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      const gl = Reflect.apply(get, this, [type, ...args])
      if (type === 'webgl2' && gl && !known.has(gl)) {
        known.add(gl)
        counts.contexts++
      }
      return gl
    }
  })
  const click = (name) => p.getByRole('button', { name, exact: true }).first().click()
  const shot = (name) => p.screenshot({ path: out + name + '.jpg', quality: 92 })
  const wait = () => p.waitForTimeout(300)
  const fields = async () =>
    p.evaluate(() => ({ resources: window.resources, stats: window.overloadStats.renderer }))
  const store = async () =>
    JSON.stringify((await p.context().storageState({ indexedDB: true })).origins[0].indexedDB)
  const start = Date.now()
  assert.equal(server.exitCode, null)
  await p.goto(base + '?metrics')
  await p.locator('.main-nav').waitFor()
  const boot = Date.now() - start
  await p.waitForFunction(() => navigator.serviceWorker.controller)
  const cached = await p.evaluate(
    async () => (await (await caches.open((await caches.keys())[0])).keys()).length,
  )
  assert.ok(cached > 10)
  await p.context().setOffline(true)
  await p.reload()
  await p.locator('.main-nav').waitFor()
  const menu = Date.now()
  await click('Быстрый бой')
  await p.locator('.vitals').waitFor()
  await p.keyboard.down('w')
  await p.keyboard.down('Space')
  await p.waitForFunction(() => window.overloadStats.tick > 0)
  const control = Date.now() - menu
  await p.waitForFunction(() => window.overloadStats.tick >= 118)
  await p.keyboard.up('w')
  await p.keyboard.up('Space')
  await p.keyboard.press('Escape')
  await click('Сдаться')
  await p.locator('.results').waitFor()
  await p.locator('#root>.pause').waitFor({ state: 'hidden' })
  await wait()
  const prior = await store()
  for (let pass = 0; pass < 6; pass++) {
    await click(pass % 2 ? 'Повтор' : 'Kill Cam')
    await p.locator('.replay').waitFor()
    await p.locator('.replay input').press('Home')
    await p.keyboard.press('v')
    await p.locator('.pv').waitFor()
    await p.locator('.replay input').press('End')
    await p.keyboard.press('x')
    await wait()
    if (!pass) await shot('offline-x')
    await click('Назад')
    await p.locator('.results').waitFor()
    await wait()
    assert.equal(await store(), prior)
    readings.push(await fields())
  }
  await click('Гараж')
  await p.locator('.ovw-review').waitFor()
  await p.locator('.ovw-right .ovw-action').first().click()
  await p.locator('.ovw-ready').waitFor()
  await p.locator('.ovw-head nav button').filter({ hasText: 'Чертежи' }).click()
  const download = p.waitForEvent('download')
  await click('Экспорт')
  const file = await download
  assert.ok(file.suggestedFilename().endsWith('.json'))
  await p
    .locator('input[type=file]')
    .first()
    .setInputFiles(await file.path())
  await p.locator('.ovw-right .ovw-action').first().click()
  await p.locator('.ovw-ready').waitFor()
  await p.locator('.ovw[aria-busy="false"]').waitFor()
  await p.keyboard.press('Escape')
  await click('Настройки')
  await click('Звук')
  await p.getByLabel('Эффекты', { exact: true }).press('Home')
  await click('Назад')
  await click('Настройки')
  await click('Звук')
  assert.equal(await p.getByLabel('Эффекты', { exact: true }).inputValue(), '0')
  await click('Назад')
  await click('Быстрый бой')
  await p.locator('.vitals').waitFor()
  await p.waitForFunction(() => window.overloadStats.tick >= 10)
  await p.keyboard.press('Escape')
  await click('Выйти')
  await p.locator('.main-nav').waitFor()
  const legacy = await p.evaluate(async () => {
    const open = indexedDB.open('overload-races', 1)
    const db = await new Promise((ok, fail) => {
      open.onsuccess = () => ok(open.result)
      open.onerror = () => fail(open.error)
    })
    const tx = db.transaction('clips', 'readwrite'),
      table = tx.objectStore('clips')
    const get = table.openCursor(null, 'prev')
    let n = 0
    get.onsuccess = () => {
      const c = get.result,
        r = c.value
      for (const f of r.frames)
        for (const bot of f.robots) {
          delete bot.connections
          n++
        }
      c.update(r)
    }
    await new Promise((ok, fail) => {
      tx.oncomplete = ok
      tx.onabort = () => fail(tx.error)
    })
    db.close()
    return n
  })
  assert.ok(legacy > 0)
  await p.reload()
  await click('Последний бой')
  await p.locator('.replay input').press('End')
  await p.keyboard.press('x')
  await p.locator('.pv').waitFor()
  assert.match(await p.locator('.pv').innerText(), /Разрывы связей\s*—/i)
  await shot('legacy')
  await p.keyboard.press('v')
  await p.locator('.pv-tabs').waitFor()
  await click('Назад')
  await p.waitForTimeout(1400)
  const end = await fields()
  assert.equal(new Set(readings.map((f) => f.resources.contexts)).size, 1)
  assert.ok(readings.every(({ resources }) => resources.peak > 1 && resources.peak <= 22))
  assert.equal(end.resources.voices, 1)
  assert.deepEqual(errors, [])
  const report = {
    browser: browser.version(),
    cached,
    requests: requests.size,
    boot,
    control,
    readings,
    legacy,
    end,
    errors,
  }
  await writeFile(out + 'gate.json', JSON.stringify(report, null, 2) + '\n')
  console.log(report)
} finally {
  await browser?.close()
  server.kill()
}
