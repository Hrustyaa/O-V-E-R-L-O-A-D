import * as T from 'three'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { parts, catalog, presets } from '../content'
import { Recorder, seek } from '../replay'
import { idle, type RobotBlueprint } from '../shared'
import { initPhysics, Simulation } from '../sim'
import type { Materials } from './materials'
import { Rig } from './rig'
import { compareDamage, damageView } from '../ui/damageData'
import { inspectionAngle, inspectionGain, refineContacts, surfaceDents } from './inspection'

beforeAll(initPhysics)
const owned: { dispose(): void }[] = []
function own<T extends { dispose(): void }>(value: T) {
  owned.push(value)
  return value
}
afterEach(() => {
  for (const item of owned.splice(0).reverse()) item.dispose()
})

// Only the canvas textures need a DOM. Material identity and disposal are real.
function materials() {
  const transparent = () => own(new T.MeshBasicMaterial({ transparent: true, depthWrite: false }))
  return {
    shadow: own(new T.Texture()),
    outline: own(new T.LineBasicMaterial()),
    base: own(new T.MeshStandardMaterial()),
    worn: own(new T.MeshStandardMaterial()),
    hot: own(new T.MeshStandardMaterial()),
    selected: own(new T.MeshStandardMaterial()),
    xray: transparent(),
    xrayCore: transparent(),
    xrayCell: transparent(),
    xrayDrive: transparent(),
    xrayTool: transparent(),
    xrayFault: transparent(),
    xraySelection: transparent(),
    error: transparent(),
    ghost: transparent(),
  } as unknown as Materials
}
function match(robots: RobotBlueprint[]) {
  return own(
    new Simulation({ id: 'rig', seed: 414, robots, duration: 180, arena: 1, mode: 'duel', difficulty: 1 }),
  )
}
const matrix = (m: T.InstancedMesh, i = 0) => {
  const result = new T.Matrix4()
  m.getMatrixAt(i, result)
  return result
}

