import { beforeAll, expect, it } from 'vitest'
import { presets } from '../src/content'
import { idle, type Input, type ReplayFrame, type RobotRuntime } from '../src/shared'
import { Simulation, initPhysics } from '../src/sim'
import { setup, challenges, Experiment } from '../src/sim/challenges'
import { validate } from '../src/workshop/graph'
import { rot, F } from '../src/sim/math'

beforeAll(initPhysics)
type Drive = (tick: number, robot: RobotRuntime, world: Simulation) => Partial<Input>
const straight = () => ({ drive: 1 })

function trial(
  id: number,
  drive: Drive = straight,
  bp = setup(id),
  previous?: Experiment,
  trace?: ReplayFrame[],
) {
  const sim = new Simulation({
    id: 'trial',
    robots: [bp],
    challenge: id,
    mode: 'challenge',
    arena: 0,
    difficulty: 1,
    duration: 40,
    seed: 50,
  })
  const experiment = new Experiment(sim.config, previous, trace)
  try {
    expect(validate(bp)).toEqual([])
    for (let i = 0; i < 1800 && !sim.done; i++) {
      const input = { ...idle(), ...drive(i, sim.frame().robots[0], sim) }
      sim.step([input])
      experiment.update(sim.frame(), input)
      if (experiment.passed || (!previous && experiment.referenceReady)) break
    }
    return experiment
  } finally {
    sim.dispose()
  }
}
function pass(e: Experiment) {
  expect(e.passed, challenges[e.id - 1].en + ' · ' + e.progress).toBe(true)
}

it('preserves reference runs across controlled mass, lever and inertia comparisons', () => {
  const light = trial(1)
  expect(light.referenceReady && !light.passed).toBe(true)
  pass(trial(1, straight, presets[8], light))
  const lift = (i: number) => ({ drive: i < 110 ? 0.32 : 0, primary: i >= 88 })
  const first = trial(5, lift)
  pass(trial(5, lift, presets[6], first))
  const turn = () => ({ turn: 1 })
  const inside = trial(6, turn)
  const spread = setup(6)
  for (const weight of spread.parts.filter((p) => p.type === 'weight')) weight.p[0] *= 2
  pass(trial(6, turn, spread, inside))
})
it('measures p, energy, ramp, wheel slip and actual tipping', () => {
  pass(trial(2))
  pass(trial(3))
  pass(trial(4, straight, presets[0]))
  pass(trial(7, (_, r) => ({ drive: r.p[2] > -5 ? 1 : 0, brake: r.p[2] <= -5 })))
  pass(trial(8, (i) => ({ drive: i < 90 ? 0.65 : 0, primary: i > 72 })))
})
it('measures heat, hover, drift and connection redundancy on physical runs', () => {
  pass(trial(9, (i) => ({ primary: true, drive: i < 80 ? 0.45 : 0 })))
  pass(trial(10, (i) => ({ lift: i < 42 ? 1 : 0 }), presets[10]))
  pass(trial(11))
  pass(trial(12))
})
it('switches gravity, breaks the target joint, tows cargo and triggers the domino chain', () => {
  pass(trial(13, (i) => ({ drive: 1, gravitySwitch: i === 10 })))
  pass(trial(14))
  pass(trial(15, (i) => ({ drive: 1, secondary: true, lift: i < 9 ? 1 : 0 })))
  pass(trial(16, (i) => ({ drive: i < 65 ? 0.48 : 0, brake: i >= 65 })))
})
it('steers between solid obstacles with legal controls', () => {
  const path = [
    [2.4, 6.5],
    [2.4, 3.2],
    [-2.4, 1.7],
    [-2.4, -1.8],
    [2.4, -3.4],
    [2.4, -9],
  ]
  pass(
    trial(17, (_, r, s) => {
      const d = rot(s.robots[0].body.rotation(), F),
        a = Math.atan2(d.x, -d.z)
      const dx = path[0][0] - r.p[0],
        dz = path[0][1] - r.p[2]
      const theta = Math.atan2(dx, -dz) - a,
        err = Math.atan2(Math.sin(theta), Math.cos(theta))
      if (Math.hypot(dx, dz) < 0.9 && path.length > 1) path.shift()
      return {
        drive: Math.abs(err) < 0.35 ? 0.2 : 0,
        turn: Math.max(-1, Math.min(1, err * 2 + r.w[1] * 0.25)),
        brake: Math.abs(err) > 0.45 && Math.hypot(...r.v) > 0.6,
      }
    }),
  )
})
it('uses real damage history for the post-rebuild retest', () => {
  const duel = new Simulation({
    id: 'trace',
    robots: [presets[1], presets[0]],
    mode: 'duel',
    arena: 1,
    difficulty: 1,
    duration: 20,
    seed: 902,
  })
  const trace = [duel.frame()]
  try {
    for (let i = 0; i < 450 && !duel.done; i++) {
      duel.step([{ ...idle(), drive: 1, primary: true }])
      trace.push(duel.frame())
      if (duel.damage.events.some((e) => e.kind === 'detach' && e.robot === 0)) break
    }
  } finally {
    duel.dispose()
  }
  expect(trace.some((f) => f.events.some((e) => e.kind === 'detach' && e.robot === 0))).toBe(true)
  pass(trial(18, straight, presets[8], undefined, trace))
})
