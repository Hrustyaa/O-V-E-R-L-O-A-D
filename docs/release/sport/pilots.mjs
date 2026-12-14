// One ephemeral user profile per capture. Undefined input routes the player
// slot to the same production Pilot as the opponent, using Simulation.step.
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const [url, out] = process.argv.slice(2)
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const p = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    serviceWorkers: 'block',
    locale: 'ru-RU',
    recordVideo: { dir: out, size: { width: 1280, height: 720 } },
  })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(url + '?metrics')
  await p.locator('.main-nav').evaluate((el) => {
    let node = el[Object.keys(el).find((k) => k.startsWith('__reactFiber'))]
    while (node && !node.memoizedProps?.game) node = node.return
    const g = (window.game = node.memoizedProps.game)
    document.addEventListener(
      'click',
      (e) => {
        if (!e.target.closest('.main-action')) return
        const old = Math.random
        Math.random = () => {
          Math.random = old
          return 2026.5 / 0x7fffffff
        }
        setTimeout(() => {
          Math.random = old
        }, 0)
      },
      true,
    )
    const step = g.step
    window.inputs = []
    window.impacts = []
    g.step = function (...args) {
      step.apply(g, args)
      if (g.tick % 6 === 0)
        window.inputs.push([
          g.tick,
          ...g.sim.robots.map((r) => [
            r.input.turn,
            r.input.drive,
            r.input.primary,
            r.body.translation().x,
            r.body.translation().z,
          ]),
        ])
      for (const e of g.frame.events) if (e.kind === 'detach' || e.impulse >= 300) window.impacts.push(e)
    }
  })
  await p.locator('.main-action').click()
  await p.locator('.vitals').waitFor()
  await p.evaluate(() => {
    window.game.input.sample = () => undefined
  })
  await p.waitForFunction(() => window.overloadStats.tick > 50)
  const shot = async (n) => p.screenshot({ path: out + '/' + n + '.jpg', quality: 92 })
  await p.waitForFunction(() => window.overloadStats.tick >= 79)
  await shot('contact')
  await p.waitForFunction(() => window.overloadStats.tick >= 298)
  await shot('damage')
  await p.waitForFunction(() => window.overloadStats.tick >= 1020 || window.overloadStats.mode === 'finish')
  const data = await p.evaluate(() => ({
    seed: window.game.config.seed,
    inputs: window.inputs,
    impacts: window.impacts,
    stats: window.overloadStats,
  }))
  const v = p.video()
  await p.close()
  await v.saveAs(out + '/pilots.webm')
  await v.delete()
  assert.deepEqual(errors, [])
  assert.equal(data.seed, 2026)
  assert.ok(data.inputs.length > 100 && data.impacts.some((e) => e.kind === 'detach'))
  console.log(
    out,
    data.seed,
    data.stats.tick,
    data.impacts.filter((e) => e.kind === 'detach').map((e) => e.tick),
  )
  await writeFile(out + '/pilots.json', JSON.stringify(data))
} finally {
  await browser.close()
}
