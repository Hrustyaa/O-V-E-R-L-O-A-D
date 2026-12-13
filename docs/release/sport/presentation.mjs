import { chromium } from 'playwright'
import fs from 'node:fs/promises'
import assert from 'node:assert/strict'
const base = process.env.BASE_URL || 'http://127.0.0.1:4189/'
const out = process.argv[2] || 'release/sport/art'
const video = process.env.MOVIE === '1'
await fs.mkdir(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const p = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    locale: 'ru-RU',
    serviceWorkers: 'block',
    ...(video ? { recordVideo: { dir: out, size: { width: 1280, height: 720 } } } : {}),
  })
  p.setDefaultTimeout(12000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 400))
  })
  await p.addInitScript(
    ({ q, lang, video }) => {
      localStorage.setItem('overload-1', JSON.stringify({ quality: q, lang }))
      window.events = []
      if (video) {
        const connect = AudioNode.prototype.connect
        AudioNode.prototype.connect = function (d, ...args) {
          if (d instanceof AudioDestinationNode && !window.rec) {
            const ctx = this.context,
              s = ctx.createMediaStreamDestination()
            connect.call(this, s)
            const rec = (window.rec = new MediaRecorder(s.stream, {
              mimeType: 'audio/webm;codecs=opus',
              audioBitsPerSecond: 192000,
            }))
            const data = []
            rec.ondataavailable = (e) => data.push(e.data)
            window.finish = () =>
              new Promise((resolve) => {
                rec.onstop = () => {
                  const reader = new FileReader()
                  reader.onload = () =>
                    resolve({
                      file: reader.result.split(',')[1],
                      length: ctx.currentTime - window.originTime,
                      events: window.events,
                    })
                  reader.readAsDataURL(new Blob(data))
                }
                rec.stop()
              })
            window.originTime = ctx.currentTime
            window.events.push(['audio', performance.now()])
            rec.start()
          }
          return connect.call(this, d, ...args)
        }
      }
      document.addEventListener(
        'click',
        (e) => {
          if (!e.target.closest('.main-action')) return
          const old = Math.random
          Math.random = () => {
            Math.random = old
            return 71443.5 / 0x7fffffff
          }
          setTimeout(() => {
            Math.random = old
          }, 0)
          window.events.push(['quick', performance.now()])
        },
        true,
      )
    },
    { q: Number(process.env.Q ?? 2), lang: process.env.LANG_GAME || 'ru', video },
  )
  const shot = async (name) => p.screenshot({ path: out + '/' + name + '.jpg', quality: 95 })
  await p.goto(base + '?metrics')
  await p.locator('.main-nav').waitFor()
  await p.mouse.click(965, 480)
  await p.waitForTimeout(720)
  if (!video) await shot('menu')
  console.log(
    await p.evaluate(() => [window.overloadStats.renderer, document.querySelector('.menu').className]),
  )
  await p.mouse.move(730, 390, { steps: 16 })
  await p.waitForTimeout(video ? 8400 : 420)
  if (!video) await shot('menu2')
  await p.locator('.main-action').click()
  await p.keyboard.down('w')
  await p.keyboard.down('Space')
  await p.locator('.countdown').waitFor()
  if (!video) {
    await p.waitForTimeout(180)
    await shot('entry')
    await p.waitForTimeout(560)
    await shot('approach')
  }
  await p.waitForFunction(() => window.overloadStats.tick > 3)
  if (!video) await shot('fight')
  await p.waitForFunction(() => window.overloadStats.tick >= 73)
  if (!video) await shot('impact')
  await p.waitForFunction(() => window.overloadStats.tick >= 165)
  if (!video) await shot('feedback')
  if (video) {
    await p.keyboard.up('w')
    await p.keyboard.down('a')
    await p.waitForTimeout(820)
    await p.keyboard.up('a')
    await p.keyboard.down('w')
    await p.waitForTimeout(8100)
    const { file, ...stats } = await p.evaluate(() => window.finish())
    await fs.writeFile(out + '/sound.webm', Buffer.from(file, 'base64'))
    await fs.writeFile(out + '/meta.json', JSON.stringify(stats))
    console.log(stats)
  }
  console.log(
    await p.evaluate(() => [
      window.overloadStats.tick,
      window.overloadStats.roster,
      window.overloadStats.renderer,
      window.overloadStats.impulse,
    ]),
  )
  if (video) {
    const file = p.video()
    await p.close()
    await file.saveAs(out + '/screen.webm')
    await file.delete()
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
