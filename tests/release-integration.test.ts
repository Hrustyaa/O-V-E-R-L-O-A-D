import { beforeAll, expect, it } from 'vitest'
import { initPhysics, Simulation } from '../src/sim'
import { presets } from '../src/content'
import { Recorder, playable, sample, timeline } from '../src/replay'
import { Prediction } from '../src/prediction'
import { latestContact } from '../src/vision'
import { analyzeStrike } from '../src/ui/review'
import { accentSeconds, impactRate } from '../src/impactPresentation'
import type { ImpactEvent } from '../src/shared'

beforeAll(initPhysics)
function recorded() {
  const sim = new Simulation({
    id: 'qa',
    mode: 'duel',
    arena: 1,
    robots: [presets[1], presets[3]],
    seed: 17,
    duration: 60,
    difficulty: 1,
  })
  try {
    const rec = new Recorder(sim.config, 0)
    for (let i = 0; i < 18; i++) sim.step()
    rec.take(sim.frame())
    return structuredClone(rec.record)
  } finally {
    sim.dispose()
  }
}
it('accepts intact v1 replay and missing legacy links, rejects corrupt poses and incompatible rosters', () => {
  const clip = recorded()
  expect(playable(clip)).toBe(true)
  const bot = clip.frames[0].robots[0]
  Reflect.deleteProperty(bot, 'connections')
  expect(playable(clip)).toBe(true)
  expect(playable({ ...clip, player: 3 })).toBe(false)
  expect(playable({ ...clip, frames: [] })).toBe(false)
  bot.parts[0].q[2] = NaN
  expect(playable(clip)).toBe(false)
  bot.parts[0].q[2] = 0
  bot.parts.pop()
  expect(playable(clip)).toBe(false)
})
it('retains landing audio in replay without assigning debris or a rival impulse to the player', () => {
  const clip = recorded(),
    frame = clip.frames[0]
  const land: ImpactEvent = {
    id: '18.0',
    tick: 18,
    kind: 'landing',
    robot: 0,
    attacker: -1,
    part: 'P15',
    p: [1, 0, 0],
    n: [0, 1, 0],
    impulse: 800,
    damage: 0,
  }
  const baseline = new Prediction().project(frame, 0, 40)
  frame.events = [land, { ...land, id: '18.1', kind: 'contact', robot: 1, impulse: 90 }]
  expect(timeline(clip)[0].events).toHaveLength(2)
  expect(sample(frame, 0)[5]).toBe(0)
  expect(sample(frame, 1)[5]).toBe(90)
  expect(latestContact(clip.frames, 18, 0, 'P15')).toBeUndefined()
  expect(analyzeStrike(clip, 0)).toBeUndefined()
  expect(new Prediction().project(frame, 0, 40).robots[0].p).toEqual(baseline.robots[0].p)
})
it('returns smoothly from an impact without stopping simulation', () => {
  const rates = Array.from({ length: 11 }, (_, i) => impactRate(accentSeconds * (1 - i / 10)))
  expect(rates[0]).toBeCloseTo(0.55)
  expect(rates.at(-1)).toBe(1)
  expect(rates.every((value, i) => !i || value > rates[i - 1])).toBe(true)
  expect(impactRate(-1)).toBe(1)
})
