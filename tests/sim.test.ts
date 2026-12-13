import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { presets, parts } from '../src/content'
import { idle, type Input, type MatchConfig, type RobotBlueprint } from '../src/shared'
import { Simulation, initPhysics } from '../src/sim'
import { add, cross, sub, length, rot, v, Y } from '../src/sim/math'
import { analyze, connections } from '../src/workshop/graph'

beforeAll(initPhysics)
const live: Simulation[] = []
afterEach(() => {
  for (const s of live.splice(0)) s.dispose()
})
function play(ids = [0], opts: Partial<MatchConfig> = {}) {
  const sim = new Simulation({
    id: 'test',
    seed: 914,
    difficulty: 1,
    duration: 60,
    mode: 'lab',
    arena: 0,
    robots: ids.map((i) => presets[i]),
    ...opts,
  })
  live.push(sim)
  return sim
}
function tick(s: Simulation, n: number, control: Partial<Input> = {}) {
  for (let i = 0; i < n; i++) s.step([{ ...idle(), ...control }])
  return s.frame().robots[0]
}
function sever(s: Simulation, type: string) {
  const b = s.robots[0],
    part = b.nodes.find((p) => p.type === type && p.live)!
  for (const c of b.links) if ([c.a, c.b].includes(part.id)) c.health = 0
  b.fracture()
  return part
}

