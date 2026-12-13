import { describe, expect, it } from 'vitest'
import { catalog, parts, presets } from '../src/content'
import type { PartInstance, ReplayFrame, RobotBlueprint } from '../src/shared'
import { analyze, connections, extent, islands, parseBlueprint, validate } from '../src/workshop/graph'
import {
  award,
  battleBlueprint,
  freshProfile,
  missingCost,
  needsRepair,
  openCase,
  purchase,
  repairCost,
  service,
  switchBay,
} from '../src/workshop/economy'
import { parseProfile } from '../src/workshop/profile'
import { History } from '../src/workshop/history'
import {
  assemble,
  component,
  initialPlacement,
  onFace,
  placementError,
  proposed,
  spin,
} from '../src/workshop/placement'

const frame = (id: string): ReplayFrame => ({
  tick: 120,
  gravity: 9.81,
  events: [],
  hazards: [],
  done: true,
  winner: 0,
  robots: [
    {
      p: [0, 0, 0],
      q: [0, 0, 0, 1],
      com: [0, 0, 0],
      v: [0, 0, 0],
      w: [0, 0, 0],
      mass: 100,
      energy: 50,
      capacity: 100,
      power: 0,
      temp: 25,
      score: 100,
      out: '',
      immobilized: 0,
      connections: [],
      parts: [
        {
          id,
          hp: 0.2,
          function: 0.1,
          detached: true,
          dents: [{ p: [0.1, 0.1, 0], n: [0, -1, 0], depth: 0.05, radius: 0.3 }],
          p: [0, 0, 0],
          q: [0, 0, 0, 1],
          rpm: 0,
          angle: 0,
          load: 0,
          thrust: 0,
          temp: 25,
          active: false,
        },
      ],
    },
  ],
})
const block = (id: string, x: number, z = 0): PartInstance => ({
  id,
  type: 'block',
  p: [x, 0, z],
  rot: [0, 0, 0],
})
const shape = (items: PartInstance[]): RobotBlueprint => assemble(presets[0], items)
const roundtrip = (p: unknown) => JSON.parse(JSON.stringify(p))

describe('blueprint geometry and assembly graph', () => {
  it('checks all 12 factory designs and all 50 catalogue entries', () => {
    expect(catalog.length).toBe(50)
    expect(new Set(catalog.map((d) => d.id)).size).toBe(50)
    expect(presets.length).toBe(12)
    for (const bp of presets) {
      expect(validate(bp), bp.name).toEqual([])
      expect(parseBlueprint(roundtrip(bp))).toEqual(bp)
      expect(islands(bp.parts, bp.connections)).toHaveLength(1)
    }
  })
  it('sums centroid and diagonal inertias exactly once, respecting quarter turns', () => {
    const d = parts.block
    const body = shape([block('a', -0.25), block('b', 0.25)])
    const stats = analyze(body)
    expect(stats.mass).toBe(2 * d.mass)
    expect(stats.com).toEqual([0, 0, 0])
    expect(stats.inertia[0]).toBeCloseTo((stats.mass * (0.5 ** 2 + 0.5 ** 2)) / 12)
    expect(stats.inertia[1]).toBeCloseTo((stats.mass * (1 + 0.5 ** 2)) / 12)
    const beam = { ...block('cross', 0), type: 'beam' }
    const turned = spin(beam, 2)
    expect(extent(turned)).toEqual([0.5, 1.5, 0.5])
    expect(analyze(shape([turned])).inertia[0]).toBeCloseTo(analyze(shape([beam])).inertia[1])
  })
  it('responds to ballast position without changing total mass', () => {
    const bp = presets[1]
    const ballast = component('weight')
    // The short longitudinal span is limiting, so move toward the front edge.
    const move = (forward: number) => analyze(shape([...bp.parts, { ...ballast, p: [0, 0.75, -forward] }]))
    expect(move(0).mass).toEqual(move(0.5).mass)
    expect(move(0.5).com[2]).toBeLessThan(move(0).com[2])
    expect(move(0.5).margin).toBeLessThan(move(0).margin)
  })
  it('a square with redundant welds stays together until the last path breaks', () => {
    const items = [block('a', 0), block('b', 0.5), block('c', 0.5, 0.5), block('d', 0, 0.5)]
    const edges = connections(items)
    expect(edges).toHaveLength(4)
    edges.find((e) => e.id === 'a/b')!.health = 0
    expect(islands(items, edges)).toHaveLength(1)
    edges.find((e) => e.id === 'b/c')!.health = 0
    expect(
      islands(items, edges)
        .map((group) => group.length)
        .sort(),
    ).toEqual([1, 3])
  })
  it('snap, validation and history preserve pristine components', () => {
    const bp = presets[1],
      history = new History(bp)
    const fresh = component('light')
    const ghost = { part: initialPlacement(bp, fresh), moving: false }
    const next = proposed(bp, ghost)
    expect(placementError(next, ghost, false, false)).toBeUndefined()
    history.push(next)
    history.push(assemble(next, next.parts.slice(0, -1)))
    expect(history.current).toEqual(bp)
    expect(history.undo()).toEqual(next)
    expect(history.undo()).toEqual(bp)
    expect(history.redo()).toEqual(parseBlueprint(roundtrip(next)))
    const floor = block('f', 0)
    const top = onFace(fresh, floor, { id: floor.id, point: [0, 0.25, 0], normal: [0, 1, 0] })
    expect(top.p).toEqual([0, 0.5, 0])
    expect(validate(shape([floor, { ...fresh, p: [0, 0, 0] }]))).toContain('overlap')
    const wheel = { ...component('wheel'), p: [0, 0.625, 0] as [number, number, number] }
    expect(validate(shape([floor, wheel]))).toContain('mount')
  })
  it('rejects malformed files and normalizes untrusted derived attributes', () => {
    const bp = presets[0]
    for (const patch of [
      { version: 0 },
      { color: 'rgb(0 0 0)' },
      { parts: [{ ...bp.parts[0], type: 'missing' }] },
      { parts: [{ ...bp.parts[0], p: [1, Infinity, 0] }] },
      { parts: [bp.parts[0], bp.parts[0]] },
      { connections: [{ a: 'missing', b: 'alsoMissing' }] },
      { parts: new Array(145).fill(bp.parts[0]) },
    ]) {
      expect(() => parseBlueprint({ ...bp, ...patch })).toThrow()
    }
    const forged = roundtrip(bp)
    forged.parts[0].mass = 1e9
    forged.parts[0].wear = { hp: 1 }
    forged.connections[0].strength = 9e10
    expect(parseBlueprint(forged)).toEqual(bp)
    expect(() => parseProfile({ ...freshProfile(), credits: -50 })).toThrow()
    expect(() => parseProfile({ ...freshProfile(), inventory: { unknown: 1 } })).toThrow()
  })
})

