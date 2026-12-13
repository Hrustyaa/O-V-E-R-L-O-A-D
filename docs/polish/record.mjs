// Local production preview, disposable profiles. Run from repository root after npm run build + npm run preview.
// Writes to release/polish/movie/ only. No microphone, desktop or system sound capture.
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const dir = 'release/polish/movie/'
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const viewport = { width: 1280, height: 720 }
const report = { browser: browser.version(), viewport, errors: [], sessions: [] }
const button = (p, name) => p.getByRole('button', { name, exact: true }).first().click()
const data = (p) => p.evaluate(() => window.overloadStats)
async function page(capture = false) {
  const p = await browser.newPage({ viewport, serviceWorkers: 'block', locale: 'ru-RU' })
  p.on('pageerror', (e) => report.errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') report.errors.push(m.text())
  })
  if (capture)
    await p.addInitScript(() => {
      const link = AudioNode.prototype.connect
      AudioNode.prototype.connect = function (...args) {
        const out = Reflect.apply(link, this, args)
        if (args[0] === this.context.destination) {
          window.mix ??= this.context.createMediaStreamDestination()
          Reflect.apply(link, this, [window.mix])
        }
        return out
      }
    })
  await p.goto('http://127.0.0.1:4173/?metrics')
  await p.locator('.main-nav').waitFor()
  await p.evaluate(() => document.fonts.ready)
  return p
}
async function drive(p) {
  await button(p, 'Быстрый бой')
  await p.locator('.vitals').waitFor()
  await p.keyboard.down('w')
  await p.keyboard.down('Space')
}
async function release(p) {
  await p.keyboard.up('w')
  await p.keyboard.up('Space')
}

try {
  const p = await page(true)
  const c = await p.context().newCDPSession(p)
  let drawn = 0,
    sending = false
  await p.evaluate(() => {
    const surface = (window.surface = document.createElement('canvas'))
    surface.width = 1280
    surface.height = 720
  })
  c.on('Page.screencastFrame', async ({ data, sessionId }) => {
    await c.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
    if (sending) return
    sending = true
    try {
      await p.evaluate(async (data) => {
        const img = new Image()
        img.src = 'data:image/jpeg;base64,' + data
        await img.decode()
        surface.getContext('2d').drawImage(img, 0, 0, 1280, 720)
      }, data)
      drawn++
    } finally {
      sending = false
    }
  })
  await c.send('Page.startScreencast', {
    format: 'jpeg',
    quality: 88,
    maxWidth: 1280,
    maxHeight: 720,
    everyNthFrame: 1,
  })
  await p.mouse.click(8, 8)
  await p.waitForTimeout(350)
  assert.ok(drawn)
  await p.evaluate(() => {
    const stream = window.surface.captureStream(30)
    stream.addTrack(window.mix.stream.getAudioTracks()[0])
    window.chunks = []
    const rec = (window.rec = new MediaRecorder(stream, {
      mimeType: 'video/webm;codecs=vp8,opus',
      videoBitsPerSecond: 3350000,
    }))
    rec.ondataavailable = (e) => window.chunks.push(e.data)
    rec.start()
  })
  await p.waitForTimeout(950)
  await drive(p)
  await p.waitForFunction(() => window.overloadStats.tick >= 103)
  await p.keyboard.press('v')
  await p.waitForTimeout(1250)
  await p.locator('.pv-tabs button').filter({ hasText: 'Силы' }).click()
  await p.waitForTimeout(960)
  await release(p)
  await p.keyboard.press('x')
  await p.locator('.pv-tabs button').filter({ hasText: 'Повреждения' }).click()
  await p.waitForTimeout(1260)
  await p.keyboard.press('Escape')
  await button(p, 'Сдаться')
  await p.locator('.results').waitFor()
  await p.waitForTimeout(1550)
  await button(p, 'Kill Cam')
  await p.waitForTimeout(3300)
  await button(p, 'Назад')
  await button(p, 'Гараж')
  await p.locator('.ovw-summary').waitFor()
  await p.waitForTimeout(1600)
  await c.send('Page.stopScreencast')
  const clip = await p.evaluate(async () => {
    await new Promise((done) => {
      window.rec.onstop = done
      window.rec.stop()
    })
    const blob = new Blob(window.chunks, { type: 'video/webm' })
    const mix = await window.mix.context.decodeAudioData(await blob.arrayBuffer())
    let peak = 0,
      squares = 0
    for (const v of mix.getChannelData(0)) {
      peak = Math.max(peak, Math.abs(v))
      squares += v * v
    }
    const url = URL.createObjectURL(blob)
    const video = document.createElement('video')
    video.muted = true
    await new Promise((resolve, reject) => {
      video.onloadeddata = resolve
      video.onerror = reject
      video.src = url
    })
    await video.play()
    const canvas = document.createElement('canvas')
    canvas.width = 480
    canvas.height = 270
    const frames = []
    for (const t of [0.4, 2.2, 4.1, 5.5, 6.6, 7.8, 9.3, 11.9, 13.3, 14.8]) {
      while (!video.ended && video.currentTime < t) await new Promise((r) => setTimeout(r, 25))
      canvas.getContext('2d').drawImage(video, 0, 0, 480, 270)
      frames.push(canvas.toDataURL('image/jpeg', 0.85))
    }
    URL.revokeObjectURL(url)
    const raw = await new Promise((done) => {
      const r = new FileReader()
      r.onload = () => done(r.result)
      r.readAsDataURL(blob)
    })
    return {
      raw,
      frames,
      stats: {
        mime: rec.mimeType,
        width: video.videoWidth,
        height: video.videoHeight,
        bytes: blob.size,
        audioSeconds: mix.duration,
        decodedSampleRate: mix.sampleRate,
        channels: mix.numberOfChannels,
        peakLeft: peak,
        rmsLeft: Math.sqrt(squares / mix.length),
      },
    }
  })
  const decode = (s) => Buffer.from(s.split(',')[1], 'base64')
  await writeFile(dir + 'defense.webm', decode(clip.raw))
  for (const [i, s] of clip.frames.entries()) await writeFile(dir + 'decoded-' + i + '.jpg', decode(s))
  report.clip = clip.stats
  assert.ok(clip.stats.peakLeft > 0.001 && new Set(clip.frames).size > 2)

  report.drawn = drawn
  assert.deepEqual(report.errors, [])
  await writeFile(dir + 'recording.json', JSON.stringify(report, null, 2) + '\n')
  console.log(report)
} finally {
  await browser.close()
}
