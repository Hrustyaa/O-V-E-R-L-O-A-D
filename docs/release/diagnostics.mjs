// Run against a local Vite dev server only. QA supplies controller commands to
// normal Simulation instances in a fresh browser context, never edited frames.
import { chromium, webkit, firefox } from 'playwright'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
const base = process.env.BASE_URL ?? 'http://127.0.0.1:5199/'
const engine = process.env.BROWSER || 'chrome'
const dir = 'release/diagnostics' + (engine === 'chrome' ? '' : '/' + engine)
await mkdir(dir, { recursive: true })
const cases = [
  { name: 'light', robots: [1, 4], player: 1, id: 'P11' },
  { name: 'severe', robots: [1, 0], player: 1, id: 'P15' },
  { name: 'link', robots: [1, 1], id: 'P02' },
  { name: 'weapon', robots: [9, 8], player: 1, id: 'P13' },
  { name: 'wheel', robots: [5, 1], boost: false, boostOther: true, duration: 8, id: 'P10' },
  { name: 'multiple', robots: [9, 10], player: 1, id: 'P02' },
  { name: 'critical', robots: [2, 3], start: 0, arena: 2, duration: 24, id: 'P01' },
]
for (const x of ['mass-center', 'mass-offset', 'shield-panel', 'shield-armor']) {
  const bp = JSON.parse(await readFile('docs/polish/lab/' + x + '.json', 'utf8'))
  if (x.startsWith('mass'))
    cases.push(
      { name: x + '-turn', robots: [bp], boost: false, turn: 155, duration: 3, vision: 180 },
      { name: x + '-tilt', robots: [bp, 3], vision: 336 },
    )
  else cases.push({ name: x, robots: [bp, 1], id: 'P15', vision: 198 })
}
const browser = await (engine === 'firefox'
  ? firefox.launch()
  : engine === 'webkit'
    ? webkit.launch()
    : chromium.launch({ channel: 'chrome' }))
