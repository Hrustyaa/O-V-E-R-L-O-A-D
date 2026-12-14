import { beforeAll, afterEach, it, expect } from 'vitest'
import { initPhysics, Simulation } from '../src/sim'
import { presets } from '../src/content'
import { v, angle, Z } from '../src/sim/math'

beforeAll(initPhysics)
let sim: Simulation
afterEach(() => sim.dispose())
function setup(robot: number) {
  sim = new Simulation({
    id: 'pilot',
    mode: 'duel',
    robots: structuredClone([presets[robot], presets[3]]),
    arena: 1,
    seed: 42,
    duration: 180,
    difficulty: 1,
  })
  const [me, target] = sim.robots
  me.body.setTranslation(v(0, 0.5, 0), true)
  const action = (tick: number, z: number, x = 0) => {
    target.body.setTranslation(v(x, 0.5, -z), true)
    return sim.ai[0].play(tick, sim.robots)
  }
  return { me, action }
}
it('holds a hammer until the rival is lined up and within reach', () => {
  const { action } = setup(4)
  expect(action(1, 3.2).primary).toBe(false)
  expect(action(9, 0, 2).primary).toBe(false)
  expect(action(17, 2.1).primary).toBe(true)
})
it('conserves the battery at range and stops commanding a failed mechanism', () => {
  const { me, action } = setup(1)
  expect(action(1, 6).primary).toBe(true)
  me.energy = me.capacity * 0.06
  expect(action(9, 6).primary).toBe(false)
  expect(action(17, 3).primary).toBe(true)
  me.nodes.at(-1)!.state.function = 0
  expect(action(25, 3).primary).toBe(false)
})
it('disengages after a ram and reduces throttle when a running unit fails', () => {
  const { me, action } = setup(8)
  const full = action(1, 5).drive
  me.lastHits.set(1, 7)
  expect(action(9, 2).drive).toBeLessThan(0)
  me.nodes.find((n) => n.type === 'crawler')!.state.function = 0
  const resumed = action(97, 5)
  expect(resumed.drive).toBeGreaterThan(0)
  expect(resumed.drive).toBeLessThan(full)
  expect(resumed.boost).toBe(false)
})
it('cycles a working flipper when inverted using only normal inputs', () => {
  const { me, action } = setup(6)
  me.body.setRotation(angle(Z, Math.PI), true)
  expect(action(1, 7).primary).toBe(true)
  expect(action(49, 7).primary).toBe(false)
})
