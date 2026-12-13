import { beforeAll, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { initPhysics, Simulation } from '../src/sim'
import { presets } from '../src/content'
import { idle, type RobotBlueprint } from '../src/shared'
import { Recorder, seek } from '../src/replay'
import { compareDamage, damageView, damagedLink, reading } from '../src/ui/damageData'
import { analyzeStrike } from '../src/ui/review'
import { balance } from '../src/vision'

beforeAll(initPhysics)

// Same inputs on both seats; avoid coupling these regressions to AI tactics.
function run(robots: RobotBlueprint[], player = 0, boost = true) {
  const turning = robots.length === 1
  const sim = new Simulation({
    id: 'damage-review',
    mode: turning ? 'lab' : 'duel',
    robots,
    duration: turning ? 3 : 6,
    seed: 61,
    difficulty: 1,
    arena: 0,
  })
  try {
    const rec = new Recorder(sim.config, player)
    rec.take(sim.frame())
    let tilt = 0
    while (!sim.done) {
      const cmd =
        sim.tick < 120
          ? idle()
          : {
              ...idle(),
              drive: 1,
              primary: true,
              boost,
              turn: turning && sim.tick >= 155 ? 1 : 0,
            }
      sim.step(robots.map(() => cmd))
      const frame = sim.frame()
      rec.take(frame)
      if (frame.tick > 120) {
        const { q } = frame.robots[player]
        tilt = Math.max(tilt, Math.acos(Math.max(-1, 1 - 2 * (q[0] ** 2 + q[2] ** 2))))
      }
    }
    return { clip: rec.record, pair: compareDamage(rec.record), tilt }
  } finally {
    sim.dispose()
  }
}

it('keeps event-local Kill Cam readings separate from actual match endpoints without mutating either', () => {
  const { clip, pair } = run([presets[1], presets[0]], 1)
  const strike = analyzeStrike(clip, 1, 'P15')!
  const final = clip.frames.at(-1)!.robots[1].parts.find((p) => p.id === 'P15')!
  const start = pair.before.readings.get('P15')!
  expect(start.state.hp).toBe(1)
  expect(start.state.dents).toEqual([])
  expect(pair.after.readings.get('P15')!.issue).toBe('critical')
  expect(final.hp).toBeLessThan(strike.after!.state.hp)
  expect(final.dents.length).toBeGreaterThan(0)
  expect(pair.after.model.parts.find((p) => p.id === 'P15')!.wear).toEqual(final)
  const copy = JSON.stringify(clip)
  for (const tick of [360, 0, strike.event.tick - 1, strike.event.tick, 0]) seek(clip, tick)
  for (const side of [pair.before, pair.after]) {
    const view = damageView(side, 'P15')
    expect(view.model.parts).toHaveLength(1)
    expect(view.model.parts[0].wear).toEqual(side.readings.get('P15')!.state)
  }
  expect(JSON.stringify(clip)).toEqual(copy)
})

it('includes mount damage with intact shell and never rounds a recorded loss to 100%', () => {
  const { pair } = run([presets[1], presets[1]])
  const beam = pair.after.readings.get('P02')!
  expect(beam.state.hp).toBe(1)
  expect(beam.issue).toBe('link')
  expect(beam.state.detached).toBe(false)
  expect(pair.affected.map((p) => p.id)).toContain('P02')
  expect(damagedLink(pair, 'P02')!.after).toBeLessThan(0.65)
  expect(reading(0.99999)).toBe('>99.9%')
  expect(reading(undefined)).toBe('—')
})

it('hides the detached wheel on the chassis without changing camera bounds or rewriting detached state', () => {
  const { pair } = run([presets[1], presets[3]], 0, false)
  expect(pair.before.hidden).toEqual([])
  expect(pair.after.hidden).toEqual(['P06'])
  expect(pair.before.model.parts.map((p) => p.p)).toEqual(pair.after.model.parts.map((p) => p.p))
  const loose = damageView(pair.after, 'P06')
  expect(loose.hidden).toEqual([])
  expect(loose.model.parts[0].wear!.detached).toBe(true)
  expect(pair.after.mass).toBeLessThan(pair.before.mass)
})

it('retains actual pre-existing damage, missing links and the first available tick of a truncated clip', () => {
  const { clip } = run([presets[1], presets[0]], 1)
  clip.frames = clip.frames.slice(-4)
  Reflect.deleteProperty(clip.frames[0].robots[1], 'connections')
  const pair = compareDamage(clip)
  expect(pair.before.tick).toBeGreaterThan(0)
  expect(pair.before.readings.get('P15')!.state.hp).toBeLessThan(1)
  expect(damagedLink(pair, 'P15')!.before).toBeUndefined()
})

function fixture(name: string): RobotBlueprint {
  return JSON.parse(readFileSync('docs/polish/lab/' + name + '.json', 'utf8'))
}
it('A6 reports measured support and turn response separately from actual rollover in a second trial', () => {
  const [a, b] = ['mass-center', 'mass-offset'].map(fixture)
  const trial = (bp: RobotBlueprint) => {
    const { clip } = run([bp], 0, false)
    const initial = seek(clip, 120).frame.robots[0],
      turn = seek(clip, 180).frame.robots[0]
    const support = balance(bp, initial)
    expect(support.loaded).toBe(4)
    expect(support.estimated).toBe(false)
    expect(support.margin).toBeGreaterThan(0)
    expect(balance(bp, turn).margin).toBeUndefined()
    expect(Math.abs(turn.w[1])).toBeGreaterThan(0.1)
    return { mass: initial.mass, drift: turn.p[0] - initial.p[0], tilt: run([bp, presets[3]]).tilt }
  }
  const centered = trial(a),
    offset = trial(b)
  expect(centered.mass).toEqual(offset.mass)
  expect(Math.abs(centered.drift - offset.drift)).toBeGreaterThan(0.1)
  expect(centered.tilt).toBeLessThan(Math.PI / 2)
  expect(offset.tilt).toBeGreaterThan(Math.PI / 2)
})

it('A6 compares real shield impacts and changes attached mass only on separation', () => {
  const [light, heavy] = ['shield-panel', 'shield-armor'].map((name) => run([fixture(name), presets[1]]))
  for (const { clip } of [light, heavy]) {
    const impact = clip.frames
      .flatMap((f) => f.events)
      .find((e) => e.robot === 0 && e.kind === 'impact' && e.part === 'P15')!
    expect(impact.impulse).toBeGreaterThan(0)
  }
  expect(light.pair.after.hidden).toContain('P15')
  expect(light.pair.before.mass - light.pair.after.mass).toBe(4)
  expect(heavy.pair.after.hidden).not.toContain('P15')
  expect(heavy.pair.after.mass).toBe(heavy.pair.before.mass)
})

it('preserves the original start of a long run outside the bounded replay window', () => {
  const { clip } = run([presets[1], presets[0]], 1)
  const rec = new Recorder(clip.config, clip.player)
  // Exercise the rolling buffer without generating another six minutes of physics.
  rec.take(clip.frames[0])
  const end = clip.frames.at(-1)!
  for (let i = 1; i <= 3800; i++) rec.take({ ...end, tick: 6 * i, events: [] })
  expect(rec.record.frames[0].tick).toBeGreaterThan(0)
  expect(rec.record.frames.length).toBeLessThanOrEqual(3600)
  const pair = compareDamage(rec.record)
  expect(pair.before.tick).toBe(0)
  expect(pair.before.readings.get('P15')!.state.hp).toBe(1)
  expect(pair.after.readings.get('P15')!.state.hp).toBeLessThan(0.4)
})
