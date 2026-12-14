import { chromium } from 'playwright'
import { writeFile, mkdir } from 'node:fs/promises'
const dir = process.env.OVERLOAD_SHOTS || '/tmp/overload-qa'
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-precise-memory-info'] })
const p = await browser.newPage({ viewport: { width: 1920, height: 1080 }, serviceWorkers: 'block' })
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
const data = () => p.evaluate(() => window.overloadStats)
const button = (name) => p.getByRole('button', { name, exact: true }).first().click()
const fixtures = []
try {
  await p.goto((process.env.BASE_URL || 'http://127.0.0.1:4173/') + '?metrics')
  await button('Настройки')
  await p.locator('.row select').last().selectOption('1')
  await button('Назад')
  for (let i = 0; i < 10; i++) {
    await button('Режимы игры')
    await button('Каждый за себя')
    await button('Старт')
    await p.locator('.vitals').waitFor()
    await p.keyboard.down('w')
    await p.keyboard.down('Space')
    await p.waitForFunction(() => window.overloadStats.tick > 108 || window.overloadStats.mode === 'finish')
    await p.keyboard.up('w')
    await p.keyboard.up('Space')
    if (i === 0) {
      await p.waitForTimeout(5250)
      await p.screenshot({ path: dir + '/benchmark.jpg' })
    }
    const combat = await data()
    if (combat.mode !== 'finish') await p.keyboard.press('Escape')
    await button('Гараж')
    await p.locator('.ovw-ready,.ovw-repairs').first().waitFor()
    await p.waitForTimeout(210)
    const garage = await data()
    fixtures.push({ combat, garage: garage.renderer, heap: garage.heap })
    console.log(i + 1, combat.fps.toFixed(1), combat.frame.p95.toFixed(2), combat.physics, garage.renderer)
    await p.keyboard.press('Escape')
  }
  await writeFile(
    process.env.OVERLOAD_SHOTS ? dir + '/performance.json' : 'docs/performance.json',
    JSON.stringify(
      { browser: browser.version(), width: 1920, height: 1080, quality: 'Medium', fixtures, errors },
      null,
      2,
    ),
  )
  if (errors.length) throw Error(errors.join(', '))
} finally {
  await browser.close()
}
