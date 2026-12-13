import { beforeAll, expect, it } from 'vitest'
import { parts, presets } from '../src/content'
import { idle, type Input } from '../src/shared'
import { initPhysics, Simulation } from '../src/sim'
import { connections } from '../src/workshop/graph'
import { length, sub, v } from '../src/sim/math'

beforeAll(initPhysics)
function fixture(type: string, payload = false) {
  const bp = structuredClone(presets[0])
  const tool = bp.parts.at(-1)!
  tool.type = type
  tool.p[2] = -0.75 - parts[type].size[2] / 2
  if (payload)
    bp.parts.push({ type: 'weight', id: 'load', p: [0, 0, -1 - parts[type].size[2]], rot: [0, 0, 0] })
  bp.connections = connections(bp.parts)
  return new Simulation({
    mode: 'lab',
    robots: [bp],
    id: 'mechanism',
    seed: 13,
    difficulty: 1,
    arena: 0,
    duration: 20,
  })
}

it('moves the payload on a powered joint and preserves passive motion on detachment', () => {
  for (const kind of ['piston', 'hinge', 'turret', 'spring']) {
    const s = fixture(kind, true)
    try {
      const b = s.robots[0],
        actuator = b.nodes.find((n) => n.type === kind)!,
        payload = b.nodes.at(-1)!
      expect(payload.driver).toBe(actuator)
      expect(payload.body).toBe(actuator.main)
      for (let i = 0; i < 62; i++) s.step([{ ...idle(), primary: true }])
      const angle = actuator.jointPosition(actuator.motion[0])
      expect(Math.abs(angle)).toBeGreaterThan(kind === 'spring' ? 0.001 : 0.4)
      const old = payload.centre
      for (const e of b.links)
        if ([e.a, e.b].includes(actuator.id) && ![e.a, e.b].includes(payload.id)) e.health = 0
      const detached = b.fracture()
      expect(detached).toContain(payload)
      expect(detached).toContain(actuator)
      expect(length(sub(payload.centre, old))).toBeLessThan(0.001)
      expect(payload.body).toBe(actuator.main)
      expect(b.mass + payload.body.mass()).toBeCloseTo(
        b.nodes.reduce((m, p) => m + p.def.mass, 0),
        3,
      )
    } finally {
      s.dispose()
    }
  }
})
it('executes complete return strokes and propulsion cycles with bounded inputs', () => {
  for (const type of [
    'hammer',
    'axe',
    'ram',
    'lifter',
    'flipper',
    'claw',
    'arm',
    'drum',
    'vertical',
    'horizontal',
    'saw',
  ]) {
    const s = fixture(type)
    try {
      const bot = s.robots[0],
        tool = bot.nodes.at(-1)!
      let hi = -Infinity,
        lo = Infinity
      const energy = bot.energy
      for (let i = 0; i < 180; i++) {
        s.step([{ ...idle(), primary: i > 40 && i < 120 }])
        const frame = tool.frame()
        if (type === 'arm' || type === 'claw') {
          expect(frame.jaws).toHaveLength(2)
          expect(frame.jaws![0].p[0]).not.toEqual(frame.jaws![1].p[0])
        }
        hi = Math.max(hi, frame.angle)
        lo = Math.min(lo, frame.angle)
      }
      expect(hi - lo).toBeGreaterThan(0.3)
      expect(bot.energy).toBeLessThan(energy - 50)
    } finally {
      s.dispose()
    }
  }
})
it('caps cumulative magnetic pull, reaction-wheel speed and shared battery output', () => {
  for (const type of ['magnet', 'gyro', 'booster']) {
    const sim = fixture(type)
    try {
      const b = sim.robots[0],
        node = b.nodes.at(-1)!
      let effect = 0
      for (let i = 0; i < 80; i++) {
        sim.step([{ ...idle(), primary: true, manual: true, boost: type === 'booster' }])
        expect(b.power).toBeLessThanOrEqual(parts.power.power + 0.01)
        effect = Math.max(effect, Math.abs(node.state.thrust), Math.abs(node.omega))
        expect(Math.abs(node.omega)).toBeLessThanOrEqual(node.def.speed)
        expect(node.state.thrust).toBeLessThanOrEqual(node.def.force)
      }
      expect(effect).toBeGreaterThan(1)
    } finally {
      sim.dispose()
    }
  }
})
it('retains damage between launches and shuts down a module in thermal overload', () => {
  const bp = structuredClone(presets[1])
  bp.connections[0].health = 0.24
  const sim = new Simulation({
    id: 'thermal',
    seed: 1,
    robots: [bp],
    arena: 1,
    mode: 'lab',
    duration: 120,
    difficulty: 0,
  })
  try {
    const bot = sim.robots[0],
      tool = bot.nodes.at(-1)!
    expect(bot.links[0].health).toBe(0.24)
    tool.state.temp = 130
    sim.step([{ ...idle(), primary: true }])
    expect(tool.state.active).toBe(false)
    expect(tool.state.hp).toBeLessThan(1)
    expect(bot.energy).toBeGreaterThan(0)
  } finally {
    sim.dispose()
  }
})