describe('Rapier assembly, graph and conservative split', () => {
  it('uses one mass and correctly offsets the COM and inertia', () => {
    const bp: RobotBlueprint = {
      version: 1,
      id: 'test',
      name: 'test',
      color: '#ffffff',
      parts: [
        { id: 'a', type: 'core', p: [0, 0, 0], rot: [0, 0, 0] },
        { id: 'b', type: 'weight', p: [0.5, 0, 0], rot: [0, 0, 0] },
      ],
      connections: [],
    }
    const b = play([], { robots: [bp] }).robots[0]
    expect(b.body.mass()).toBeCloseTo(30)
    expect(b.body.localCom().x).toBeCloseTo(0.35)
    const inertia = Object.values(b.body.principalInertia()).sort((a, b) => a - b)
    // Box approximation plus parallel axis offsets, with tolerance for edge bevels.
    expect(inertia[0]).toBeCloseTo((30 * 0.5 ** 2) / 6, 0)
    expect(inertia[2]).toBeCloseTo((30 * 0.5 ** 2) / 6 + 9 * 0.35 ** 2 + 21 * 0.15 ** 2, 0)
    for (let i = 0; i < 12; i++) {
      const s = play([i]),
        r = s.frame().robots[0]
      let sum = 0
      s.world.forEachRigidBody((b) => {
        if (b.isDynamic() && !s.arena.cargo.some((f) => f.body === b)) sum += b.mass()
      })
      expect(sum).toBeCloseTo(analyze(presets[i]).mass, 3)
      expect(r.mass).toBeCloseTo(sum, 3)
    }
  })
  it('retains an island with an alternative link, then transfers angular and translational velocities', () => {
    const s = play([0]),
      bot = s.robots[0],
      b = bot.body
    const item = bot.nodes.find((n) => n.type === 'plate')!
    const links = bot.links.filter((c) => c.a === item.id || c.b === item.id)
    expect(links.length).toBeGreaterThan(1)
    links[0].health = 0
    expect(bot.fracture()).toHaveLength(0)
    const c = b.worldCom(),
      oldMass = b.mass(),
      u = v(4, 0.8, -3),
      spin = v(1, 3, -2)
    b.setLinvel(u, true)
    b.setAngvel(spin, true)
    for (const edge of links) edge.health = 0
    expect(bot.fracture()).toContain(item)
    expect(item.live).toBe(false)
    expect(item.body.mass() + b.mass()).toBeCloseTo(oldMass, 3)
    for (const actor of [item.body, b]) {
      const expected = add(u, cross(spin, sub(actor.worldCom(), c)))
      expect(length(sub(actor.linvel(), expected))).toBeLessThan(0.0001)
      expect(length(sub(actor.angvel(), spin))).toBeLessThan(0.0001)
    }
  })
  it('does not count resting contact as damage or a healthy idle machine as stuck', () => {
    for (const index of [0, 1, 10]) {
      const s = play([index], { arena: 1 })
      const f = tick(s, 650)
      expect(f.out).toBe('')
      expect(f.parts.every((p) => p.hp === 1 && !p.detached)).toBe(true)
    }
  })
  it('preserves a snapshot across impact, detects actual dents and disconnection', () => {
    const s = play([1, 0], { arena: 1, mode: 'duel' })
    const before = s.frame()
    const ids = new Set()
    for (let i = 0; i < 450 && !s.done; i++) {
      s.step([{ ...idle(), drive: 1, primary: true }])
      for (const e of s.damage.events) {
        expect(ids.has(e.id)).toBe(false)
        ids.add(e.id)
        expect(e.impulse).toBeGreaterThanOrEqual(0)
      }
    }
    const after = s.frame()
    expect(before.robots.flatMap((r) => r.parts).every((n) => !n.detached && !n.dents.length)).toBe(true)
    expect(after.robots.flatMap((r) => r.parts).some((n) => n.detached)).toBe(true)
    expect(after.robots.flatMap((r) => r.parts).some((n) => n.dents.some((d) => d.depth > 0))).toBe(true)
  })
})
describe('Drive and energy', () => {
  it('uses contact grip, inertial braking and direction-specific steering', () => {
    const a = play([0], { arena: 1 }),
      b = play([0], { arena: 6 })
    const hot = tick(a, 45, { drive: 1 }),
      ice = tick(b, 45, { drive: 1 })
    expect(hot.v[2]).toBeLessThan(ice.v[2] - 3)
    expect(tick(a, 1, { brake: true }).v[2]).toBeLessThan(-2)
    expect(tick(play([1]), 60, { drive: 1, turn: 1 }).p[0]).toBeGreaterThan(1)
    expect(tick(play([1]), 60, { drive: 1, turn: -1 }).p[0]).toBeLessThan(-1)
  })
  it('loses traction on wheel or motor separation and stops drawing power after losing battery', () => {
    const intact = play([1]),
      missingWheel = play([1]),
      missingDrive = play([1]),
      empty = play([1])
    const wheel = sever(missingWheel, 'wheel')
    sever(missingDrive, 'motor')
    sever(empty, 'power')
    const reference = tick(intact, 44, { drive: 1 })
    const asym = tick(missingWheel, 44, { drive: 1 })
    const weak = tick(missingDrive, 44, { drive: 1 })
    const off = tick(empty, 44, { drive: 1, primary: true })
    expect(asym.mass).toBe(reference.mass - wheel.def.mass)
    expect(wheel.state.load).toBe(0)
    expect(length(sub(missingWheel.robots[0].body.linvel(), intact.robots[0].body.linvel()))).toBeGreaterThan(
      0.2,
    )
    expect(Math.abs(weak.v[2])).toBeLessThan(Math.abs(reference.v[2]) * 0.8)
    expect(off.energy).toBe(0)
    expect(off.power).toBe(0)
  })
  it('heats more under load when the cooler is absent', () => {
    const hot = play([1]),
      cool = play([1])
    sever(hot, 'cooler')
    expect(tick(hot, 190, { primary: true }).temp).toBeGreaterThan(
      tick(cool, 190, { primary: true }).temp + 2,
    )
  })
  it('spends stored energy to spin back up after a real hit on a narrow target', () => {
    const sim = play([1])
    let before = 0,
      drop = 0,
      peak = 0,
      events = 0,
      spent = 0
    for (let i = 0; i < 180; i++) {
      const r = tick(sim, 1, { drive: i < 85 ? 0.65 : 0, primary: true })
      const rpm = r.parts.at(-1)!.rpm
      if (sim.damage.events.some((e) => e.kind === 'impact')) events++
      if (before - rpm > drop) {
        drop = before - rpm
        spent = r.energy
      }
      if (i > 100) peak = Math.max(peak, rpm)
      before = rpm
    }
    expect(drop).toBeGreaterThan(80)
    expect(events).toBe(1)
    expect(peak).toBeGreaterThan(380)
    expect(sim.robots[0].energy).toBeLessThan(spent - 500)
  })
  it('holds only after contact and automatically releases a gripped body', () => {
    const sim = play([9])
    const claw = sim.robots[0].nodes.at(-1)!
    tick(sim, 80, { drive: 0.18 })
    expect(claw.grip).toBeUndefined()
    let held = 0
    for (let i = 80; i < 360; i++) {
      tick(sim, 1, { drive: i < 150 ? 0.18 : 0, primary: i >= 122 })
      if (claw.grip) held++
    }
    expect(held).toBeGreaterThan(60)
    expect(held).toBeLessThanOrEqual(181)
    expect(claw.grip).toBeUndefined()
  })
  it('lifts, hovers and lands, while inadequate and offset thrust change motion', () => {
    const sim = play([10]),
      offset = play([10])
    const heavy = structuredClone(presets[10])
    heavy.parts = heavy.parts.filter((p) => p.type !== 'vector')
    heavy.parts.push({ type: 'fan', id: 'fan', p: [0, 0.75, 0], rot: [0, 0, 0] })
    heavy.connections = connections(heavy.parts)
    const low = play([], { robots: [heavy] })
    const air = tick(sim, 48, { lift: 1 })
    expect(air.p[1]).toBeGreaterThan(1.3)
    expect(tick(low, 48, { lift: 1 }).p[1]).toBeLessThan(0.6)
    const hover = tick(sim, 205)
    expect(hover.p[1]).toBeGreaterThan(1.8)
    expect(Math.abs(hover.v[1])).toBeLessThan(0.15)
    expect(tick(sim, 155, { lift: -1 }).p[1]).toBeLessThan(0.65)
    sever(offset, 'vector')
    const lost = tick(offset, 30, { lift: 1, manual: true })
    expect(Math.hypot(...lost.w)).toBeGreaterThan(0.2)
  })
})

