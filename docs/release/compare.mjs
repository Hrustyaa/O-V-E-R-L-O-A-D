// Same fast fight, fresh profile, W+Space before the countdown, desktop Chrome.
import { chromium } from 'playwright'
import { preview } from 'vite'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const [build, label, out = 'release/finalqa/comparison'] = process.argv.slice(2)
assert.ok(build && label)
await mkdir(out, { recursive: true })
const host = await preview({ build: { outDir: build }, preview: { host: '127.0.0.1', port: 0 } })
const browser = await chromium.launch({ channel: 'chrome' })
const viewport = { width: 1280, height: 720 }
const p = await browser.newPage({
  viewport,
  serviceWorkers: 'block',
  recordVideo: { dir: out, size: viewport },
})
const errors = [],
  samples = []
p.on('pageerror', (err) => errors.push(err.message))
p.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})
p.setDefaultTimeout(20000)
const click = (name) => p.getByRole('button', { name, exact: true }).first().click()
const shot = (name) => p.screenshot({ path: out + '/' + label + '-' + name + '.jpg', quality: 90 })
const read = async (name) => {
  const stats = await p.evaluate(() => window.overloadStats)
  const { mode, tick, detached, dents, impactTick, impulse, roster } = stats
  samples.push({ name, mode, tick, detached, dents, impactTick, impulse, roster })
  await shot(name)
}
try {
  await p.goto('http://127.0.0.1:' + host.httpServer.address().port + '/?metrics')
  await p.locator('.main-action').waitFor()
  await p.evaluate(() => document.fonts.ready)
  await p.evaluate(() => {
    document.querySelector('.main-action').addEventListener(
      'click',
      () => {
        const original = Math.random
        Math.random = () => {
          Math.random = original
          return 71443.5 / 0x7fffffff
        }
        setTimeout(() => {
          Math.random = original
        }, 0)
      },
      { capture: true, once: true },
    )
  })
  await shot('menu')
  await p.locator('.main-action').click()
  await p.keyboard.down('w')
  await p.keyboard.down('Space')
  for (const t of [72, 155, 300, 595, 780]) {
    await p.waitForFunction(
      (n) => window.overloadStats.tick >= n || window.overloadStats.mode === 'finish',
      t,
    )
    await read('t' + t)
    if (samples.at(-1).mode === 'finish') break
  }
  await p.keyboard.up('w')
  await p.keyboard.up('Space')
  if (samples.at(-1).mode !== 'finish') {
    await p.keyboard.press('v')
    await click('Повреждения')
    await p.keyboard.press('x')
    await p.waitForTimeout(400)
    await read('damage')
    await p.keyboard.press('Escape')
    await click('Сдаться')
  }
  await p.locator('.results').waitFor()
  await p.locator('#root > .pause').waitFor({ state: 'hidden' })
  await p.waitForTimeout(400)
  await read('result')
  await click('Kill Cam')
  await p.locator('.strike-focus').waitFor()
  await p.waitForTimeout(1440)
  await read('kill')
  await p.waitForTimeout(400)
  assert.deepEqual(errors, [])
  console.log(
    label,
    samples.map((s) => [s.name, s.tick, s.dents, s.detached]),
  )
  await writeFile(out + '/' + label + '.json', JSON.stringify({ samples, errors }, null, 2))
} finally {
  const video = p.video()
  await p.context().close()
  await video.saveAs(out + '/' + label + '.webm')
  await video.delete()
  await browser.close()
  await host.close()
}
