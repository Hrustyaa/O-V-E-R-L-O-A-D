import { chromium } from 'playwright'
import { writeFile, mkdir } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { once } from 'node:events'
const out = process.argv[2] ?? 'release/finalqa/perf'
const base = process.env.BASE_URL || 'http://127.0.0.1:4173/'
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-precise-memory-info'] })
const matrix = process.env.PRESET !== undefined
const viewport = matrix ? { width: 1440, height: 900 } : { width: 1920, height: 1080 }
const p = await browser.newPage({
  viewport,
  deviceScaleFactor: matrix ? 2 : 1,
  serviceWorkers: 'block',
  locale: 'ru-RU',
})
p.setDefaultTimeout(12000)
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
p.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})
const click = (name) => p.getByRole('button', { name, exact: true }).first().click()
const cdp = await p.context().newCDPSession(p)
const trace = !matrix && !process.env.NO_TRACE
const stress = process.env.STRESS === '1'
const until = (tick) =>
  p.waitForFunction((t) => window.probe.tick >= t || window.probe.mode === 'finish', tick, { timeout: 40000 })
const leave = async () => {
  if (await p.evaluate(() => window.probe.mode === 'play')) {
    await p.keyboard.press('Escape')
    await click('Сдаться')
  }
  await p.locator('.results').waitFor()
}
const begin = async (name) => {
  await p.evaluate((n) => (window.probe.label = n), name)
  await p.locator('.vitals').waitFor()
  await p.keyboard.down('w')
  await p.keyboard.down('Space')
}
const end = async () => {
  await p.keyboard.up('w')
  await p.keyboard.up('Space')
  console.log(
    await p.evaluate(() => [
      window.probe.label,
      window.probe.rows.length,
      window.overloadStats.roster,
      window.overloadStats.tick,
      window.probe.seed,
    ]),
  )
  await p.evaluate(() => {
    window.probe.snapshots[window.probe.label] = window.overloadStats
    window.probe.label = ''
  })
}
try {
  if (stress)
    await p.addInitScript(() => {
      const live = new WeakSet()
      const { connect, disconnect } = AudioNode.prototype
      window.audioConnected = 0
      AudioNode.prototype.connect = function (...args) {
        const result = connect.apply(this, args)
        if (!live.has(this)) {
          live.add(this)
          window.audioConnected++
        }
        return result
      }
      AudioNode.prototype.disconnect = function (...args) {
        const result = disconnect.apply(this, args)
        if (!args.length && live.delete(this)) window.audioConnected--
        return result
      }
    })
  await p.goto(base + '?metrics')
  await click('Настройки')
  await p
    .locator('.row select')
    .last()
    .selectOption(process.env.PRESET ?? '1')
  await click('Назад')
  // Test-only observation of the App prop on the production React root.
  // No production bundle rewrites, commands or simulation state injected.
  await p.locator('.main-nav').evaluate(
    (el, [stress, matrix]) => {
      let node = el[Object.keys(el).find((k) => k.startsWith('__reactFiber'))]
      while (node && !node.memoizedProps?.game) node = node.return
      const g = node.memoizedProps.game,
        stage = g.stage,
        gfx = stage.gfx,
        fx = stage.fx
      const probe = (window.probe = {
        rows: [],
        stress,
        tasks: [],
        snapshots: {},
        label: '',
        get tick() {
          return g.tick
        },
        get mode() {
          return g.mode
        },
        build: document.querySelector('script[src]').src,
        quality: g.options.quality,
      })
      const gl = gfx.getContext(),
        ext = gl.getExtension('WEBGL_debug_renderer_info')
      probe.device = ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
      new PerformanceObserver((xs) => {
        for (const item of xs.getEntries()) probe.tasks.push([item.startTime, item.duration])
      }).observe({ type: 'longtask' })
      // Fix just the match seed drawn in the Start button handler. Three's object IDs remain random.
      document.addEventListener(
        'click',
        (e) => {
          if (!e.target.closest('.main-action') && e.target.closest('button')?.textContent.trim() !== 'Старт')
            return
          const old = Math.random
          Math.random = () => {
            Math.random = old
            return 71443.5 / 0x7fffffff
          }
          setTimeout(() => {
            Math.random = old
          }, 0)
        },
        true,
      )
      let costs = {},
        ev = [],
        first = 0,
        voices = 0
      for (const proto of [AudioBufferSourceNode.prototype, OscillatorNode.prototype]) {
        const start = proto.start
        proto.start = function (...args) {
          voices++
          this.addEventListener('ended', () => voices--, { once: true })
          return start.apply(this, args)
        }
      }
      for (const [o, k, key] of [
        [stage, 'draw', 'draw'],
        [fx, 'update', 'fx'],
        [fx, 'impact', 'impact'],
        [g.sound, 'update', 'sound'],
        [g.delivered, 'take', 'events'],
        [g, 'step', 'step'],
        [gfx, 'render', 'render'],
        [gl, 'compileShader', 'compile'],
        [gl, 'createBuffer', 'buffer'],
      ]) {
        const original = o[k]
        if (!original) throw Error('Missing probe target ' + k)
        o[k] = function (...args) {
          const a = performance.now()
          if (!first) first = a
          const ret = original.apply(this, args)
          costs[key] = (costs[key] || 0) + performance.now() - a
          if (key === 'compile' || key === 'buffer') costs[key + 'N'] = (costs[key + 'N'] || 0) + 1
          if (key === 'events') ev = ret
          return ret
        }
      }
      const rotors = new Set(['drum', 'horizontal', 'vertical', 'saw'])
      let prev = 0,
        seq = 0,
        materials = 0,
        lights = 0,
        shadows = 0
      const measure = (now) => {
        const cpu = first ? performance.now() - first : 0
        const label = probe.label
        const lobby = ['menu', 'garage', 'editor'].includes(label)
        if (
          label &&
          (lobby || (g.tick > 0 && ((g.mode === 'play' && !g.paused && !g.delay) || g.mode === 'replay')))
        ) {
          const hits = ev.filter((e) => ['impact', 'contact'].includes(e.kind) && e.impulse > 0)
          const J = Math.max(0, ...hits.map((e) => e.impulse))
          const detached = ev.filter((e) => e.kind === 'detach').length
          if (J >= 300 || detached)
            performance.mark(label + ':' + g.tick + ':J' + Math.round(J) + ':detach' + detached)
          if (seq++ % 30 === 0 || !prev) {
            let unique = new Set()
            lights = shadows = 0
            stage.scene.traverseVisible((x) => {
              if (x.isLight) {
                lights++
                if (x.castShadow) shadows++
              }
              if (x.material) unique.add(x.material)
            })
            materials = unique.size
          }
          const stats = gfx.info
          const robots = lobby ? [] : g.frame.robots
          const rpms = robots.map((bot, i) =>
            Math.max(
              0,
              ...bot.parts.map((s) =>
                !s.detached && rotors.has(stage.rigs[i]?.pieces.get(s.id)?.data.type)
                  ? Math.abs(s.rpm || 0)
                  : 0,
              ),
            ),
          )
          const row = {
            ...(matrix
              ? {
                  lights,
                  shadows,
                  gpu: stage.gpu?.samples.at(-1),
                  bloom: !!stage.highlights,
                  shadowRes: shadows ? stage.place?.key.shadow.mapSize.width : 0,
                  pixels: gfx.domElement.width * gfx.domElement.height,
                }
              : {}),
            label,
            tick: g.tick,
            now,
            dt: prev ? now - prev : 0,
            cpu,
            ...costs,
            slow: g.slow > 0,
            vision: g.vision,
            xray: g.xray,
            J,
            detached,
            dual: hits.some((h) => rpms[h.robot] > 300 && rpms[h.attacker] > 300),
            wear: ev.filter((e) => e.kind === 'wear' || e.kind === 'crush').length,
            debris: robots.reduce((n, b) => n + b.parts.filter((s) => s.detached).length, 0),
            particles: fx.pool.reduce(
              (n, a) => n + (a.life > 0 && fx.tick >= a.birth && fx.tick - a.birth < a.life * 60),
              0,
            ),
            materials,
            calls: stats.render.calls,
            geo: stats.memory.geometries,
            programs: stats.programs.length,
            voices,
            heap: performance.memory.usedJSHeapSize,
          }
          if (stress) {
            row.scrape = g.sound.loops.has('scrape')
            row.nodesWithOutputs = window.audioConnected
            if (ev.length)
              row.details = ev.map((e) => {
                const part = g.sim?.robots[e.robot]?.map.get(e.part)
                return {
                  kind: e.kind,
                  owner: e.robot,
                  other: e.attacker,
                  type: part?.type,
                  kg: part?.def.mass,
                  rpm: Math.round(part?.state.rpm ?? 0),
                  j: e.impulse,
                  p: e.p,
                }
              })
          }
          probe.rows.push(row)
          prev = now
          if (!lobby) probe.seed = g.config.seed
        } else prev = 0
        costs = {}
        first = 0
        ev = []
        requestAnimationFrame(measure)
      }
      requestAnimationFrame(measure)
    },
    [stress, matrix],
  )
  if (matrix) {
    const sample = async (name) => {
      await p.waitForTimeout(800)
      await p.evaluate((n) => (window.probe.label = n), name)
      await p.waitForTimeout(3100)
      await p.evaluate(() => (window.probe.label = ''))
      await p.screenshot({ path: out + '/' + name + '.jpg' })
    }
    await sample('menu')
    await click('Гараж')
    await sample('garage')
    await p.locator('.ovw-foot').getByText('Конструктор').click()
    await sample('editor')
    await p.keyboard.press('Escape')
    await p.locator('.ovw-garage').waitFor()
    await p.keyboard.press('Escape')
    await p.locator('.main-nav').waitFor()
  }
  if (trace)
    await cdp.send('Tracing.start', {
      categories: 'devtools.timeline,blink.user_timing,v8,disabled-by-default-v8.gc',
      transferMode: 'ReturnAsStream',
    })
  await p.locator('.main-action').click()
  await begin('duel')
  await until(340)
  await end()
  await leave()
  await click('Kill Cam')
  await p.locator('.replay').waitFor()
  await p.evaluate(() => (window.probe.label = 'kill'))
  await p.waitForTimeout(2650)
  await end()
  await click('Назад')
  await click('Меню')
  for (const label of ['ffa', 'vision']) {
    await click('Режимы игры')
    if (label === 'ffa') await click('Открыть все детали')
    await click('Каждый за себя')
    await click('Старт')
    const repair = p.locator('#root>.pause .hot').first()
    if (await repair.isVisible()) await repair.click()
    await begin(label)
    if (label === 'vision') {
      await until(35)
      await p.keyboard.press('v')
    }
    await until(510)
    if (label === 'vision') {
      await p.keyboard.press('x')
      await until(stress ? 1610 : 710)
    }
    await end()
    await leave()
    await click('Меню')
  }
  const result = await p.evaluate(() => ({ ...window.probe, stats: window.overloadStats }))
  if (stress) {
    await p.waitForTimeout(600)
    result.after = await p.evaluate(() => window.audioConnected)
  }
  console.log({ quality: result.quality, seed: result.seed, device: result.device, errors })
  await writeFile(
    out + '/frames.json.gz',
    gzipSync(JSON.stringify({ viewport, browser: browser.version(), errors, ...result })),
  )
  if (trace) {
    const done = once(cdp, 'Tracing.tracingComplete')
    await cdp.send('Tracing.end')
    const [{ stream }] = await done
    const chunks = []
    for (;;) {
      const r = await cdp.send('IO.read', { handle: stream })
      chunks.push(Buffer.from(r.data, r.base64Encoded ? 'base64' : 'utf8'))
      if (r.eof) break
    }
    await cdp.send('IO.close', { handle: stream })
    await writeFile(out + '/chrome.json.gz', gzipSync(Buffer.concat(chunks)))
  }
  if (result.seed !== 71443) throw Error('Unexpected seed ' + result.seed)
  if (errors.length) throw Error(errors.join('\n'))
} catch (e) {
  console.log(
    await p
      .locator('body')
      .innerText()
      .catch(() => ''),
    errors,
  )
  throw e
} finally {
  await browser.close()
}