console.log(engine, browser.version())
const errors = []
const data = []
try {
  for (const test of cases) {
    if (process.argv.length > 2 && !process.argv.includes(test.name)) continue
    // Isolate test profiles, including transient replay and Showcase data.
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, locale: 'ru-RU' })
    page.setDefaultTimeout(15000)
    await page.routeWebSocket('**', () => {}) // Ignore Vite hot reloads during parallel QA.
    page.on('pageerror', (e) => {
      console.error(e)
      errors.push(e.message)
    })
    page.on('console', (m) => {
      if (m.type() === 'error') {
        console.error(m.text())
        errors.push(m.text())
      }
    })
    const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
    const shot = async (name) => {
      await page.mouse.move(8, 8)
      await page.waitForTimeout(330)
      await page.screenshot({ path: dir + '/' + name + '.jpg', quality: 94 })
    }
    await page.addInitScript(() => localStorage.setItem('overload-1', JSON.stringify({ muted: true })))
    await page.goto(base)
    await page.locator('.main-action').first().waitFor()
    await page.evaluate(async (test) => {
      const load = (file) =>
        import(
          performance
            .getEntriesByType('resource')
            .find((e) => e.name.includes('/src/' + file + '?') || e.name.endsWith('/src/' + file)).name
        )
      const { Game } = await load('engine.ts')
      // Lab and preset machines require Showcase, never settle them into Career.
      const { getProfile, setDemo } = await load('workshop/profile.ts')
      if (!getProfile().demo) await setDemo(true)
      const { presets } = await load('content.ts')
      const { idle } = await load('shared.ts')
      const { balance } = await load('vision.ts')
      window.support = balance
      const start = Game.prototype.start
      Game.prototype.start = function () {
        Game.prototype.start = start
        window.qa = this
        window.command = (k) =>
          k < (test.start ?? 120)
            ? idle()
            : { ...idle(), drive: 1, primary: true, boost: test.boost ?? true, turn: k >= test.turn ? 1 : 0 }
        start.call(
          this,
          {
            id: test.name,
            robots: test.robots.map((v) => (typeof v === 'number' ? presets[v] : v)),
            seed: 61,
            arena: test.arena ?? 0,
            mode: test.robots.length === 1 ? 'lab' : 'duel',
            duration: test.duration ?? 6,
            difficulty: 1,
          },
          test.player ?? 0,
        )
        this.pause(true)
      }
    }, test)
    await click('Быстрый бой')
    const result = await page.evaluate(async (test) => {
      const g = window.qa
      g.delay = 0
      const i = g.player
      const loads = []
      let tilt = 0,
        tiltTick = 0
      while (g.sim) {
        const inp = window.command(g.sim.tick)
        g.sim.step(
          g.config.robots.map((_, j) => (j === 1 && test.boostOther ? { ...inp, boost: true } : inp)),
        )
        const f = g.sim.frame()
        const bot = f.robots[i]
        const angle = (Math.acos(Math.max(-1, 1 - 2 * (bot.q[0] ** 2 + bot.q[2] ** 2))) * 180) / Math.PI
        if (f.tick > 120 && angle > tilt) {
          tilt = angle
          tiltTick = f.tick
        }
        if (
          [120, 180].includes(f.tick) ||
          (test.id === 'P15' &&
            f.events.some(
              (e) => e.robot === i && e.part === 'P15' && (e.kind === 'impact' || e.kind === 'detach'),
            ))
        ) {
          const part = bot.parts.find((p) => p.id === 'P15')
          const support = window.support(g.config.robots[i], bot)
          loads.push({
            tick: f.tick,
            footprint: support.hull,
            margin: support.margin,
            comProjection: support.plane === undefined ? undefined : [bot.com[0], support.plane, bot.com[2]],
            p: bot.p,
            com: bot.com,
            v: bot.v,
            w: bot.w,
            angle,
            kg: bot.mass,
            hp: part?.hp,
            function: part?.function,
            detached: part?.detached,
            wheelLoads: bot.parts.filter((p) => p.load > 0).map((p) => [p.id, p.load]),
            hits: f.events
              .filter((e) => e.robot === i && e.part === 'P15')
              .map((e) => [e.id, e.kind, e.impulse]),
            links: bot.connections.filter((l) => l.a === 'P15' || l.b === 'P15').map((l) => [l.id, l.health]),
          })
        }
        g.accept(f)
      }
      const { frames, config } = g.recording.record
      const bot = frames.at(-1).robots[i],
        p = bot.parts.find((p) => p.id === test.id)
      return {
        name: test.name,
        robots: config.robots.map((b) => b.name),
        player: i,
        arena: config.arena,
        end: frames.at(-1).tick,
        out: bot.out,
        mass: [frames[0].robots[i].mass, bot.mass],
        lost: bot.parts.filter((p) => p.detached).map((p) => p.id),
        part: p && {
          id: p.id,
          hp: p.hp,
          function: p.function,
          detached: p.detached,
          maxDent: Math.max(0, ...p.dents.map((d) => d.depth)),
          links: bot.connections.filter((l) => l.a === p.id || l.b === p.id).map((l) => [l.id, l.health]),
        },
        tilt,
        tiltTick,
        loads,
      }
    }, test)
    console.log(result.name, result.end, result.out, result.mass, result.part?.hp, result.part?.detached)
    if (test.name === 'light') assert(result.part.hp > 0.9 && result.part.hp < 1)
    if (test.name === 'severe') assert(result.part.hp < 0.35 && result.part.maxDent > 0)
    if (test.name === 'link')
      assert(result.part.hp === 1 && result.part.links.some(([, v]) => v < 0.7) && !result.part.detached)
    if (test.name === 'weapon') assert.equal(result.part.function, 0)
    if (test.name === 'wheel') assert.deepEqual(result.lost, [test.id])
    if (test.name === 'multiple') assert(result.lost.length >= 3)
    if (test.name === 'critical') assert.equal(result.out, 'core')
    data.push(result)
    await page.locator('.results').waitFor()
    if (test.id) {
      await click('Урон')
      await page.locator('.damage-views canvas').first().waitFor()
      await shot(test.name + '-assembly')
      const selected = page.locator('button.inspect[data-id="' + test.id + '"]')
      await selected.click()
      await page.locator('.insight [data-side="after"] strong').waitFor()
      await shot(test.name)
      assert.equal(await page.getByText('Не удалось сохранить результат').count(), 0)
      if (test.name === 'light') {
        await page.evaluate(() => {
          window.qa.options.lang = 'en'
        })
        await page.locator('button.inspect[data-id="P11"]').click()
        await page.locator('button.inspect[data-id="P11"]').click()
        await page.locator('.insight [data-side="after"] strong').waitFor()
        await shot('light-en')
        await page.evaluate(() => {
          window.qa.options.lang = 'ru'
        })
      }
      const pixels = await page.evaluate(() => {
        const [a, b] = Array.from(
          document.querySelectorAll('.damage-views canvas'),
          (c) => c.getContext('2d').getImageData(0, 0, c.width, c.height).data,
        )
        let delta = 0
        for (let i = 0; i < a.length; i += 4)
          if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 32)
            delta++
        return delta / (a.length / 4)
      })
      result.pixelShare = pixels
      assert(pixels > 0.002, test.name + ' 3D views indistinguishable: ' + pixels)
      if (test.name === 'severe') {
        await click('До удара')
        await shot('interactive-before')
        await click('После удара')
        await shot('interactive-after')
        await click('Вся машина')
        await click('Kill Cam')
        await page.locator('.strike-focus').waitFor()
        await shot('kill-cam')
        await page.locator('.replay .btn').first().click()
        await click('Урон')
        await selected.click()
        await shot('severe-return')
      }
    }
    if (test.vision) {
      await click('Повтор')
      await page.locator('.replay input').waitFor()
      await page.evaluate((tick) => {
        window.qa.scrub(tick)
        window.qa.act('vision')
      }, test.vision)
      await page.locator('.pv').waitFor()
      await shot(test.name + '-vision')
      if (test.turn) {
        await page.evaluate(() => window.qa.scrub(120))
        await shot(test.name + '-support')
      }
    }
    await page.close()
  }
  assert.deepEqual(errors, [])
  if (process.argv.length === 2) await writeFile(dir + '/measurements.json', JSON.stringify(data, null, 2))
} finally {
  await browser.close()
}
