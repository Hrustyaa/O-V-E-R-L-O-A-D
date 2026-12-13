import { afterEach, beforeAll, expect, it } from 'vitest'
import { presets } from '../src/content'
import { idle, type ImpactEvent } from '../src/shared'
import { initPhysics, Simulation } from '../src/sim'
import { angle, v, Z } from '../src/sim/math'

beforeAll(initPhysics)
const worlds: Simulation[] = []
afterEach(() => {
  for (const s of worlds.splice(0)) s.dispose()
})

function match(seed: number, ids = [1, 3]) {
  const s = new Simulation({
    id: 'release',
    seed,
    robots: ids.map((i) => structuredClone(presets[i])),
    duration: 180,
    arena: 1,
    mode: ids.length === 4 ? 'ffa' : 'duel',
    difficulty: 1,
  })
  worlds.push(s)
  return s
}
const charge = { ...idle(), drive: 1, primary: true }

it('keeps tactical control through the opening seconds at the original approach speed', () => {
  const losses: number[] = []
  for (const seed of [17, 42, 93, 2026, 2027]) {
    const s = match(seed)
    let first = 0
    while (s.tick < 720 && !s.done) {
      s.step()
      if (!first && s.damage.events.some((e) => e.kind === 'impact' && e.attacker >= 0)) first = s.tick
      if (s.damage.events.some((e) => e.kind === 'detach')) break
    }
    expect(first).toBeGreaterThan(0)
    expect(first).toBeLessThanOrEqual(70)
    losses.push(s.tick - first)
  }
  // A missing event within 12 seconds is right-censored here, never counted as a loss.
  expect(losses.sort((a, b) => a - b)[2]).toBeGreaterThan(360)
}, 10000)

it('leaves dents, drive, energy and a working rotor after a default W + Space opener', () => {
  const s = match(71443)
  let first = 0
  for (let i = 0; i < 300; i++) {
    s.step([charge])
    if (!first && s.damage.events.some((e) => e.kind === 'impact')) first = s.tick
  }
  expect(first).toBe(71)
  const me = s.robots[0]
  const rotor = me.map.get('P15')!
  expect(rotor.live).toBe(true)
  expect(rotor.state.dents.length).toBeGreaterThan(0)
  expect(rotor.efficiency).toBeGreaterThan(0)
  expect(me.energy).toBeGreaterThan(0)
  expect(me.energy).toBeLessThan(me.capacity)
  expect(me.nodes.filter((n) => n.type === 'wheel' && n.live)).toHaveLength(4)
})

it('keeps a direct high-speed tyre failure distinct from subsequent debris contact', () => {
  const s = match(414, [1, 1])
  const events: ImpactEvent[] = []
  for (let i = 0; i < 105; i++) {
    s.step([charge, charge])
    events.push(...s.damage.events)
  }
  const lost = events.find((e) => e.kind === 'detach' && e.robot === 1 && e.part === 'P06')!
  const landed = events.filter((e) => e.kind === 'landing' && e.robot === 1 && e.part === 'P06')
  expect(lost.impulse).toBeGreaterThan(300)
  expect(landed).toHaveLength(1)
  const [event] = landed
  expect(event.tick).toBeGreaterThan(lost.tick)
  expect(event.impulse).toBeGreaterThan(1.5)
  expect(event.damage).toBe(0)
  expect(event.attacker).toBe(-1)
  expect(Math.abs(event.p[1])).toBeLessThan(0.03)
  expect(event.n[1]).toBeGreaterThan(0.95)
  expect(s.robots[1].nodes.filter((n) => n.type === 'wheel' && n.live)).toHaveLength(3)
})

it('does not report usable traction when powered motors are on the wrong side', () => {
  const s = match(17, [1])
  const b = s.robots[0]
  for (let k = 0; k < 25; k++) s.step([idle()])
  const rightWheels = b.nodes.filter((n) => n.type === 'wheel' && n.local.x > 0)
  const leftMotor = b.nodes.find((n) => n.type === 'motor' && n.local.x < 0)!
  for (const part of [...rightWheels, leftMotor])
    for (const edge of b.links) if (edge.a === part.id || edge.b === part.id) edge.health = 0
  b.fracture()
  s.step([{ ...idle(), drive: 1 }])
  expect(b.nodes.some((n) => n.type === 'wheel' && n.state.load > 0)).toBe(true)
  expect(b.nodes.some((n) => n.type === 'motor' && n.live && n.available > 0)).toBe(true)
  expect(b.activeDrive).toBe(false)
})

it('keeps free-spinning current below ground drive without free energy or a power boost', () => {
  const s = match(17, [1])
  const b = s.robots[0],
    input = { ...idle(), drive: 1 }
  for (let i = 0; i < 30; i++) s.step([input])
  const ground = b.power,
    charge = b.energy
  b.body.setTranslation(v(0, 3, 2), true)
  for (const n of b.nodes) for (const m of n.motion) m.body.setTranslation(v(0, 3, 2), true)
  s.step([input])
  s.step([input])
  expect(b.activeDrive).toBe(false)
  expect(b.energy).toBeLessThan(charge)
  expect(b.power).toBeGreaterThan(0)
  expect(b.power).toBeLessThan(ground * 0.5)
})

it('tries powered recovery on a tipped hybrid, then requests a landing', () => {
  const s = match(104, [11, 7])
  const b = s.robots[0]
  b.body.setRotation(angle(Z, Math.PI / 2), true)
  expect(s.ai[0].play(1, s.robots).lift).toBeGreaterThan(0)
  b.hover = true
  b.body.setRotation(angle(Z, 0), true)
  expect(s.ai[0].play(9, s.robots).lift).toBeLessThan(0)
})
