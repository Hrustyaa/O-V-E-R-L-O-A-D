// Run against a real extracted static build. Profiles live only in an ephemeral Chrome context.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { readFile, mkdir, readdir } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname } from 'node:path'
const [root = 'dist', out = 'release/finalqa/web', previous] = process.argv.slice(2)
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
const types = {
  '.js': 'text/javascript',
  '.html': 'text/html',
  '.css': 'text/css',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.webmanifest': 'application/manifest+json',
}
let build = previous || root
const listener = async (req, res) => {
  const u = new URL(req.url, 'http://localhost')
  if (u.pathname === '/embed') {
    res.setHeader('Content-Type', 'text/html')
    res.end(
      "<!doctype html><style>*{margin:0;border:0}</style><iframe width=960 height=540 allow=\"gamepad 'none'; fullscreen 'none'\" src=\"" +
        url +
        'arcade/overload/?metrics&room=1234"></iframe>',
    )
    return
  }
  const rel = u.pathname.match(/^\/(?:arcade\/overload|other)\/([\w.\/-]*)$/)?.[1]
  if (rel === undefined || rel.includes('..')) {
    res.writeHead(404)
    res.end()
    return
  }
  const file = rel || 'index.html'
  try {
    const buf = await readFile(build + '/' + file)
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'text/plain', 'Cache-Control': 'no-cache' })
    res.end(buf)
  } catch {
    res.writeHead(404)
    res.end()
  }
}
const listen = async () => {
  const server = createServer(listener)
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  return server
}
const game = await listen(),
  host = await listen()
const address = (s) => 'http://127.0.0.1:' + s.address().port + '/'
const url = address(game),
  base = url + 'arcade/overload/'
const errors = [],
  failures = []
