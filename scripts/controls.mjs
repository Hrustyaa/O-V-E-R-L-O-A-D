// Probe the local game's Web Audio mix. Never record the microphone or change the system volume.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome' })
const p = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
const click = (name) => p.getByRole('button', { name, exact: true }).first().click()
p.setDefaultTimeout(10000)
try {
  await p.addInitScript(() => {
    const link = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (...args) {
      const out = Reflect.apply(link, this, args)
      if (args[0] === this.context.destination) {
        if (!window.mix) window.mix = this.context.createAnalyser()
        Reflect.apply(link, this, [window.mix])
      }
      return out
    }
  })
  const peak = () =>
    p.evaluate(() => {
      const data = new Float32Array(window.mix.fftSize)
      window.mix.getFloatTimeDomainData(data)
      return Math.max(...data.map(Math.abs))
    })
  await p.goto(process.env.BASE_URL || 'http://127.0.0.1:4173/')
  await click('Полный экран')
  await p.waitForFunction(() => !!document.fullscreenElement)
  await click('Полный экран')
  await p.waitForFunction(() => !document.fullscreenElement)
  await click('Настройки')
  await click('Управление')
  await p.locator('label.row button').filter({ hasText: /^W$/ }).first().click()
  await p.keyboard.press('i')
  await click('Назад')
  await p.reload()
  await click('Быстрый бой')
  await p.locator('.speed').waitFor()
  await p.keyboard.down('i')
  await p.keyboard.down('Space')
  await p.waitForTimeout(2450)
  const speed = await p.locator('.speed').innerText()
  const playing = await peak()
  assert.ok(parseInt(speed) > 5 && playing > 0.00001)
  await p.keyboard.up('i')
  await p.keyboard.up('Space')
  await p.keyboard.press('h')
  await p.locator('.speed').waitFor({ state: 'hidden' })
  await p.keyboard.press('h')
  await p.keyboard.press('Escape')
  await click('Выйти')
  await click('Звук')
  await p.waitForTimeout(2200)
  const muted = await peak()
  assert.ok(muted < 0.0001)
  assert.deepEqual(errors, [])
  console.log({ speed, playing, muted, errors })
} finally {
  await browser.close()
}