describe('animated machine rig', () => {
  it.each(['track', 'crawler'])(
    'BUG-01: %s follows each axle, wraps, reverses, stops and rewinds without integrating render time',
    (type) => {
      const bp = structuredClone(presets[8])
      for (const p of bp.parts) if (p.type === 'crawler') p.type = type
      const rig = own(new Rig(bp, materials(), true, true))
      const s = match([bp])
      const world = s.robots[0]
      const initial = world.frame()
      const axles = world.nodes.filter((n) => n.type === type)
      const [left, right] = axles.map((n) => rig.pieces.get(n.id)!.track!)
      expect(left.rollers.count).toBe(type === 'track' ? 3 : 4)
      const start = matrix(left.shoes)
      for (let i = 0; i < 40; i++) s.step([{ ...idle(), turn: 1 }])
      const turn = world.frame()
      rig.update(turn, undefined, 1, false)
      expect(axles[0].state.rpm * axles[1].state.rpm).toBeLessThan(0)
      expect(matrix(left.shoes).equals(start)).toBe(false)
      for (const [i, track] of [left, right].entries()) {
        for (let j = 0; j < track.rollers.count; j++) {
          const angle = axles[i].state.angle * (j === 0 || j === track.rollers.count - 1 ? 1.5 : 3)
          const m = matrix(track.rollers, j)
          expect(Math.atan2(m.elements[6], m.elements[5])).toBeCloseTo(
            Math.atan2(Math.sin(angle), Math.cos(angle)),
            5,
          )
        }
      }
      const paused = left.rollers.instanceMatrix.version
      for (let i = 0; i < 20; i++) rig.update(turn, undefined, 1, false)
      expect(left.rollers.instanceMatrix.version).toBe(paused)
      const a = structuredClone(turn),
        b = structuredClone(turn)
      a.parts.find((p) => p.id === axles[0].id)!.angle = 2 * Math.PI - 0.01
      b.parts.find((p) => p.id === axles[0].id)!.angle = 0.01
      rig.update(b, a, 0.5, false)
      expect(matrix(left.rollers).elements[6]).toBeCloseTo(0)
      rig.update(initial, turn, 1, false)
      expect(matrix(left.shoes).equals(start)).toBe(true)
      for (let i = 0; i < 60; i++) s.step([{ ...idle(), drive: -1 }])
      expect(axles.every((a) => a.state.rpm > 0)).toBe(true)
      world.energy = 0
      axles[0].state.function = 0
      for (let i = 0; i < 60; i++) s.step([{ ...idle(), brake: true }])
      rig.update(world.frame(), undefined, 1, false)
      expect(Math.abs(axles[0].state.rpm)).toBeLessThan(0.01)
      for (const edge of world.links) if ([edge.a, edge.b].includes(axles[1].id)) edge.health = 0
      world.fracture()
      rig.update(world.frame(), undefined, 1, true)
      expect(right.rollers.material).toHaveProperty('transparent', false)
      const frozen = matrix(right.rollers)
      for (let i = 0; i < 6; i++) s.step([{ ...idle(), drive: 1 }])
      rig.update(world.frame(), undefined, 1, false)
      expect(matrix(right.rollers).equals(frozen)).toBe(true)
    },
  )
  it.each(['wheel', 'rubber', 'small', 'omni', 'big'])(
    'BUG-02: unwraps a fast %s between sparse keyframes and keeps recorded audio RPM',
    (type) => {
      const bp = structuredClone(presets[5])
      for (const p of bp.parts) if (p.type === 'wheel') p.type = type
      const s = match([bp])
      const rig = own(new Rig(bp, materials(), true, true))
      const r = new Recorder(s.config, 0)
      const frames = [s.frame()]
      for (let i = 0; i < 30; i++) {
        s.step([{ ...idle(), drive: 1 }])
        frames.push(s.frame())
      }
      frames.forEach((f) => r.take(f))
      const mid = seek(r.record, 21)
      const tyre = (tick: number) => frames[tick].robots[0].parts.find((p) => p.id === 'P06')!
      const physical = (tick: number) => new T.Quaternion().fromArray(tyre(tick).q).normalize()
      const naive = physical(18).slerp(physical(24), 0.5)
      expect(naive.angleTo(physical(21))).toBeGreaterThan(2.7)
      rig.update(mid.pose.robots[0], mid.prev.robots[0], mid.alpha, false, undefined, 0.1)
      const actual = rig.pieces.get('P06')!.root.quaternion.clone().normalize()
      expect(actual.angleTo(physical(21))).toBeLessThan(0.05)
      expect(mid.pose.robots[0].parts.find((p) => p.id === 'P06')?.rpm).toBe(tyre(18).rpm)
      expect(mid.frame.robots[0].parts.find((p) => p.id === 'P06')!.angle).toBe(tyre(18).angle)
    },
  )
  it('BUG-02/03: uses the fragment quaternion at tyre loss; switches X-Ray by robot and tick in both directions', () => {
    const mats = materials(),
      bp = presets[1],
      s = match([bp, bp])
    const me = own(new Rig(bp, mats, true, true)),
      foe = own(new Rig(bp, mats, false, true))
    const input = { ...idle(), drive: 1, primary: true },
      rec = new Recorder(s.config, 1)
    const wheel = s.robots[1].map.get('P06')!
    while (s.tick < 96) {
      s.step([input, input])
      const frame = s.frame()
      rec.take(frame)
      me.update(frame.robots[1], undefined, 1, true)
      foe.update(frame.robots[0], undefined, 1, false)
      const part = me.pieces.get('P06')!
      if (wheel.live) expect(part.meshes[0].material).toBe(mats.xray)
      else {
        const q = wheel.rotation
        expect(part.root.quaternion.angleTo(new T.Quaternion(q.x, q.y, q.z, q.w).normalize())).toBeLessThan(
          0.002,
        )
        expect(part.root.position.toArray()).toEqual(frame.robots[1].parts.find((p) => p.id === 'P06')!.p)
        expect(part.meshes[0].material).toHaveProperty('transparent', false)
        expect(part.contour!.visible).toBe(false)
      }
    }
    expect(wheel.live).toBe(false)
    const lost = rec.record.frames.find((f) => f.robots[1].parts.find((p) => p.id === 'P06')?.detached)!.tick
    for (const [tick, scan] of [
      [lost - 0.1, true],
      [lost, true],
      [lost + 6, false],
      [lost + 6, true],
      [lost - 3, true],
    ] as const) {
      const { pose, prev, alpha } = seek(rec.record, tick)
      me.update(pose.robots[1], prev.robots[1], alpha, scan, undefined, (pose.tick - prev.tick) / 60)
      foe.update(pose.robots[0], prev.robots[0], alpha, !scan)
      expect(me.pieces.get('P06')!.meshes[0].material).toHaveProperty('transparent', scan && tick < lost)
      expect(foe.pieces.get('P01')!.meshes[0].material).toHaveProperty('transparent', !scan)
    }
    expect(mats.base.transparent).toBe(false)
  })
  it('BUG-03/04: restores faults, hot surfaces and both freshly severed assemblies when rewinding', () => {
    const bp = presets[1],
      mats = materials(),
      s = match([bp])
    const rig = own(new Rig(bp, mats, true, true))
    const bot = s.robots[0]
    const lost = ['P06', 'P07', 'P15']
    bot.map.get('P04')!.state.temp = 102
    bot.map.get('P05')!.state.function = 0
    const before = bot.frame()
    rig.update(before, undefined, 1, true)
    expect(rig.pieces.get('P05')!.meshes[0].material).toBe(mats.xrayFault)
    bot.map.get('P06')!.state.hp = 0.01
    bot.map.get('P06')!.state.temp = 102
    for (const edge of bot.links) if (lost.includes(edge.a) || lost.includes(edge.b)) edge.health = 0
    bot.fracture()
    const after = bot.frame()
    for (const scan of [false, true, false]) {
      rig.update(after, before, 0.25, scan, 'P06')
      for (const id of lost) {
        const piece = rig.pieces.get(id)!
        expect(piece.root.visible).toBe(true)
        expect(piece.meshes[0].material).toBe(mats.base)
        expect(piece.contour?.visible).toBe(false)
      }
      expect(rig.pieces.get('P15')!.mount?.visible).toBe(false)
    }
    expect(rig.pieces.get('P04')!.meshes[0].material).toBe(mats.hot)
    expect(rig.pieces.get('P05')!.meshes[0].material).toBe(mats.base)
    rig.update(before, after, 0.5, true)
    expect(rig.pieces.get('P15')!.mount?.visible).toBe(true)
    expect(rig.pieces.get('P15')!.mount?.material).toBe(mats.xrayTool)
    expect(rig.pieces.get('P06')!.meshes[0].material).toBe(mats.xray)
  })
  it('BUG-04: covers all catalogue meshes, grippers, bearings, instanced tracks and 12 presets without shared material mutation', () => {
    const mats = materials()
    const all: RobotBlueprint = {
      ...presets[0],
      connections: [],
      parts: catalog.map((d) => ({ id: d.id, type: d.id, p: [0, 0, 0], rot: [0, 0, 0] })),
    }
    expect(catalog).toHaveLength(50)
    expect(presets).toHaveLength(12)
    for (const bp of [all, ...presets]) {
      const rig = own(new Rig(bp, mats, true, true))
      const meshes = [...rig.pieces.values()].flatMap((p) => (p.mount ? [...p.meshes, p.mount] : p.meshes))
      const material = meshes.map((o) => o.material)
      rig.style(true)
      const scan = meshes.map((o) => o.material)
      for (const mesh of meshes) {
        expect(mesh.material, mesh.userData.part).toHaveProperty('transparent', true)
        expect(mesh.material).toHaveProperty('depthWrite', false)
        expect(mesh.material).toHaveProperty('depthTest', true)
      }
      rig.style(false)
      expect(meshes.every((mesh, i) => mesh.material === material[i] && mesh.castShadow)).toBe(true)
      rig.style(true)
      expect(meshes.every((mesh, i) => mesh.material === scan[i])).toBe(true)
      for (const p of rig.pieces.values()) {
        if (parts[p.data.type].cat === 'battery') expect(p.meshes[0].material).toBe(mats.xrayCell)
        if (parts[p.data.type].cat === 'core') expect(p.meshes[0].material).toBe(mats.xrayCore)
      }
    }
  })
})

