// Full sandbox sweep in a single disposable profile, actual controls only.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
const out = process.env.OVERLOAD_SHOTS || 'release/finalqa/coverage'
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, locale: 'ru-RU' })
const errors = [],
  runs = []
p.setDefaultTimeout(9000)
p.on('pageerror', (e) => errors.push(e.message))
p.on('response', (r) => {
  if (r.status() >= 400) errors.push(r.url())
})
p.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})
p.on('websocket', (s) => errors.push(s.url()))
const btn = (name) => p.getByRole('button', { name, exact: true }).first()
const click = (name) => btn(name).click()
const shot = (name) => p.screenshot({ path: out + '/' + name + '.jpg', quality: 85 })
const press = (key) => p.keyboard.press(key)
const data = () => p.evaluate(() => window.overloadStats)
try {
  await p.goto((process.env.BASE_URL || 'http://127.0.0.1:4173/') + '?metrics')
  await click('Настройки')
  await p.locator('.row select').last().selectOption('1')
  await p.getByLabel('Тряска камеры').press('Home')
  await p.getByLabel('Вспышки').uncheck()
  await p.getByLabel('Замедление при ударе').uncheck()
  await click('Звук')
  for (const label of ['Музыка', 'Эффекты', 'Интерфейс'])
    await p.getByLabel(label, { exact: true }).press('ArrowLeft')
  await click('Назад')
  await p.reload()
  await click('Настройки')
  const prefs = await p.evaluate(() => JSON.parse(localStorage.getItem('overload-1')))
  assert.deepEqual([prefs.shake, prefs.flashes, prefs.slow, prefs.quality], [0, false, false, 1])
  console.log('persistent preferences', prefs.music, prefs.effects, prefs.ui)
  await click('Назад')
  for (let id = 1; id <= 24; id++) {
    await click('Режимы игры')
    await click('Песочница')
    await p
      .locator('.locations button')
      .nth(Math.ceil(id / 5))
      .click()
    const choice = p.locator('section .stack .pick').nth((id - 1) % 5)
    const label = await choice.innerText()
    assert.ok(label.startsWith(String(id).padStart(2, '0')), label)
    await choice.click()
    const select = p.locator('.side select').first()
    const choices = await select.locator('option').allTextContents()
    const idx = choices.length - 12 + ((id - 1) % 12)
    await select.selectOption({ index: idx })
    assert.equal(await select.inputValue(), String(idx))
    await click('Старт')
    await p.locator('.lab').waitFor()
    await p.keyboard.down('w')
    await p.keyboard.down('Space')
    const key = ['a', 'd', 's', 'e', 'q', 'ShiftLeft', 'b', 'r', 'f', 'g', 'm', 'ArrowRight'][(id - 1) % 12]
    await p.keyboard.down(key)
    await p.waitForFunction(() => window.overloadStats.tick >= 29)
    await p.keyboard.up(key)
    await p.keyboard.up('w')
    await p.keyboard.up('Space')
    const stats = await data()
    assert.equal(stats.roster[0], choices[idx])
    assert.ok(stats.physics.bodies > 0 && stats.renderer.calls > 0)
    if (id === 1) {
      await press('c')
      await press('c')
      await p.mouse.move(560, 350)
      await p.mouse.down()
      await p.mouse.move(750, 300, { steps: 10 })
      await p.mouse.up()
      await p.mouse.wheel(0, -100)
      await press('c')
      await p.keyboard.down('w')
      await p.evaluate(() => window.dispatchEvent(new Event('blur')))
      await p.keyboard.up('w')
      await press('Escape')
      await btn('Продолжить').waitFor()
      const at = (await data()).tick
      await p.waitForTimeout(240)
      assert.equal((await data()).tick, at)
      await press('Period')
      assert.equal((await data()).tick, at + 1)
      await click('Продолжить')
    }
    await shot('track-' + id)
    if (id % 4 === 0) {
      await press('v')
      await click('Силы')
      await press('x')
      await p.locator('.pv').waitFor()
      await shot('pv-' + id)
    }
    await press('Escape')
    await click('Выйти')
    await p.locator('.main-nav').waitFor()
    runs.push({
      id,
      label,
      selected: stats.roster[0],
      key,
      calls: stats.renderer.calls,
      bodies: stats.physics.bodies,
      heap: stats.heap,
    })
    console.log(id, label.replaceAll('\n', ' '), stats.roster[0], stats.renderer.calls)
  }
  assert.equal(new Set(runs.map((r) => r.selected)).size, 12)
  assert.deepEqual(errors, [])
} catch (e) {
  await shot('failure')
  console.error((await p.locator('body').innerText()).slice(0, 560))
  throw e
} finally {
  await writeFile(out + '/coverage.json', JSON.stringify({ errors, runs }, null, 2))
  await browser.close()
}