describe('career stock and transaction boundaries', () => {
  it('purchasing, opening and replaying the same transaction never duplicates stock', () => {
    let p = freshProfile()
    const starting = p.credits,
      count = p.inventory.wheel ?? 0
    purchase(p, { wheel: 2 }, 'order')
    p = parseProfile(roundtrip(p))
    purchase(p, { wheel: 2 }, 'order')
    expect(p.credits).toBe(starting - 2 * parts.wheel.price)
    expect(p.inventory.wheel).toBe(count + 2)
    const first = openCase(p, 0, 'case')
    const after = roundtrip(p)
    expect(openCase(p, 0, 'case')).toEqual(first)
    expect(p).toEqual(after)
    expect(p.freeCases).toBe(0)
    expect(openCase(p, 1, 'case2').delta).toBeLessThan(0)
  })
  it('records a real state shape, retains dents, repairs once and never mutates a design', () => {
    let p = freshProfile()
    const bp = p.current
    const wheel = bp.parts.find((item) => item.type === 'wheel')!
    const result = frame(wheel.id)
    const mount = bp.connections.find((e) => [e.a, e.b].includes(wheel.id))!
    result.robots[0].connections = [{ ...mount, health: 0 }]
    const amount = award(p, 'game', bp, result)
    expect(amount).toBeGreaterThan(0)
    p = parseProfile(roundtrip(p))
    expect(award(p, 'game', bp, result)).toBe(amount)
    expect(p.matches).toBe(1)
    expect(p.credits).toBe(2500 + amount)
    expect(needsRepair(p)).toBe(true)
    expect(battleBlueprint(p).connections.find((e) => e.id === mount.id)?.health).toBe(0)
    expect(mount.health).toBe(1)
    expect(wheel.wear).toBeUndefined()
    expect(battleBlueprint(p).parts.find((item) => item.id === wheel.id)!.wear?.dents).toHaveLength(1)
    const price = repairCost(p)
    expect(price).toBeGreaterThan(0)
    service(p, 'repair', wheel.id)
    service(p, 'repair', wheel.id)
    expect(p.credits).toEqual(2500 + amount - price)
    expect(battleBlueprint(p).connections.find((e) => e.id === mount.id)?.health).toBe(1)
    expect(needsRepair(p)).toBe(false)
  })
  it('spares retain wear in stock, and free starter service prevents bankruptcy lockout', () => {
    const p = freshProfile()
    const wheel = p.current.parts.find((part) => part.type === 'wheel')!
    award(p, 'drop', p.current, frame(wheel.id))
    service(p, 'swap', wheel.id, true)
    expect(needsRepair(p)).toBe(false)
    expect(Object.keys(p.damage)).toHaveLength(1)
    p.current = presets[0]
    award(p, 'drop2', p.current, frame(p.current.parts[0].id))
    p.credits = 0
    expect(repairCost(p)).toBe(0)
    service(p, 'repair')
    expect(needsRepair(p)).toBe(false)
    expect(missingCost(p)).toBe(0)
  })
  it('keeps the sandbox bay separate and resumes partial tournaments', () => {
    let p = freshProfile()
    const original = p.current
    p.tournament = {
      rounds: [
        [-1, 2, 3, 5, 6, 8, 10, 11],
        [-1, 5, 8, 11],
      ],
      won: false,
      finished: false,
    }
    switchBay(p, true)
    p.current = presets[10]
    expect(missingCost(p)).toBe(0)
    expect(award(p, 'show', p.current, frame('P01'))).toBe(0)
    p = parseProfile(roundtrip(p))
    switchBay(p, false)
    expect(p.current).toEqual(original)
    expect(p.tournament?.rounds[1]).toEqual([-1, 5, 8, 11])
    expect(p.damage).toEqual({})
    expect(p.credits).toBe(2500)
    switchBay(p, true)
    expect(p.current).toEqual(presets[10])
  })
})
