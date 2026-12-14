import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const p = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    locale: 'ru-RU',
    serviceWorkers: 'block',
  })
  await p.goto((process.env.BASE_URL || 'http://127.0.0.1:4173/') + '?metrics')
  const click = (name) => p.getByRole('button', { name, exact: true }).first().click()
  await click('Настройки')
  await p.locator('.row select').last().selectOption('3')
  await click('Назад')
  await p.locator('.main-nav').evaluate((el) => {
    let node = el[Object.keys(el).find((k) => k.startsWith('__reactFiber'))]
    while (node && !node.memoizedProps?.game) node = node.return
    window.testGame = node.memoizedProps.game
  })
  await p.locator('.main-action').click()
  await p.waitForFunction(() => window.testGame.delay === 0)
  // Freeze an identical physical frame. Vary only the measured renderer, never a shipping quality preset.
  await p.evaluate(() => {
    window.testGame.pause(true)
  })
  const rows = await p.evaluate(async () => {
    const s = window.testGame.stage,
      fx = s.highlights,
      gfx = s.gfx,
      results = []
    for (const [name, bloom, shadows] of [
      ['ultra', true, true],
      ['staticShadow', true, false],
      ['noPost', false, true],
      ['directCached', false, false],
      ['repeat', true, true],
    ]) {
      s.highlights = bloom ? fx : undefined
      gfx.shadowMap.autoUpdate = shadows
      const frame = () => new Promise((r) => requestAnimationFrame(r))
      for (let i = 0; i < 35; i++) await frame()
      s.gpu.samples.length = 0
      const start = performance.now()
      for (let i = 0; i < 152; i++) await frame()
      const values = s.gpu.samples.slice().sort((a, b) => a - b)
      results.push({
        name,
        calls: gfx.info.render.calls,
        triangles: gfx.info.render.triangles,
        fps: 152000 / (performance.now() - start),
        p50: values[Math.floor(values.length * 0.5)],
        p95: values[Math.floor(values.length * 0.95)],
      })
    }
    return results
  })
  console.log(JSON.stringify(rows, null, 2))
} finally {
  await browser.close()
}