async function run(name, test) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } })
  page.on('pageerror', (e) => errors.push(name + ' ' + e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(name + ' ' + r.url())
  })
  page.setDefaultTimeout(6000)
  try {
    await test(page)
    console.log('pass', name)
  } catch (e) {
    failures.push(name + ' ' + e.message.slice(0, 300))
    await page.screenshot({ path: out + '/' + name + '-fail.jpg' })
  } finally {
    await page.context().close()
  }
}
const ready = async (p, link = base) => {
  await p.goto(link)
  await p.locator('.main-action').waitFor()
  await p.waitForFunction(() => !!navigator.serviceWorker.controller)
  return p.evaluate(() => [...document.scripts].map((s) => s.src))
}
const btn = (p, name) => p.getByRole('button', { name, exact: true }).first()
const take = (p, name) => p.screenshot({ path: out + '/' + name + '.jpg', quality: 90 })
try {
  if (previous)
    await run('upgrade', async (p) => {
      const start = await ready(p)
      await btn(p, 'RU').click()
      await p.addInitScript(() => {
        const control = navigator.serviceWorker
        // The cache-first migration replaces the entire document on activation.
        control.addEventListener('controllerchange', () => {
          sessionStorage.setItem('qa-activated', '1')
        })
      })
      build = root
      await p.reload()
      await p.locator('.main-action').waitFor()
      await p.waitForFunction((before) => document.scripts[0].src !== before, start[0], { timeout: 30000 })
      const active =
        'overload:' +
        base +
        '|' +
        /name="overload-build" content="([a-f0-9]+)"/.exec(await readFile(root + '/index.html', 'utf8'))[1]
      console.log(
        'online update',
        await p.evaluate(async () => [
          document.scripts[0].src,
          await caches.keys(),
          sessionStorage.getItem('qa-activated'),
        ]),
        active,
      )
      await p.waitForFunction(
        () =>
          sessionStorage.getItem('qa-activated') === '1' &&
          navigator.serviceWorker.controller?.state === 'activated',
      )
      assert.ok((await p.evaluate(() => caches.keys())).includes(active))
      console.log('controlled', await p.evaluate(async () => [document.scripts[0].src, await caches.keys()]))
      await btn(p, 'EN').waitFor()
      await p.context().setOffline(true)
      await p.reload()
      await p.locator('.main-action').waitFor()
      const version = await p.evaluate(async () => [
        document.scripts[0].src,
        document.querySelector('.main-action').getAttribute('aria-label'),
        await caches.keys(),
        navigator.serviceWorker.controller.state,
      ])
      console.log('offline update', version)
      assert.notEqual(version[0], start[0])
      await btn(p, 'Quick fight').waitFor()
      console.log('update', start, await p.evaluate(() => document.scripts[0].src))
    })
  build = root
  await run('nested', async (p) => {
    await ready(p)
    const list = await p.evaluate(async () => {
      const names = await caches.keys()
      return (
        await Promise.all(names.map(async (k) => (await (await caches.open(k)).keys()).map((r) => r.url)))
      ).flat()
    })
    const expected = (await readdir(root, { recursive: true, withFileTypes: true })).filter(
      (d) => d.isFile() && d.name !== 'sw.js',
    )
    assert.equal(list.length, expected.length)
    console.log('cached', list.length, 'audio', list.filter((s) => s.includes('/audio/')).length)
    assert.ok(list.every((s) => s.startsWith(base)))
    await p.context().setOffline(true)
    await p.reload()
    await p.locator('.main-action').click()
    await p.keyboard.down('w')
    await p.waitForFunction(() => parseInt(document.querySelector('.speed')?.innerText) > 5)
    await p.keyboard.up('w')
    await take(p, 'offline')
  })
  await run('embed', async (p) => {
    await p.goto(address(host) + 'embed')
    const game = p.frameLocator('iframe')
    await game.locator('.main-action').waitFor()
    await take(p, 'frame-menu')
    const fs = btn(game, 'Полный экран')
    if (await fs.isEnabled()) await fs.click()
    await btn(game, 'Режимы игры').click()
    const online = game.getByRole('button', { name: /Сетевая игра/ })
    assert.equal(await online.getAttribute('aria-disabled'), 'true')
    await online.hover()
    assert.ok(await btn(game, 'Выбрать').isDisabled())
    await take(p, 'frame-modes')
    await btn(game, 'Назад').click()
    await game.locator('.main-action').click()
    await p.keyboard.down('w')
    const frame = p.frames()[1]
    await frame.waitForFunction(() => window.overloadStats?.tick > 51)
    assert.ok(parseInt(await game.locator('.speed').innerText()) > 0)
    await p.keyboard.up('w')
    await p.keyboard.press('v')
    await game.locator('.pv').waitFor()
    await take(p, 'frame-vision')
  })
  await run('scopes', async (p) => {
    await ready(p)
    await ready(p, url + 'other/')
    assert.equal((await p.evaluate(() => caches.keys())).length, 2)
    await p.context().setOffline(true)
    await p.goto(base)
    await p.locator('.main-action').waitFor()
  })
  await run('corrupt', async (p) => {
    await ready(p)
    await p.evaluate(async () => {
      const open = indexedDB.open('overload-races', 1)
      await new Promise((resolve, reject) => {
        open.onsuccess = () => resolve()
        open.onerror = () => reject(open.error)
      })
      const tx = open.result.transaction('clips', 'readwrite')
      tx.objectStore('clips').put({ version: 1, frames: [{}] }, 111)
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve
        tx.onabort = reject
      })
      open.result.close()
    })
    await p.reload()
    await p.locator('.main-nav').waitFor()
    await p.waitForTimeout(700)
    assert.equal(await btn(p, 'Последний бой').count(), 0)
  })
  await run('profile', async (p) => {
    await ready(p)
    const mutate = async (mode) =>
      p.evaluate(async (action) => {
        const req = indexedDB.open('overload-workshop', 1)
        await new Promise((ok, no) => {
          req.onsuccess = ok
          req.onerror = no
        })
        const db = req.result
        try {
          const tx = db.transaction('saves', 'readwrite'),
            store = tx.objectStore('saves')
          const a = store.get('current'),
            b = store.get('backup')
          const corrupt = { version: 1, credits: -5 }
          b.onsuccess = () => {
            if (action === 'legacy') {
              const current = a.result
              current.version = 0
              current.credits = 1987
              delete current.otherBay
              delete current.fasteners
              store.put(current, 'current')
            }
            if (action === 'backup') {
              store.put(a.result, 'backup')
              store.put(corrupt, 'current')
            }
            if (action === 'broken') {
              store.put(corrupt, 'current')
              store.put(corrupt, 'backup')
            }
          }
          await new Promise((ok, no) => {
            tx.oncomplete = ok
            tx.onabort = no
          })
          return [a.result, b.result]
        } finally {
          db.close()
        }
      }, mode)
    const toggle = async () => {
      await btn(p, 'Режимы игры').click()
      await btn(p, 'Открыть все детали').click()
      await btn(p, 'В карьеру').click()
      await btn(p, 'Открыть все детали').waitFor()
      await btn(p, 'Назад').click()
    }
    await toggle()
    for (const state of ['legacy', 'backup', 'broken']) {
      await mutate(state)
      await p.reload()
      await p.locator('.main-action').waitFor()
      if (state !== 'broken')
        assert.equal((await p.locator('.balance').innerText()).replace(/\D/g, ''), '1987')
      if (state === 'backup') await p.getByText('Резервная копия', { exact: true }).waitFor()
      if (state === 'broken') {
        await p.getByText('Нет записи на диск', { exact: true }).waitFor()
        await toggle()
        const slots = await mutate('read')
        assert.deepEqual(
          slots.map((s) => s.credits),
          [-5, -5],
        )
      }
    }
  })
  await run('mute', async (p) => {
    await ready(p)
    await btn(p, 'Звук').click()
    await p.reload()
    await p.locator('.main-action').waitFor()
    assert.equal(await btn(p, 'Звук').getAttribute('aria-pressed'), 'true')
  })
} finally {
  await browser.close()
  game.close()
  host.close()
}
console.log({ errors, failures })
assert.deepEqual([...errors, ...failures], [])
