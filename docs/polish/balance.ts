// Offline A1 observations. Run the identical script with the source tree under test.
// No tests, runtime callbacks, blueprints or player profiles are modified.
import assert from 'node:assert/strict'
import { presets } from '../../src/content'
import { idle, type Input } from '../../src/shared'
import { initPhysics, Simulation } from '../../src/sim'
import type { Component } from '../../src/sim/assembly'
import { length, v, type V } from '../../src/sim/math'

await initPhysics()
const round = (n: number) => Math.round(n * 1000) / 1000
const run = (
  name: string,
  ids: number[],
  seed: number,
  arena: number,
  ticks = 10800,
  control?: (i: number) => Partial<Input>[],
  prepare?: (s: Simulation) => void,
) => {
  const s = new Simulation({
    id: name,
    mode: control ? 'sandbox' : 'duel',
    arena,
    seed,
    duration: 180,
    difficulty: 1,
    robots: ids.map((i) => structuredClone(presets[i])),
  })
  const stats = {
    firstLoss: 0,
    firstSignificant: 0,
    firstDetach: 0,
    gripTicks: 0,
    maxRpm: 0,
    longestGapBetweenRivalHits: 0,
    impactTicks: [] as number[],
    duplicateIds: 0,
    repeatedHits: 0,
    zeroEnergy: s.robots.map(() => 0),
    longestImmobile: s.robots.map(() => 0),
    maxSpeed: 0,
    at60: {},
    at90: {},
  }
  const counts: Record<string, number> = {}
  const peaks: number[] = []
  const firstRecords: object[] = []
  const marked = new Set<string>()
  const seen = new Set<string>()
  // This instance-only observation wraps Damage.hit and delegates the arguments unchanged.
  // Its private values (relative speeds, freshness, pair and pre-impact health) never enter ReplayFrame.
  type Hit = (
    node: Component,
    other: Component | undefined,
    p: V,
    n: V,
    impulse: number,
    speed: number,
    shear: number,
    fixture: string,
    fresh: boolean,
  ) => void
  type Pair = { a: { handle: number }; b: { handle: number } }
  const monitor = s.damage as unknown as { hit: Hit; pair: (entry: Pair) => void }
  const identify = new Map<number, number>()
  const collider = (handle: number) => {
    if (!identify.has(handle)) identify.set(handle, identify.size)
    return identify.get(handle)!
  }
  let colliders = ''
  const contact = monitor.pair.bind(s.damage)
  monitor.pair = (entry) => {
    colliders = [collider(entry.a.handle), collider(entry.b.handle)].sort((a, b) => a - b).join('/')
    contact(entry)
    colliders = ''
  }
  let lastRivalHit = 0
  const hit = monitor.hit.bind(s.damage)
  monitor.hit = (...args) => {
    const [a, b, , , j, speed, shear, fixture, fresh] = args
    const hp = a.state.hp
    const links = a.owner.links.filter((l) => l.a === a.id || l.b === a.id)
    const before = links.map((l) => l.health)
    const offset = s.damage.events.length
    hit(...args)
    if (hp === a.state.hp) return
    if (!stats.firstLoss) stats.firstLoss = s.tick
    if (!stats.firstSignificant && hp - a.state.hp >= 0.05) stats.firstSignificant = s.tick
    const e = s.damage.events[offset]
    const pair = a.key + '<-' + (b?.key ?? fixture)
    if (e?.kind === 'impact') {
      const key = s.tick + ' ' + a.key + ' ' + colliders
      if (seen.has(key)) stats.repeatedHits++
      seen.add(key)
    }
    const marker = e?.kind ?? 'unpublished'
    if (marked.has(marker) && firstRecords.length >= 2) return
    marked.add(marker)
    firstRecords.push({
      tick: s.tick,
      pair,
      colliders,
      id: e?.id,
      kind: marker,
      j: round(j),
      normalMS: round(speed),
      tangentMS: round(shear),
      fresh,
      hp: [round(hp), round(a.state.hp)],
      fatigue: round(a.fatigue),
      links: links.map((l, i) => [l.id, round(l.strength), round(before[i]), round(l.health)]),
    })
  }
  const state = () =>
    s.robots.map((b) => ({
      drive: b.activeDrive,
      capacityKJ: round(b.capacity / 1000),
      kJ: round(b.energy / 1000),
      kg: b.mass,
      out: b.out,
      detached: b.nodes.filter((n) => !n.live).length,
      partsHPLost: round(b.nodes.reduce((sum, n) => sum + (1 - n.state.hp) * n.def.hp, 0)),
      linkHealthLost: round(b.links.reduce((sum, l) => sum + 1 - l.health, 0)),
      linksBroken: b.links.filter((l) => !l.health).length,
      position: [round(b.body.translation().x), round(b.body.translation().z)],
      speed: round(length(b.body.linvel())),
    }))
  try {
    prepare?.(s)
    const initial = state()
    while (!s.done && s.tick < ticks) {
      s.step(control?.(s.tick).map((c) => ({ ...idle(), ...c })) ?? [])
      const f = s.frame()
      const j = Math.max(
        0,
        ...f.events.filter((e) => e.kind === 'impact' || e.kind === 'contact').map((e) => e.impulse),
      )
      if (j) peaks.push(j)
      if (f.events.some((e) => e.kind === 'impact' && e.attacker >= 0)) {
        if (control) stats.impactTicks.push(f.tick)
        if (lastRivalHit)
          stats.longestGapBetweenRivalHits = Math.max(stats.longestGapBetweenRivalHits, f.tick - lastRivalHit)
        lastRivalHit = f.tick
      }
      for (const e of f.events) {
        if (seen.has(e.id)) stats.duplicateIds++
        seen.add(e.id)
        counts[e.kind] = (counts[e.kind] ?? 0) + 1
        if (e.kind === 'detach' && !stats.firstDetach) stats.firstDetach = f.tick
      }
      if (s.robots[0].nodes.some((n) => n.grip)) stats.gripTicks++
      for (const [i, b] of s.robots.entries()) {
        if (!b.energy && !stats.zeroEnergy[i]) stats.zeroEnergy[i] = s.tick
        stats.longestImmobile[i] = Math.max(stats.longestImmobile[i], round(b.immobile))
        assert.equal(
          b.mass,
          b.nodes.reduce((mass, n) => mass + (n.live ? n.def.mass : 0), 0),
        )
        assert.ok(
          b.energy >= 0 &&
            b.nodes.every((n) => n.state.hp >= 0 && n.state.hp <= 1) &&
            b.links.every((l) => l.health >= 0 && l.health <= 1),
        )
      }
      if (s.tick === 60) stats.at60 = state()
      if (s.tick === 90) stats.at90 = state()
      stats.maxRpm = Math.max(
        stats.maxRpm,
        ...s.robots[0].nodes
          .filter((n) => n.live && n.def.cat === 'rotor')
          .map((n) => Math.round(Math.abs(n.state.rpm))),
      )
      stats.maxSpeed = Math.max(stats.maxSpeed, round(length(s.robots[0].body.linvel())))
    }
    if (!control) assert.ok(s.done)
    return {
      name,
      robots: s.config.robots.map((b) => b.name),
      arena,
      seed,
      ticks: s.tick,
      seconds: round(s.tick / 60),
      winner: s.winner,
      done: s.done,
      initial,
      final: state(),
      ...stats,
      firstRecords,
      counts,
      peaks,
    }
  } finally {
    s.dispose()
  }
}
const primary = [17, 42, 93, 2026, 2027].map((seed) => run('a0-' + seed, [1, 3], seed, 1))
const secondary = [
  [8, 1, 1],
  [2, 4, 2],
  [5, 8, 6],
  [0, 9, 16],
  [11, 7, 21],
  [6, 3, 1],
].map(([a, b, arena], i) => run('alt-' + i, [a, b], 100 + i, arena))
const coast = () => [{}]
const probes = [
  run('idle', [1], 1, 1, 650, coast),
  run('gentle', [1, 3], 1, 1, 340, () => [{ drive: 0.1 }, { drive: 0.1 }]),
  run('forward', [1, 3], 17, 1, 180, () => [{ drive: 1, primary: true }]),
  run('spin', [1], 1, 0, 180, (i) => [{ drive: i < 85 ? 0.65 : 0, primary: true }]),
  run('wheel', [0], 1, 3, 80, coast, (s) => {
    const b = s.robots[0].body
    b.setTranslation(v(11.8, 0.45, 0), true)
    b.setLinvel(v(12), true)
  }),
  run('scrape', [0], 1, 3, 150, coast, (s) => {
    const b = s.robots[0].body
    b.setTranslation(v(11.97, 0.44, 4), true)
    b.setLinvel(v(2, 0, -16), true)
  }),
  run('press', [0], 1, 2, 210, coast, (s) => s.robots[0].body.setTranslation(v(0, 0.39, 3), true)),
  run('repeat', [1, 3], 1, 1, 500, (i) => [1, 3].map(() => ({ drive: i >= 270 && i < 332 ? -0.1 : 0.1 }))),
  run('wall', [0], 1, 1, 170, () => [{ drive: 1 }]),
  run('fall', [0], 1, 1, 150, coast, (s) => s.robots[0].body.setTranslation(v(0, 5, 3), true)),
  run('grip', [9], 1, 0, 360, (i) => [{ drive: i < 150 ? 0.18 : 0, primary: i >= 122 }]),
  run('steer', [1, 3], 17, 1, 90, (i) => [{ drive: 1, turn: i < 37 ? 1 : 0 }]),
  run('brake', [1], 1, 1, 90, (i) => [{ drive: i < 60 ? 1 : 0, brake: i >= 60 }]),
  run('heavy', [8], 1, 1, 90, (i) => [{ drive: i < 60 ? 1 : 0, brake: i >= 60 }]),
]
function summarize(group: typeof primary) {
  const p = group.flatMap((x) => x.peaks).sort((a, b) => a - b)
  const percentile = (fraction: number) => round(p[Math.ceil(p.length * fraction) - 1])
  return { n: p.length, p50: percentile(0.5), p90: percentile(0.9), max: round(p.at(-1)!) }
}
const strip = ({ peaks, ...item }: (typeof primary)[number]) => ({
  ...item,
  peak: round(Math.max(...peaks, 0)),
})
console.log(
  JSON.stringify(
    {
      primary: summarize(primary),
      secondary: summarize(secondary),
      all: summarize([...primary, ...secondary]),
      duels: [...primary, ...secondary].map(strip),
      probes: probes.map(strip),
    },
    null,
    2,
  ),
)
