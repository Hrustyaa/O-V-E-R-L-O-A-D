import { beforeAll, describe, expect, it } from 'vitest'
import { Simulation, initPhysics } from '../src/sim'
import { idle } from '../src/shared'
import { Recorder, seek } from '../src/replay'
import { presets } from '../src/content'
import { Prediction } from '../src/prediction'
import { freshProfile } from '../src/workshop/economy'
import { parseProfile } from '../src/workshop/profile'
import { createMatch, advance, settle } from '../src/competition'
const rules = { arena: 1, duration: 30, difficulty: 1, count: 2, opponent: 1 }
beforeAll(initPhysics)

describe('competition and recording', () => {
  it('persists every bracket, resolves side matches and pays once per round', async () => {
    let profile = freshProfile()
    profile.tournament = { rounds: [[-1, 0, 2, 3, 4, 5, 7, 9]], finished: false, won: false }
    for (let i = 0; i < 3; i++) {
      const config = createMatch('tournament', rules, profile.current, profile)
      expect(config.robots[1]).toEqual(presets[profile.tournament!.rounds[i][1]])
      const world = new Simulation(config)
      try {
        world.step([idle(), idle()])
        world.surrender(1)
        const frame = world.frame()
        expect(frame.winner).toBe(0)
        const next = await advance(profile, config, frame)
        expect(next).toHaveLength(4 / 2 ** i)
        const first = settle(profile, config, frame, 1, next)
        expect(first).toBeGreaterThanOrEqual(i === 2 ? 1380 : 380)
        expect(settle(profile, config, frame, 1, next)).toBe(0)
        profile = parseProfile(JSON.parse(JSON.stringify(profile)))
        expect(profile.matches).toBe(i + 1)
        expect(profile.tournament!.rounds).toHaveLength(i + 2)
      } finally {
        world.dispose()
      }
    }
    expect(profile.tournament).toMatchObject({ finished: true, won: true })
  }, 30000)
  it('increases opponents and rewards through five waves with the same assembly', () => {
    const p = freshProfile()
    for (let wave = 1; wave <= 5; wave++) {
      const c = createMatch('survival', rules, p.current, p, wave)
      expect(c.robots).toHaveLength([2, 2, 3, 3, 4][wave - 1])
      const world = new Simulation(c)
      try {
        world.step(c.robots.map(() => idle()))
        for (let i = 1; i < c.robots.length; i++) world.surrender(i)
        const f = world.frame()
        expect(f.done).toBe(true)
        expect(settle(p, c, f, wave)).toBeGreaterThanOrEqual(380 + 80 * wave)
      } finally {
        world.dispose()
      }
    }
    expect(p.matches).toBe(5)
  })
  it('rewinds a real collision, restores dents, wheel separation and winner, isolates prediction and profile', () => {
    const p = freshProfile(),
      initial = structuredClone(p)
    const c = createMatch('duel', rules, p.current, p)
    c.seed = 414
    const sim = new Simulation(c),
      rec = new Recorder(c, 0)
    const cmd = { ...idle(), drive: 1, primary: true }
    try {
      rec.take(sim.frame())
      for (let n = 0; n < 180 && !sim.done; n++) {
        sim.step([cmd, cmd])
        rec.take(sim.frame())
      }
      if (!sim.done) {
        sim.surrender(1)
        rec.take(sim.frame())
      }
      const end = sim.frame()
      expect(end.robots[0].parts.some((m) => m.detached)).toBe(true)
      expect(end.robots.some((b) => b.parts.some((m) => m.dents.length > 0))).toBe(true)
      const clip = structuredClone(rec.record)
      const before = seek(clip, 0).frame
      expect(before.robots[0].parts.some((m) => m.detached || m.dents.length)).toBe(false)
      const firstLoss = clip.frames.find((f) => f.events.some((e) => e.kind === 'detach'))!
      const prior = seek(clip, firstLoss.tick - 0.1)
      expect(prior.frame.robots.some((r) => r.parts.some((m) => m.detached))).toBe(false)
      expect(prior.pose.robots.some((r) => r.parts.some((m) => m.detached))).toBe(false)
      expect(seek(clip, firstLoss.tick).frame.robots.some((r) => r.parts.some((m) => m.detached))).toBe(true)
      const last = seek(clip, end.tick).frame
      expect(last.robots).toEqual(end.robots)
      expect(last.winner).toBe(end.winner)
      const display = new Prediction()
      display.send(1, cmd)
      display.send(2, cmd)
      display.acknowledge(1)
      expect([...display.pending.keys()]).toEqual([2])
      const position = seek(clip, 48).frame
      const projected = display.project(position, 0, 25)
      expect(projected.robots[0].p).not.toEqual(position.robots[0].p)
      expect(projected.robots[1]).toEqual(position.robots[1])
      expect(display.project(last, 0, 45)).toBe(last)
      expect(clip).toEqual(rec.record)
      expect(p).toEqual(initial)
    } finally {
      sim.dispose()
    }
  })
})
