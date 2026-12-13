import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
const dir = process.env.OVERLOAD_SHOTS || '/tmp/overload-qa'
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
const p = await browser.newPage({ viewport: { width: 1440, height: 810 } })
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
p.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})
const click = (name) => p.getByRole('button', { name, exact: true }).first().click()
const capture = (name) => p.screenshot({ path: dir + '/' + name + '.jpg', quality: 94 })
p.setDefaultTimeout(12000)
try {
  await p.goto((process.env.BASE_URL || 'http://127.0.0.1:4173/') + '?metrics')
  for (const i of [3, 0, 1, 2]) {
    await click('Настройки')
    await p.locator('.row select').last().selectOption(String(i))
    await click('Назад')
    await click('Быстрый бой')
    await p.locator('.vitals').waitFor()
    await p.keyboard.down('w')
    await p.keyboard.down('Space')
    await p.waitForFunction(() => window.overloadStats.tick >= 78)
    await p.keyboard.up('w')
    await p.keyboard.up('Space')
    await capture('quality-' + i)
    await p.keyboard.press('v')
    await click('Силы')
    await click('Подробнее')
    const toggler = p.locator('button.layer').first()
    await toggler.click()
    assert.equal(await toggler.getAttribute('aria-pressed'), 'false')
    await toggler.click()
    await p.keyboard.press('x')
    await p.waitForTimeout(250)
    await capture('layers-' + i)
    const stats = await p.evaluate(() => window.overloadStats)
    console.log({
      i,
      calls: stats.renderer.calls,
      mean: stats.frame.mean,
      gpu: stats.gpu.mean,
      impulse: stats.impulse,
    })
    await p.keyboard.press('Escape')
    await click('Выйти')
  }
  assert.deepEqual(errors, [])
} finally {
  console.log(errors)
  await browser.close()
}
