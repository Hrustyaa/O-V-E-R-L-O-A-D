import { beforeAll, expect, it } from 'vitest'
import { presets } from '../src/content'
import { initPhysics, Simulation } from '../src/sim'
import { measurements } from '../src/sim/measurements'
import { idle, type ReplayFrame, type ImpactEvent } from '../src/shared'
import { balance, latestContact, staticBalance, stateOf, assignment } from '../src/vision'
import { analyze } from '../src/workshop/graph'

beforeAll(initPhysics)

function frame(bp = presets[1], lift = 0, arena = 1) {
  const sim = new Simulation({
    mode: 'lab',
    id: 'vision',
    robots: [bp],
    seed: 883,
    arena,
    duration: 20,
    difficulty: 1,
  })
  try {
    for (let i = 0; i < 48; i++) sim.step([{ ...idle(), lift }])
    return sim.frame().robots[0]
  } finally {
    sim.dispose()
  }
}
it('uses measured normal loads and excludes detached members, even with a stale load', () => {
  const bp = presets[1],
    bot = frame(bp)
  const original = balance(bp, bot)
  expect(original.loaded).toBeGreaterThan(2)
  expect(original.estimated).toBe(false)
  expect(original.points.reduce((sum, p) => sum + p.load, 0)).toBeCloseTo(original.total, 6)
  const part = original.wheels.find((w) => w.load)!.part!
  const current = measurements(part)![0]
  expect(Math.hypot(...current.reaction!)).toBeCloseTo(current.load!, 3)
  part.detached = true
  expect(stateOf(part)).toBe('detached')
  const changed = balance(bp, bot)
  expect(changed.total).toBeCloseTo(original.total - part.load, 5)
  expect(changed.loaded).toBe(original.loaded - 1)
  expect(measurements(part)).toBeUndefined()
  expect(changed.points.some((p) => p.p === current.p)).toBe(false)
})
it('retains scalar data on archive/transport, never fabricates reactions or static stability', () => {
  const bp = presets[1],
    bot = frame(bp, 0, 6)
  const saved = structuredClone(bot),
    base = balance(bp, bot),
    replay = balance(bp, saved)
  expect(base.loaded).toBeGreaterThan(0)
  expect(replay.estimated).toBe(true)
  expect(replay.total).toBe(base.total)
  expect(replay.margin).toBeUndefined()
  expect(saved.parts.every((s) => !measurements(s))).toBe(true)
  bot.w = [3, 0, 0]
  expect(balance(bp, bot).margin).toBeUndefined()
  bot.v = bot.w = [0, 0, 0]
  bot.q = [0.707, 0, 0, 0.707]
  expect(balance(bp, bot).margin).toBeUndefined()
})
it('keeps missing wheels distinct from unloaded and broken ones', () => {
  const bp = presets[1],
    bot = frame(bp)
  for (const p of bot.parts) p.load = 0
  const empty = balance(bp, bot)
  expect(empty.loaded).toBe(0)
  expect(empty.hull).toEqual([])
  expect(empty.margin).toBeUndefined()
  bot.parts = []
  expect(balance(bp, bot).unknown).toBe(empty.wheels.length)
  expect(stateOf(undefined)).toBe('unknown')
  expect(assignment('core')).toEqual({ rpm: false, wheel: false, thrust: false })
  expect(assignment('motor').rpm).toBe(false)
  expect(assignment('horizontal').rpm).toBe(true)
})
it('reports actual thrust in flight without a wheel support plane', () => {
  const bp = presets[10],
    bot = frame(bp, 1)
  const sample = balance(bp, bot)
  expect(sample.loaded).toBe(0)
  expect(sample.plane).toBeUndefined()
  const engine = bot.parts.find((p) => p.thrust > 0 && measurements(p)?.length)!
  expect(Math.hypot(...measurements(engine)![0].force)).toBeCloseTo(engine.thrust, 3)
})
it('uses a signed geometric garage margin only for area supports', () => {
  const a = analyze(presets[1])
  expect(staticBalance(a).margin).toBe(a.margin)
  expect(staticBalance({ ...a, hull: [] }).margin).toBeUndefined()
})
it('reads an event once its recorded frame is reached, respects focus and reverse seek', () => {
  const event: ImpactEvent = {
    id: '20.0',
    tick: 20,
    robot: 0,
    attacker: 1,
    part: 'A',
    kind: 'impact',
    impulse: 23,
    damage: 0.1,
    p: [0, 0, 1],
    n: [0, 0, -1],
  }
  const frames: ReplayFrame[] = [
    {
      tick: 24,
      events: [event, { ...event, id: '20.1', kind: 'detach' }, { ...event, id: '20.2', robot: 1 }],
      done: false,
      robots: [],
      gravity: 9.81,
      hazards: [],
      winner: -1,
    },
  ]
  expect(latestContact(frames, 22, 0)).toBeUndefined()
  expect(latestContact(frames, 24, 0)).toBe(event)
  expect(latestContact(frames, 24, 1)?.id).toBe('20.2')
  expect(latestContact(frames, 300, 0)).toBeUndefined()
  expect(latestContact(frames, 19, 0)).toBeUndefined()
})
