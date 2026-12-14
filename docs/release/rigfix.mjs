import { chromium } from 'playwright'
import { createServer } from 'vite'
import { join, resolve } from 'node:path'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { once } from 'node:events'

// Isolated WebGL regression run. See rigfix.md for baseline setup and recording options.
const qa = resolve('release/rigfix')
const variant = process.argv[2] || 'new'
if (!['base', 'new'].includes(variant)) throw new Error('expected base|new')
const ffmpeg = process.env.FFMPEG ?? (existsSync('release/mix/ffmpeg') ? 'release/mix/ffmpeg' : 'ffmpeg')
const root = variant === 'base' ? join(qa, 'node_modules/base') : process.cwd()
const out = join(qa, variant)
mkdirSync(out, { recursive: true })
const server = await createServer({
  root,
  configFile: false,
  cacheDir: join(qa, 'node_modules/.vite-' + variant),
  plugins: [
    {
      name: 'rigfix',
      configureServer(s) {
        s.middlewares.use('/check.html', (req, res) => {
          res.setHeader('content-type', 'text/html')
          res.end(
            '<!doctype html><html><head><link rel="icon" href="data:,"></head><body style="margin:0"><canvas width="1280" height="720" style="width:1280px;height:720px"></canvas></body></html>',
          )
        })
      },
    },
  ],
  server: { host: '127.0.0.1', port: 4189, strictPort: false, hmr: false, watch: null },
  optimizeDeps: { entries: ['src/render/index.ts', 'src/sim/index.ts'] },
})
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const errors = []
try {
  await server.listen()
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  page.on('pageerror', (e) => {
    console.log(String(e))
    errors.push(String(e))
  })
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
    if (m.type() !== 'debug') console.log(m.type(), m.text().slice(0, 450))
  })
  page.on('response', (r) => {
    if (r.status() >= 400) console.log(r.url(), r.status())
  })
  console.log('Browser', browser.version(), variant, server.resolvedUrls.local[0])
  await page.goto(server.resolvedUrls.local[0] + 'check.html')
  await page.evaluate(async () => {
    const [{ Stage }, { initPhysics, Simulation }, { catalog, presets }, { idle }, { Recorder, seek }] =
      await Promise.all([
        import('/src/render/index.ts'),
        import('/src/sim/index.ts'),
        import('/src/content.ts'),
        import('/src/shared.ts'),
        import('/src/replay.ts'),
      ])
    await initPhysics()
    const stage = new Stage(document.querySelector('canvas'))
    const config = (robots) => ({
      id: 'qa',
      seed: 414,
      mode: 'duel',
      robots,
      arena: 1,
      difficulty: 1,
      duration: 180,
    })
    const snap = (frame, opts, jpeg = false) => {
      stage.draw(frame, { quality: 1, paused: true, shake: 0, ...opts })
      return document
        .querySelector('canvas')
        .toDataURL(jpeg ? 'image/jpeg' : 'image/png', 0.92)
        .split(',')[1]
    }
    const run = (robots, steps, input) => {
      const cfg = config(robots)
      const s = new Simulation(cfg)
      const recorded = [s.frame()]
      const diffs = []
      for (let i = 0; i < steps; i++) {
        s.step(input(i))
        recorded.push(s.frame())
        const wheel = s.robots[1]?.map.get('P06')
        if (wheel && !wheel.live) {
          const q = wheel.rotation
          const state = recorded.at(-1).robots[1].parts.find((x) => x.id === 'P06')
          diffs.push([s.tick, state.p, [q.x, q.y, q.z, q.w], state.angle])
        }
      }
      s.dispose()
      stage.match(cfg)
      const rec = new Recorder(cfg, robots.length === 2 ? 1 : 0)
      for (const f of recorded) rec.take(f)
      Object.assign(window, { recorded, diffs, clip: rec.record, seek })
    }
    const match = (type) => {
      if (type === 'wheel') {
        const input = { ...idle(), drive: 1, primary: true }
        run([presets[1], presets[1]], 180, () => [input, input])
      } else {
        const bp = structuredClone(presets[8])
        for (const p of bp.parts) if (p.type === 'crawler') p.type = type
        run([bp], 300, (i) => [
          {
            ...idle(),
            drive: i < 68 ? 0.27 : i < 145 ? -0.24 : 0,
            turn: i >= 165 && i < 265 ? 0.52 : 0,
            brake: (i >= 145 && i < 165) || i >= 265,
          },
        ])
      }
    }
    const frameAt = (type, tick, xray = false, jpeg = false, vision = false) => {
      const frame = recorded[tick]
      const wheel = type === 'wheel'
      const player = wheel ? 1 : 0
      const robot = frame.robots[player]
      const focus = robot.parts.find((x) => x.id === 'P06')
      const detached = focus.detached
      stage.lastPlayer = player
      stage.cameraMode = 'free'
      stage.snap = true
      stage.yaw = wheel ? 1.13 : 1.78
      stage.pitch = wheel ? 0.389 : 0.2
      stage.zoom = wheel ? 0.525 : 0.414
      stage.pan.set(0, 0.07, 0)
      if (wheel && detached) {
        const y = focus.p[1] - robot.p[1]
        const x = focus.p[0] - robot.p[0],
          z = focus.p[2] - robot.p[2]
        const dist = Math.hypot(x, y, z)
        const weight = 0.48 * Math.min(1, Math.max(0, (tick - diffs[0][0]) / 15))
        stage.pan.set(weight * x, weight * y + (1 - weight / 0.48) * 0.07, weight * z)
        stage.zoom = Math.min(1.35, 0.525 + Math.max(0, dist - 1.85) * 0.09)
      }
      stage.visionMode = 'damage'
      return snap(frame, { player, xray, vision, camera: 'free' }, jpeg)
    }
    const machines = () => {
      const stats = []
      const defs = catalog.map((d) => d.id)
      const bp = {
        ...presets[1],
        connections: [],
        parts: defs.map((type, i) => ({
          id: type,
          type,
          p: [(i % 10) * 2, 0, Math.floor(i / 10) * 2],
          rot: [0, 0, 0],
        })),
      }
      for (const robot of [bp, ...presets]) {
        stage.garage(robot, { xray: true })
        const rig = stage.rigs[0]
        const all = [...rig.pieces.values()]
        const signature = (p) =>
          [...p.meshes, ...(p.mount ? [p.mount] : [])].every(
            (m) => m.material.transparent && !m.material.depthWrite,
          )
        const ok = all.filter(signature).length
        const miss = all.filter((p) => !signature(p)).map((p) => p.data.type)
        stage.garage(robot, { xray: false })
        const restored = all.every((p) =>
          [...p.meshes, ...(p.mount ? [p.mount] : [])].every((m) => m.material === stage.mats.base),
        )
        stats.push({ name: robot === bp ? 'catalog' : robot.name, ok, miss, restored })
      }
      return stats
    }
    Object.assign(window, { stage, presets, snap, match, frameAt, machines })
  })
  function write(name, base64) {
    writeFileSync(join(out, name + '.png'), Buffer.from(base64, 'base64'))
  }
  const audit = await page.evaluate(() => machines())
  console.log('all', audit[0])
  writeFileSync(join(out, 'audit.json'), JSON.stringify(audit, null, 2))
  for (const i of [1, 8, 9, 10]) {
    await page.evaluate((i) => {
      stage.garage(presets[i], { reset: true })
      stage.zoom = 0.84
      stage.pitch = 0.385
    }, i)
    for (const xray of [false, true])
      write('garage-' + i + (xray ? '-scan' : ''), await page.evaluate((xray) => snap(null, { xray }), xray))
  }
  for (const type of ['wheel', 'crawler', 'track']) {
    await page.evaluate((t) => match(t), type)
    const states = await page.evaluate((t) => {
      const loss = diffs[0]?.[0]
      const info = []
      for (const tick of t === 'wheel'
        ? [loss, loss + 8, loss + 20, loss + 34, loss + 60, loss + 84]
        : [24, 54, 92, 176, 215, 279]) {
        if (!recorded[tick]) continue
        const frame = recorded[tick]
        const player = t === 'wheel' ? 1 : 0
        frameAt(t, tick, true)
        const robot = frame.robots[player]
        const p = robot.parts.find((x) => x.id === 'P06')
        const obj = stage.rigs[player].pieces.get('P06')
        const ref = diffs.find((x) => x[0] === tick)
        const q = obj.root.quaternion.toArray()
        const dot = ref
          ? q.reduce((a, v, i) => a + v * ref[2][i], 0) / (Math.hypot(...q) * Math.hypot(...ref[2]))
          : 0
        const angle = ref ? 2 * Math.acos(Math.min(1, Math.abs(dot))) : null
        info.push({
          tick,
          angle,
          scan: obj.meshes[0].material.transparent,
          detached: p.detached,
          focus: p.p,
          body: robot.p,
          drive: p.angle,
          tread: obj.track?.shoes.instanceMatrix.version,
        })
      }
      return { loss, info }
    }, type)
    console.log(
      type,
      states.loss,
      states.info.map((i) => [i.tick, i.angle, i.scan, i.drive, i.tread]),
    )
    if (variant === 'new') {
      if (type === 'wheel' && states.info.some((x) => !x.detached || x.scan || x.angle > 0.0001))
        errors.push('detached orientation/scan')
      if (type !== 'wheel' && new Set(states.info.map((x) => x.tread)).size !== states.info.length)
        errors.push('track animation')
    }
    writeFileSync(join(out, type + '.json'), JSON.stringify(states, null, 2))
    const ticks =
      type === 'wheel'
        ? [states.loss - 4, states.loss + 4, states.loss + 17, states.loss + 37, states.loss + 58]
        : [15, 31, 112, 210]
    for (const tick of ticks) {
      for (const xray of type === 'wheel' ? [true, false] : [false]) {
        write(
          type + '-' + tick + (xray ? '-scan' : ''),
          await page.evaluate(([type, tick, xray]) => frameAt(type, tick, xray), [type, tick, xray]),
        )
      }
    }
    if (type === 'wheel') {
      write(
        'vision',
        await page.evaluate((tick) => frameAt('wheel', tick, false, false, true), states.loss + 17),
      )
    }
    if (type === 'wheel') {
      const replay = await page.evaluate(() => {
        const loss = diffs[0][0]
        const checked = []
        for (const tick of [loss - 0.1, loss, loss + 6.5, loss - 4, loss + 13, loss + 57, loss + 58]) {
          const { pose, prev, alpha } = seek(clip, tick)
          const player = tick === loss + 57 ? 0 : 1
          stage.draw(pose, { prev, alpha, quality: 1, player, camera: 'free', xray: true, paused: true })
          checked.push({
            tick,
            player,
            wheels: stage.rigs.map((r) => r.pieces.get('P06').meshes[0].material.transparent),
            cores: stage.rigs.map((r) => r.pieces.get('P01').meshes[0].material.transparent),
          })
        }
        const sparse = []
        for (let i = 3; i <= 66; i += 6) {
          const { pose, prev, alpha } = seek(clip, i)
          stage.draw(pose, { prev, alpha, quality: 1, player: 1, camera: 'free', paused: true })
          const e = { tick: i }
          for (const id of ['P06', 'P15']) {
            const q = stage.rigs[1].pieces.get(id).root.quaternion.toArray()
            const ref = recorded[i].robots[1].parts.find((p) => p.id === id).q
            const dot = q.reduce((a, v, i) => a + v * ref[i], 0) / (Math.hypot(...q) * Math.hypot(...ref))
            e[id] = 2 * Math.acos(Math.min(1, Math.abs(dot)))
          }
          sparse.push(e)
        }
        return { checked, sparse }
      })
      if (variant === 'new') {
        for (const { tick, player, wheels, cores } of replay.checked) {
          if (cores[1 - player] || !cores[player] || wheels[1] !== (player === 1 && tick < states.loss))
            errors.push('snapshot ' + tick)
        }
        if (replay.sparse.some((x) => x.P15 > 0.2 || x.P06 > 0.2)) errors.push('sparse replay drift')
      }
      writeFileSync(join(out, 'replay.json'), JSON.stringify(replay, null, 2))
      console.log(
        'max angular error at sparse key midpoints',
        ...['P06', 'P15'].map((id) => Math.max(...replay.sparse.map((x) => x[id]))),
      )
    }
    if (process.argv.includes('--video')) {
      for (const scan of type === 'wheel' ? [false, true] : [false]) {
        const ff = spawn(
          ffmpeg,
          [
            '-hide_banner',
            '-loglevel',
            'error',
            '-y',
            '-f',
            'image2pipe',
            '-framerate',
            '30',
            '-vcodec',
            'mjpeg',
            '-i',
            '-',
            '-c:v',
            'libx264',
            '-pix_fmt',
            'yuv420p',
            '-crf',
            '18',
            '-movflags',
            '+faststart',
            join(out, type + (scan ? '-xray' : '') + '.mp4'),
          ],
          { stdio: ['pipe', 'ignore', 'inherit'] },
        )
        for (let tick = 0; tick <= (type === 'wheel' ? 170 : 300); tick += type === 'wheel' ? 1 : 2) {
          const jpg = await page.evaluate(
            ([type, tick, scan]) => frameAt(type, tick, scan, true),
            [type, tick, scan],
          )
          if (!ff.stdin.write(Buffer.from(jpg, 'base64'))) await once(ff.stdin, 'drain')
        }
        ff.stdin.end()
        const [code] = await once(ff, 'close')
        if (code !== 0) throw new Error('video capture failed')
        console.log('video', type, scan, code)
      }
    }
  }
  const memory = await page.evaluate(() => {
    const rows = []
    for (let i = 0; i < 4; i++) {
      stage.garage(presets[8], { reset: true })
      stage.draw(null, { quality: 1, paused: true, xray: true })
      const garage = stage.stats()
      stage.match(clip.config)
      frameAt('track', 31)
      const moving = stage.stats()
      frameAt('track', 31, true)
      const scan = stage.stats()
      frameAt('track', 31)
      const restored = stage.stats()
      rows.push({ garage, moving, scan, restored })
    }
    stage.dispose()
    return rows
  })
  console.log('resource counts', memory.at(-1))
  writeFileSync(join(out, 'resources.json'), JSON.stringify(memory, null, 2))
  if (
    variant === 'new' &&
    memory
      .slice(1)
      .some(
        (r) =>
          r.restored.geometries !== memory.at(-1).restored.geometries ||
          r.restored.textures !== memory.at(-1).restored.textures,
      )
  )
    errors.push('resource growth')
  if (variant !== 'base') {
    if (audit.some((row) => row.miss.length || !row.restored)) errors.push('catalog coverage')
  }
  console.log('errors', errors)
  if (errors.length) process.exitCode = 1
} finally {
  await browser.close()
  await server.close()
}
