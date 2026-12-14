import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { readFileSync, readdirSync } from 'node:fs'
import { extname, join } from 'node:path'
import assert from 'node:assert/strict'
const dir = process.argv[2],
  prefix = '/html/1234567/'
const files = new Map(
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => {
      const path = join(d.parentPath, d.name)
      return [prefix + path.slice(dir.length + 1), readFileSync(path)]
    }),
)
const types = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
}
const serve = async (handler) => {
  const server = createServer(handler)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return server
}
const bad = [],
  loaded = new Set()
const cdn = await serve((req, res) => {
  const name = new URL(req.url, 'http://localhost/').pathname
  if (!files.has(name)) {
    bad.push(name)
    res.writeHead(403).end()
    return
  }
  loaded.add(name)
  res.writeHead(200, { 'Content-Type': types[extname(name)] || 'text/plain', 'Cache-Control': 'no-store' })
  res.end(files.get(name))
})
const base = 'http://127.0.0.1:' + cdn.address().port + prefix
const host = await serve((req, res) => {
  if (req.url === '/favicon.ico') {
    res.writeHead(204).end()
    return
  }
  res.writeHead(200, { 'Content-Type': 'text/html' })
  res.end(
    '<!doctype html><title>Test embed</title><body style="margin:0"><button id="outer">Game host</button><br><iframe width="960" height="540" style="border:none" sandbox="allow-scripts allow-same-origin allow-pointer-lock allow-forms allow-downloads allow-modals" allow="fullscreen *; gamepad \'none\'; autoplay *" src="' +
      base +
      'index.html?metrics"></iframe></body>',
  )
})
const pageUrl = 'http://localhost:' + host.address().port + '/'
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1300, height: 760 } })
  const p = await ctx.newPage()
  p.setDefaultTimeout(9000)
  p.on('pageerror', (e) => bad.push(e.message))
  p.on('response', (r) => {
    if (r.status() >= 400) bad.push([r.url(), r.status()])
  })
  p.on('websocket', (ws) => bad.push(ws.url()))
  p.on('request', (r) => {
    if (/^https?:/.test(r.url()) && !r.url().startsWith(pageUrl) && !r.url().startsWith(base))
      bad.push(r.url())
  })
  p.on('console', (m) => {
    if (m.type() === 'error') bad.push(m.text())
  })
  await p.goto(pageUrl)
  const frame = p.frames().find((f) => f.url().startsWith(base))
  assert.ok(frame)
  const button = (name) => frame.getByRole('button', { name, exact: true }).first()
  await button('Быстрый бой').waitFor()
  console.log(
    'Chrome',
    browser.version(),
    'game embed',
    await frame.evaluate(() => [
      innerWidth,
      innerHeight,
      document.fullscreenEnabled,
      !!navigator.serviceWorker?.controller,
    ]),
  )
  if (!process.env.NO_FS && (await button('Полный экран').isEnabled())) {
    await frame.evaluate(() => {
      window.taps = []
      document.addEventListener(
        'click',
        (e) =>
          window.taps.push([
            e.clientX,
            e.clientY,
            e.target.tagName,
            e.target.closest('button')?.getAttribute('aria-label'),
          ]),
        true,
      )
    })
    await button('Полный экран').click()
    await frame.waitForFunction(() => document.fullscreenElement != null)
    await p.waitForTimeout(1000)
    const fsMetrics = async () =>
      console.log(
        'outer',
        await p.locator('iframe').boundingBox(),
        'button',
        await button('Полный экран').boundingBox(),
        'fullscreen info',
        await frame.evaluate(() => [
          innerWidth,
          innerHeight,
          document.fullscreenElement?.tagName,
          window.taps,
        ]),
      )
    await fsMetrics()
    await p.screenshot({ path: 'release/sport/full.jpg' })
    await button('Полный экран').click()
    await p.waitForTimeout(700)
    await fsMetrics()
    await frame.waitForFunction(() => document.fullscreenElement == null)
    console.log('fullscreen roundtrip PASS')
  }
  await button('Быстрый бой').click()
  await frame.locator('.vitals').waitFor()
  await frame.waitForFunction(() => window.overloadStats.tick >= 3)
  const rpm = () => frame.evaluate(() => parseInt(document.querySelector('.speed div')?.innerText))
  console.log('initial rpm', await rpm())
  await p.mouse.move(500, 290)
  await p.mouse.down()
  await frame.waitForFunction(() => parseInt(document.querySelector('.speed div').innerText) > 20)
  console.log('left mouse RPM', await rpm())
  await p.mouse.up()
  await p.keyboard.down('w')
  await p.keyboard.down('Space')
  await frame.waitForFunction(() => parseInt(document.querySelector('.speed').innerText) > 6)
  const capture = () =>
    frame.evaluate(() => ({
      tick: window.overloadStats.tick,
      speed: document.querySelector('.speed').innerText,
      focus: document.hasFocus(),
      top: window.scrollY,
    }))
  console.log('W + Space', await capture())
  await p.keyboard.up('Space')
  await p.keyboard.up('w')
  await p.keyboard.press('v')
  await frame.locator('.pv').waitFor()
  await p.keyboard.press('x')
  await p.keyboard.press('c')
  await p.waitForTimeout(350)
  await p.screenshot({ path: 'release/sport/in-frame.jpg' })
  await p.keyboard.press('Escape')
  await button('Продолжить').waitFor()
  const paused = (await capture()).tick
  await p.waitForTimeout(230)
  assert.equal((await capture()).tick, paused)
  await p.locator('#outer').click()
  assert.equal(await frame.evaluate(() => document.hasFocus()), false)
  await button('Продолжить').click()
  await p.keyboard.down('s')
  await frame.waitForFunction((t) => window.overloadStats.tick > t + 20, paused)
  await p.keyboard.up('s')
  assert.equal(await frame.evaluate(() => document.hasFocus()), true)
  console.log('restore focus and resume', await capture())
  await p.keyboard.press('Escape')
  await button('Выйти').click()
  await button('Быстрый бой').waitFor()
  assert.equal(await p.evaluate(() => scrollY), 0)
  const audio = [...loaded].filter((n) => n.includes('/audio/')).length
  console.log('strict paths loaded', loaded.size, 'audio', audio, 'bad', bad)
  assert.equal(audio, 29)
  assert.deepEqual(bad, [])
} catch (e) {
  console.log('bad', bad)
  await pSafe(browser)
  throw e
} finally {
  await browser.close()
  host.close()
  cdn.close()
}

async function pSafe(b) {
  await b.contexts()[0].pages()[0].screenshot({ path: 'release/sport/fail.jpg' })
}
