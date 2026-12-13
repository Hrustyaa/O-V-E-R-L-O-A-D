import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { chromium, firefox, webkit } from 'playwright'

const { sources } = JSON.parse(await readFile('public/audio-manifest.json', 'utf8'))
const loops = JSON.parse(await readFile('src/audio-loops.json', 'utf8'))
const expected = [...new Set(sources.flatMap((s) => s.uses))].sort()
const engine = { chrome: chromium, firefox, webkit }[process.env.AUDIO_ENGINE || 'chrome']
const browser = await engine.launch(engine === chromium ? { channel: 'chrome', headless: true } : {})
console.log(engine.name(), browser.version())
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, locale: 'ru-RU' })
  page.setDefaultTimeout(12000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' || m.text().includes('Audio unavailable')) errors.push(m.text())
  })
  await page.addInitScript((capture) => {
    const decode = AudioContext.prototype.decodeAudioData
    const bytes = Response.prototype.arrayBuffer
    const names = new WeakMap()
    window.decoded = {}
    Response.prototype.arrayBuffer = async function (...args) {
      const data = await bytes.apply(this, args)
      if (this.url.includes('/audio/')) names.set(data, this.url.split('/').pop().split('.')[0])
      return data
    }
    let decodes = 0
    AudioContext.prototype.decodeAudioData = async function (...args) {
      decodes++
      const name = names.get(args[0])
      const buffer = await decode.apply(this, args)
      if (name) window.decoded[name] = buffer.duration
      return buffer
    }
    const active = new Set()
    let peak = 0,
      max = 0,
      analyzer,
      context
    const connect = AudioNode.prototype.connect,
      disconnect = AudioNode.prototype.disconnect
    AudioNode.prototype.connect = function (dest, ...rest) {
      if (this instanceof AudioScheduledSourceNode) {
        active.add(this)
        max = Math.max(max, active.size)
      }
      if (dest instanceof AudioDestinationNode) {
        context = this.context
        if (capture) {
          const recordBus = context.createMediaStreamDestination()
          connect.call(this, recordBus)
          const recorder = new MediaRecorder(recordBus.stream)
          const chunks = []
          recorder.ondataavailable = (e) => chunks.push(e.data)
          window.recordBattle = () => recorder.start()
          window.finishRecording = () =>
            new Promise((resolve) => {
              recorder.onstop = () => {
                const reader = new FileReader()
                reader.onload = () => resolve(reader.result.split(',')[1])
                reader.readAsDataURL(new Blob(chunks))
              }
              recorder.stop()
            })
        }
        analyzer = context.createAnalyser()
        analyzer.fftSize = 2048
        connect.call(this, analyzer)
        const data = new Float32Array(analyzer.fftSize)
        setInterval(() => {
          analyzer.getFloatTimeDomainData(data)
          for (const value of data) peak = Math.max(peak, Math.abs(value))
        }, 32)
      }
      return connect.call(this, dest, ...rest)
    }
    AudioNode.prototype.disconnect = function (...args) {
      active.delete(this)
      return disconnect.apply(this, args)
    }
    window.measure = () => {
      const result = {
        decodes,
        mode: window.overloadStats.mode,
        fps: window.overloadStats.fps,
        peak,
        max,
        state: context?.state,
        active: [...active].map((v) => [v.loop, v.buffer?.duration]),
      }
      peak = 0
      return result
    }
  }, !!process.env.AUDIO_CAPTURE)
  const snapshot = async (mode) => {
    const result = await page.evaluate(() => window.measure())
    console.log(result)
    assert.equal(result.mode, mode)
    assert.equal(result.state, 'running')
    assert.ok(result.peak > 0 && result.peak < 1)
    assert.ok(result.max <= 22)
    return result
  }
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
  await page.goto((process.env.BASE_URL ?? 'http://127.0.0.1:4173/') + '?metrics')
  await page.locator('.main-nav').waitFor()
  await page.mouse.click(12, 12)
  await page.waitForTimeout(1800)
  const menu = await snapshot('off')
  await page.waitForFunction((n) => Object.keys(window.decoded).length >= n, expected.length)
  const decoded = await page.evaluate(() => window.decoded)
  assert.deepEqual(Object.keys(decoded).sort(), expected)
  assert.ok(Math.abs(decoded.crush - 1.7) < 0.001)
  for (const name of ['ambient', 'combat']) {
    assert.ok(Math.abs(decoded[name] - loops[name] - 2 * loops.padding) < 0.1)
  }
  assert.equal(menu.active.length, 1)
  await click('Быстрый бой')
  await page.locator('.clock').waitFor()
  await page.locator('.countdown').waitFor({ state: 'hidden' })
  if (process.env.AUDIO_CAPTURE) await page.evaluate(() => window.recordBattle())
  await page.keyboard.down('w')
  await page.keyboard.down('Space')
  await page.waitForTimeout(4500)
  if (process.env.AUDIO_CAPTURE)
    await writeFile(
      process.env.AUDIO_CAPTURE,
      Buffer.from(await page.evaluate(() => window.finishRecording()), 'base64'),
    )
  await page.keyboard.up('w')
  await page.keyboard.up('Space')
  const battle = await snapshot('play')
  assert.ok(battle.active.length >= 2)
  assert.equal(battle.decodes, menu.decodes)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(560)
  const paused = await snapshot('play')
  assert.deepEqual(paused.active, menu.active)
  await click('Сдаться')
  await page.locator('.results').waitFor()
  await page.waitForTimeout(1800)
  const finish = await snapshot('finish')
  assert.deepEqual(finish.active, menu.active)
  await click('Гараж')
  await page.waitForFunction(() => window.overloadStats.mode === 'garage')
  await page.waitForTimeout(1200)
  const garage = await snapshot('garage')
  assert.deepEqual(garage.active, menu.active)
  assert.equal(garage.decodes, menu.decodes)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
