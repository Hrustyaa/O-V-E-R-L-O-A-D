// Production preview at 4173. Each test uses a fresh incognito context. No profile imports.
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const phase = process.argv[2] || 'A1'
const dir = 'release/polish/' + phase + '/'
await mkdir(dir, { recursive: true })
const headless = process.env.HEADED !== '1'
const browser = await chromium.launch({ channel: 'chrome', headless })
const errors = [],
  observations = []
const log = (k, v) => {
  observations.push({ k, v })
  console.log(k, JSON.stringify(v))
}
const fresh = async (width = 1280) => {
  const p = await browser.newPage({
    viewport: { width, height: (width * 9) / 16 },
    serviceWorkers: 'block',
    locale: 'ru-RU',
  })
  p.setDefaultTimeout(14000)
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  p.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url())
  })
  await p.goto('http://127.0.0.1:4173/?metrics')
  await p.locator('.main-nav').waitFor()
  await p.evaluate(() => document.fonts.ready)
  return p
}
const click = (p, name) => p.getByRole('button', { name, exact: true }).first().click()
const shot = async (p, name, delay = 165) => {
  if (delay) await p.waitForTimeout(delay)
  await p.screenshot({ path: dir + name + '.jpg', quality: 92 })
}
const stats = (p) => p.evaluate(() => window.overloadStats)
const until = (p, n) =>
  p.waitForFunction((t) => window.overloadStats.tick >= t || window.overloadStats.mode === 'finish', n)
const hold = async (p, keys, t) => {
  for (const k of keys) await p.keyboard.down(k)
  await until(p, t)
  for (const k of keys) await p.keyboard.up(k)
}
const duel = async (p) => {
  await click(p, 'Быстрый бой')
  await p.locator('.vitals').waitFor()
}
const leave = async (p) => {
  if ((await stats(p)).mode === 'play') {
    await p.keyboard.press('Escape')
    await click(p, 'Сдаться')
  }
  await p.locator('.results').waitFor()
}
const speed = async (p) => parseInt(await p.locator('.speed').innerText())
async function A1() {
  for (const maneuver of [false, true]) {
    const p = await fresh()
    await duel(p)
    if (!maneuver) {
      await hold(p, ['w', 'Space'], 74)
      await shot(p, 'strike', 0)
      await until(p, 98)
      const first = await stats(p)
      assert.ok(first.impulse > 0 && first.mode === 'play')
      log('first', first)
      await hold(p, ['s', 'a'], 142)
      await hold(p, ['d', 'w', 'Space'], 216)
      await shot(p, 'continued')
    } else {
      await hold(p, ['w', 'd'], 32)
      const before = await speed(p)
      await hold(p, ['b'], 54)
      const after = await speed(p)
      log('braking-kmh', { before, after })
      assert.ok(before > after)
      await p.keyboard.press('c')
      await hold(p, ['w'], 83)
      await shot(p, 'evade')
      log('evade', await stats(p))
      await p.keyboard.press('c')
      await p.keyboard.press('c')
    }
    await leave(p)
    await p.close()
  }
}
try {
  const run = { A1 }[phase]
  assert.ok(run)
  await run()
  assert.deepEqual(errors, [])
} catch (e) {
  for (const context of browser.contexts())
    for (const p of context.pages()) {
      await shot(p, 'failure', 0).catch(() => {})
      console.error((await p.locator('body').innerText()).slice(-750))
    }
  throw e
} finally {
  await writeFile(
    dir + 'metrics.json',
    JSON.stringify({ browser: browser.version(), headless, observations, errors }, null, 2) + '\n',
  )
  await browser.close()
}