describe('Round rules and physical environments', () => {
  it('runs the same commands through all 24 arenas until the timeout', () => {
    for (let i = 1; i <= 24; i++) {
      const s = play([1, 8, 4, 10], { arena: i, mode: 'ffa', duration: 3 })
      for (let j = 0; j < 180; j++) s.step([])
      const f = s.frame()
      expect(f.done).toBe(true)
      expect(f.tick).toBeLessThanOrEqual(180)
      expect(f.robots.flatMap((r) => r.p).every(Number.isFinite)).toBe(true)
      expect(f.robots.some((r) => r.score > 0 || r.out)).toBe(true)
      expect(f.hazards.some((h) => h.kind === 'wall')).toBe(true)
    }
  }, 15000)
  it('warns before the press moves, then physically compresses the machine', () => {
    const s = play([0], { arena: 2 })
    const bot = s.robots[0]
    bot.body.setTranslation(v(0, 0.39, 3), true)
    let warned = false,
      pressed = false,
      damage = 0
    for (let i = 0; i < 210; i++) {
      s.step([idle()])
      const f = s.arena.objects.find((h) => h.kind === 'press' && h.start.z === 3 && h.start.x === 0)!
      if (f.warn) warned = true
      if (f.active && warned) pressed = true
      damage += s.damage.events.reduce((sum, e) => sum + e.damage, 0)
    }
    expect(warned && pressed).toBe(true)
    expect(damage).toBeGreaterThan(0.01)
  })
  it('ends on surrender without granting a second result', () => {
    const sim = play([0, 1], { mode: 'duel', arena: 1 })
    sim.surrender(0)
    expect(sim.done).toBe(true)
    expect(sim.winner).toBe(1)
    sim.surrender(1)
    sim.step([])
    expect(sim.winner).toBe(1)
  })
})
