// Local production preview, disposable profiles. Run from repository root after npm run build + npm run preview.
// Writes to release/a0-tools/browser/ only. No microphone, desktop or system sound capture.
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const dir = 'release/a0-tools/browser/'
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
// Observe actual Soundtrack.update arguments on the live instance. No edits to the compiled bundle.
// This probe is absent from both performance sessions.
async function observe(p) {
  const c = await p.context().newCDPSession(p)
  const proto = await c.send('Runtime.evaluate', {
    expression:
      "import(performance.getEntriesByType('resource').find(x=>x.name.includes('/assets/engine-')).name).then(m=>m.Game.prototype)",
    awaitPromise: true,
  })
  const { objects } = await c.send('Runtime.queryObjects', { prototypeObjectId: proto.result.objectId })
  const result = await c.send('Runtime.callFunctionOn', {
    objectId: objects.objectId,
    functionDeclaration: `function(){
    const g=this.find(x=>x.canvas===document.getElementById('scene'))
    const update=g.sound.update
    const trace=window.trace={}
    g.sound.update=function(...args){
      const [f,index,speed]=args
      const key=g.mode+(g.paused?'-paused':g.delay>0?'-count':f?.events.length?'-event':'')
      if(!trace[key])trace[key]={mode:g.mode,paused:g.paused,network:!!g.network,clock:g.tick,
        args:[f===null?null:{tick:f.tick,events:f.events,done:f.done,winner:f.winner},index,speed]}
      return Reflect.apply(update,this,args)
    }
    return true
  }`,
    returnByValue: true,
  })
  assert.equal(result.result.value, true, JSON.stringify(result))
}
async function capture() {
  const p = await page(true)
  await observe(p)
  await drive(p)
  await p.evaluate(() => {
    const stream = document.querySelector('#scene').captureStream(30)
    stream.addTrack(window.mix.stream.getAudioTracks()[0])
    window.chunks = []
    const rec = (window.rec = new MediaRecorder(stream, {
      mimeType: 'video/webm;codecs=vp8,opus',
      videoBitsPerSecond: 3000000,
    }))
    rec.ondataavailable = (e) => window.chunks.push(e.data)
    rec.start()
  })
  await p.waitForFunction(() => window.overloadStats.tick >= 72)
  await p.screenshot({ path: dir + 'impact.jpg', quality: 90 })
  await p.waitForFunction(() => window.overloadStats.tick >= 120)
  await release(p)
  await p.keyboard.press('v')
  await p.waitForTimeout(500)
  await p.screenshot({ path: dir + 'vision.jpg', quality: 90 })
  await p.keyboard.press('v')
  await p.keyboard.press('Escape')
  await p.locator('.pause').waitFor()
  const paused = await data(p)
  await p.waitForTimeout(600)
  const after = await data(p)
  assert.equal(paused.tick, after.tick)
  report.pause = { start: paused.tick, after600ms: after.tick }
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
    for (const t of [0.4, 1.9, 2.9, 3.6]) {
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
  await writeFile(dir + 'duel.webm', decode(clip.raw))
  for (const [i, s] of clip.frames.entries()) await writeFile(dir + 'decoded-' + i + '.jpg', decode(s))
  report.clip = clip.stats
  assert.ok(clip.stats.peakLeft > 0.001 && new Set(clip.frames).size > 2)
  await button(p, 'Сдаться')
  await p.locator('.results').waitFor()
  await p.waitForTimeout(200)
  await button(p, 'Повтор')
  await p.locator('.replay input').waitFor()
  await p.waitForFunction(() => window.trace['replay-event'])
  await p.locator('.replay input').press('Home')
  await p.waitForFunction(() => window.trace['replay-paused'])
  report.trace = await p.evaluate(() => window.trace)
  assert.equal(report.trace['play-paused'].args[0], null)
  assert.equal(report.trace.finish.args[0], null)
  await p.close()
  console.log(report.clip, report.pause, Object.keys(report.trace))
}
try {
  await capture()
  for (const quality of [1, 2]) {
    const p = await page()
    await button(p, 'Настройки')
    const setting = p.locator('.row select').last()
    await setting.selectOption(String(quality))
    const label = await setting.locator('option:checked').innerText()
    await button(p, 'Назад')
    await drive(p)
    await p.waitForFunction(() => window.overloadStats.tick >= 120 || window.overloadStats.mode === 'finish')
    await release(p)
    await p.waitForTimeout(4000)
    const stats = await data(p)
    assert.ok(stats.frame.n > 0 && stats.step.n > 0)
    report.sessions.push({ quality, label, stats })
    console.log(quality, label, stats.fps, stats.mode, stats.tick)
    await p.close()
  }
  assert.deepEqual(report.errors, [])
  await writeFile(dir + 'browser.json', JSON.stringify(report, null, 2) + '\n')
} finally {
  await browser.close()
}