it('preserves the opening condition across repeated replay history trims without changing the seek window', () => {
  const s = match([presets[1]])
  const rec = new Recorder(s.config, 0),
    frame = s.frame()
  rec.take(frame)
  const opening = rec.record.frames[0]
  expect(rec.record.initial).toBeUndefined()
  for (let i = 1; i <= 3720; i++) rec.take({ ...frame, tick: i * 6 })
  expect(rec.record.initial).toBe(opening)
  expect(rec.record.frames[0].tick).toBe(240 * 6)
  expect(seek(rec.record, 0).frame).toBe(rec.record.frames[0])
  expect(rec.record.frames.length).toBeLessThanOrEqual(3600)
})

describe('damage inspection', () => {
  function duel(a: number, b: number, player: number) {
    const robots = [presets[a], presets[b]]
    const sim = own(
      new Simulation({ id: 'review', arena: 0, seed: 61, difficulty: 1, robots, mode: 'duel', duration: 6 }),
    )
    const rec = new Recorder(sim.config, player)
    rec.take(sim.frame())
    while (!sim.done) {
      const cmd = sim.tick < 120 ? idle() : { ...idle(), drive: 1, primary: true, boost: true }
      sim.step([cmd, cmd])
      rec.take(sim.frame())
    }
    return compareDamage(rec.record)
  }

  it.each([
    [2, 3, 1, 'P12', 0.02],
    [3, 0, 1, 'P12', 0.052],
    [9, 10, 1, 'P13', 0.089],
  ] as const)('resolves local dents with original paint in duel %i vs %i', (a, b, player, id, minimum) => {
    const pair = duel(a, b, player)
    const before = damageView(pair.before, id).model
    const after = damageView(pair.after, id).model
    const state = pair.after.readings.get(id)!.state
    const saved = structuredClone(state)
    const mats = materials()
    const rig = own(new Rig(before, mats, true))
    const angle = inspectionAngle(after.parts[0])!
    const mesh = () => rig.pieces.get(id)!.meshes[0]
    rig.rebuild(before, { inspection: { frame: pair.before.frame, angle } })
    const hits = surfaceDents(mesh(), state.dents)
    const clean = mesh().geometry.attributes.position.array.slice()
    expect(hits).toHaveLength(state.dents.length)
    // Compare against independently subdivided original paint, including
    // the new vertices between decals. Never trust a cached post-hit colour.
    const expected = own(mesh().geometry.clone())
    refineContacts(expected, hits, true)
    const inspection = { frame: pair.after.frame, angle }
    rig.rebuild(after, { inspection })
    const g = mesh().geometry
    const attrs = g.attributes
    expect(mesh().material).toBe(mats.base)
    for (const name of ['color', 'finish', 'uv']) {
      const pristine = expected.attributes[name]
      expect(attrs[name].count).toBe(pristine.count)
      expect(attrs[name].array.every((v, i) => v === pristine.array[i])).toBe(true)
    }
    expect(attrs.position.count).toBeGreaterThan(clean.length / 3)
    expect(attrs.position.count).toBeLessThan(clean.length / 3 + 7000)
    expect(
      Object.values(attrs).every((v) => v.count === attrs.position.count && v.array.every(Number.isFinite)),
    ).toBe(true)
    expect(g.index!.array.every((i) => i < attrs.position.count)).toBe(true)
    const pos = new T.Vector3(),
      rest = new T.Vector3()
    let peak = 0,
      outside = 0
    for (let i = 0; i < attrs.position.count; i++) {
      pos.fromBufferAttribute(attrs.position, i)
      rest.fromArray(g.userData.pos, i * 3)
      const d = pos.distanceTo(rest)
      if (!d) continue
      if (hits.every((h) => rest.distanceTo(new T.Vector3(...h.p)) > h.radius + 1e-6)) outside++
      peak = Math.max(peak, d)
    }
    expect(outside).toBe(0)
    const def = parts[after.parts[0].type]
    const gain = inspectionGain(def.material)
    expect(gain).toBeGreaterThanOrEqual(1.5)
    expect(gain).toBeLessThanOrEqual(2)
    expect(peak).toBeGreaterThan(minimum * gain * 0.9)
    expect(peak).toBeLessThanOrEqual(Math.min(...def.size) * 0.36 * gain + 1e-6)
    expect(Math.max(...state.dents.map((d) => d.depth))).toBeLessThanOrEqual(Math.min(...def.size) * 0.36)
    const position = attrs.position as T.BufferAttribute
    const version = position.version
    rig.style(false)
    rig.rebuild(after, { inspection })
    expect(mesh().geometry).toBe(g)
    expect(mesh().geometry.attributes.position).toBe(position)
    expect(position.version).toBe(version)
    rig.rebuild(before, { inspection: { frame: pair.before.frame, angle } })
    expect(mesh().geometry.attributes.position.array).toEqual(clean)
    expect(state).toEqual(saved)
  })

  it('keeps the outer sheet in focus when a proxy overlaps an internal layer', () => {
    const g = own(new T.BufferGeometry())
    g.setAttribute(
      'position',
      new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 0, 1, 0, -1, -1, 0.08, 1, -1, 0.08, 0, 1, 0.08], 3),
    )
    g.setIndex([0, 1, 2, 3, 4, 5])
    const mesh = new T.Mesh(g, materials().base)
    const hit = surfaceDents(mesh, [{ p: [0, 0, 0.01], n: [0, 0, -1], radius: 0.13, depth: 0.04 }])[0]
    expect(hit.p[2]).toBeCloseTo(0.08)
    expect(inspectionGain('rubber')).toBe(1)
    expect(inspectionGain('carbon')).toBe(1)
  })

  it('retains real mount displacement, hides detached parts and invents no dents for numeric wear', () => {
    const { after } = duel(9, 10, 1)
    const mats = materials()
    const rig = own(new Rig(after.model, mats, true))
    const inspection = { frame: after.frame }
    rig.rebuild(after.model, { inspection, hidden: after.hidden })
    expect(after.hidden.length).toBeGreaterThan(0)
    for (const id of after.hidden) expect(rig.pieces.get(id)!.root.visible).toBe(false)
    const panel = rig.pieces.get('P13')!
    const local = new T.Vector3(...after.readings.get('P13')!.state.p)
      .sub(new T.Vector3(...after.frame.p))
      .applyQuaternion(new T.Quaternion(...after.frame.q).invert())
    expect(panel.root.position.distanceTo(local)).toBeLessThan(1e-6)
    expect(local.distanceTo(new T.Vector3(...panel.data.p))).toBeGreaterThan(0.02)
    const loose = damageView(after, after.hidden[0])
    rig.rebuild(loose.model, { inspection, hidden: loose.hidden })
    expect(rig.pieces.get(after.hidden[0])!.root.visible).toBe(true)
    expect(rig.pieces.get(after.hidden[0])!.meshes[0].material).toBe(mats.base)
    const pair = duel(1, 1, 0)
    const id = 'P02'
    expect(pair.after.readings.get(id)!.issue).toBe('link')
    rig.rebuild(damageView(pair.before, id).model, { inspection: { frame: pair.before.frame } })
    const original = rig.pieces.get(id)!.meshes[0].geometry
    const xyz = original.attributes.position.array.slice()
    rig.rebuild(damageView(pair.after, id).model, { inspection: { frame: pair.after.frame } })
    const beam = rig.pieces.get(id)!.meshes[0]
    expect(beam.material).toBe(mats.base)
    expect(beam.geometry.attributes.position.array).toEqual(xyz)
  })
})
