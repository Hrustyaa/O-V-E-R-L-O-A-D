import { beforeAll, expect, it } from 'vitest'
import { presets } from '../src/content'
import { idle } from '../src/shared'
import { initPhysics, Simulation } from '../src/sim'
import { v } from '../src/sim/math'

beforeAll(initPhysics)

function duel(seed: number, mountHealth = 1) {
  const robots = structuredClone([presets[1], presets[3]])
  robots[0].connections.find((c) => c.id === 'P02/P15')!.health = mountHealth
  return new Simulation({ id: 'balance', robots, seed, arena: 1, mode: 'duel', difficulty: 1, duration: 180 })
}

it('keeps the raw opening impulses but allows both stock assemblies to fight on', () => {
  for (const [seed, tick, impulse] of [
    [17, 69, 1913.347],
    [42, 70, 2346.459],
    [93, 69, 1025],
    [2026, 69, 979],
    [2027, 69, 1184],
  ]) {
    const s = duel(seed)
    try {
      while (s.tick < tick && !s.done) s.step()
      const hits = s.damage.events.filter((e) => e.kind === 'impact')
      expect(hits.map((e) => e.robot).sort()).toEqual([0, 1])
      expect(hits.every((e) => Math.abs(e.impulse - impulse) < 0.51)).toBe(true)
      for (const e of hits) {
        const b = s.robots[e.robot]
        const part = b.nodes.find((n) => n.id === e.part)!
        expect(part.state.hp).toBeCloseTo(1 - e.damage)
        expect(part.state.hp).toBeGreaterThan(0.25)
        expect(part.state.hp).toBeLessThan(0.95)
        expect(part.state.dents.length).toBeGreaterThan(0)
        const link = b.links.find((l) => l.id === 'P02/P15')!
        expect(link.health).toBeGreaterThan(0)
        expect(link.health).toBeLessThan(1)
      }
      while (s.tick < 90 && !s.done) s.step()
      for (const bot of s.robots) {
        expect(bot.out).toBe('')
        expect(bot.activeDrive).toBe(true)
        expect(bot.nodes.every((n) => n.live)).toBe(true)
      }
    } finally {
      s.dispose()
    }
  }
})

it('allows the first blow to break a weak mount without erasing the surviving shell', () => {
  const s = duel(17, 0.25)
  try {
    for (let i = 0; i < 69; i++) s.step()
    const b = s.robots[0]
    const tool = b.nodes.find((n) => n.id === 'P15')!
    expect(tool.live).toBe(false)
    expect(tool.state.hp).toBeGreaterThan(0)
    expect(s.damage.events.filter((e) => e.robot === 0).map((e) => e.kind)).toEqual(['impact', 'detach'])
    expect(b.mass + tool.def.mass).toBe(107)
    for (let i = 0; i < 8; i++) s.step()
    expect(b.activeDrive).toBe(true)
  } finally {
    s.dispose()
  }
})

it('registers a second run-up without charging a sustained contact twice', () => {
  const s = duel(1)
  try {
    const strikes: number[] = []
    for (let i = 0; i < 500; i++) {
      const input = { ...idle(), drive: i >= 270 && i < 332 ? -0.1 : 0.1 }
      s.step([input, input])
      for (const e of s.damage.events) {
        if (e.kind === 'impact' && e.attacker === 1 && e.robot === 0 && e.part === 'P15') strikes.push(e.tick)
      }
    }
    expect(strikes).toHaveLength(2)
    expect(strikes[0]).toBeLessThan(270)
    expect(strikes[1]).toBeGreaterThan(332)
  } finally {
    s.dispose()
  }
})

it('breaks a persistent close orbit and resumes pursuit when aligned', () => {
  const s = duel(17)
  try {
    const [me, other] = s.robots
    me.body.setTranslation(v(0, 0.5, 0), true)
    me.body.setLinvel(v(0, 0, -2), true)
    other.body.setTranslation(v(2, 0.5, 0), true)
    const actions = Array.from({ length: 21 }, (_, i) => s.ai[0].play(1 + 8 * i, s.robots).drive)
    expect(actions[0]).toBeGreaterThanOrEqual(0)
    expect(actions.at(-1)).toBeLessThan(0)
    other.body.setTranslation(v(0, 0.5, -5), true)
    expect(s.ai[0].play(241, s.robots).drive).toBeGreaterThan(0)
  } finally {
    s.dispose()
  }
})
