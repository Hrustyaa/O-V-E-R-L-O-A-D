// No surrender or accelerated time. Run the same profile through 3 full matches.
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import { strict as assert } from 'node:assert'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-precise-memory-info'] })
const p = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const out = process.env.OVERLOAD_SHOTS || 'release/finalqa/endurance'
await mkdir(out, { recursive: true })
const errors = [],
  rounds = []
p.on('pageerror', (e) => errors.push(e.message))
p.on('response', (r) => {
  if (r.status() >= 400) errors.push(r.url())
})
p.on('console', (e) => {
  if (e.type() === 'error') errors.push(e.text())
})
p.setDefaultTimeout(12000)
const click = (name) => p.getByRole('button', { name, exact: true }).first().click()
const tab = (name) => p.locator('.ovw-head nav button').filter({ hasText: name }).first().click()
const shot = (name) => p.screenshot({ path: out + '/' + name + '.jpg', quality: 88 })
const check = () =>
  p.evaluate(() => ({
    frame: window.overloadStats.frame,
    heap: window.overloadStats.heap,
    renderer: window.overloadStats.renderer,
    ...window.tally,
  }))
try {
  await p.addInitScript(() => {
    const stats = (window.tally = { voices: 0, peak: 0, decoded: 0 })
    for (const prototype of [AudioBufferSourceNode.prototype, OscillatorNode.prototype]) {
      const start = prototype.start
      prototype.start = function (...args) {
        const v = Reflect.apply(start, this, args)
        stats.voices++
        stats.peak = Math.max(stats.voices, stats.peak)
        this.addEventListener(
          'ended',
          () => {
            stats.voices--
          },
          { once: true },
        )
        return v
      }
    }
    const decode = AudioContext.prototype.decodeAudioData
    AudioContext.prototype.decodeAudioData = function (...args) {
      stats.decoded++
      return Reflect.apply(decode, this, args)
    }
  })
  await p.goto((process.env.BASE_URL || 'http://127.0.0.1:4173/') + '?metrics')
  await p.locator('.main-nav').waitFor()
  await p.mouse.click(8, 8)
  await click('Настройки')
  await p.locator('.row select').last().selectOption('1')
  await click('Назад')
  for (const seed of [71443, 17, 2027]) {
    await p.locator('.main-action').evaluate((button, s) => {
      button.addEventListener(
        'click',
        () => {
          const random = Math.random
          Math.random = () => {
            Math.random = random
            return (s + 0.5) / 0x7fffffff
          }
          setTimeout(() => {
            Math.random = random
          }, 0)
        },
        { capture: true, once: true },
      )
    }, seed)
    await click('Быстрый бой')
    await p.locator('.vitals').waitFor()
    await p.keyboard.down('w')
    await p.keyboard.down('Space')
    await p.waitForFunction(() => window.overloadStats.tick >= 128)
    await p.keyboard.press('v')
    await p.locator('.pv').waitFor()
    await p.keyboard.press('x')
    await p.waitForTimeout(1800)
    await p.keyboard.press('x')
    await p.keyboard.press('v')
    await p.keyboard.press('Escape')
    await click('Продолжить')
    await p.keyboard.up('w')
    await p.keyboard.up('Space')
    await p.keyboard.down('w')
    await p.keyboard.down('Space')
    await p.locator('.results').waitFor({ timeout: 215000 })
    await p.keyboard.up('w')
    await p.keyboard.up('Space')
    await p.locator('#root>.pause').waitFor({ state: 'hidden' })
    const result = (await p.locator('.results').innerText()).slice(0, 180)
    const combat = await p.evaluate(() => window.overloadStats)
    await shot('end-' + seed)
    await click('Повтор')
    await p.locator('.replay input').press('Home')
    await click('2×')
    await click('Play / pause')
    await p.waitForTimeout(1300)
    await click('Назад')
    await click('Гараж')
    await p.locator('.ovw-ready,.ovw-repairs').first().waitFor()
    if (await p.locator('.ovw-repairs').count()) await p.locator('.ovw-right .ovw-action').first().click()
    await p.locator('.ovw-ready').waitFor()
    await tab('Магазин')
    await p.locator('.ovw-list button').first().click()
    await tab('Конструктор')
    await p.locator('.ovw-tools').waitFor()
    await tab('Гараж')
    await p.locator('.ovw-ready').waitFor()
    await p.waitForTimeout(2000)
    const garage = await check()
    rounds.push({ seed, result, combat, garage })
    console.log(seed, combat.tick, combat.detached, combat.fps, JSON.stringify(garage))
    assert.equal(garage.decoded, 28)
    assert.ok(garage.peak > 1)
    assert.equal(garage.voices, 1)
    await p.keyboard.press('Escape')
    await p.locator('.main-nav').waitFor()
  }
  await click('Режимы игры')
  await click('Песочница')
  await click('Старт')
  await p.locator('.lab').waitFor()
  await p.keyboard.down('w')
  await p.waitForFunction(() => window.overloadStats.tick > 90)
  await p.keyboard.up('w')
  await p.keyboard.press('Escape')
  await click('Выйти')
  await click('Настройки')
  await p.getByLabel('Тряска камеры').press('Home')
  await click('Назад')
  await p.reload()
  await p.locator('.main-nav').waitFor()
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('overload-1')).shake), 0)
  assert.deepEqual(errors, [])
} catch (e) {
  await shot('error')
  console.error((await p.locator('body').innerText()).slice(0, 650), errors)
  throw e
} finally {
  await writeFile(out + '/rounds.json', JSON.stringify({ rounds, errors }, null, 2))
  await browser.close()
}
