import { expect, it, vi } from 'vitest'
import * as T from 'three'
import { Effects } from '../src/render/effects'
import { Rig } from '../src/render/rig'
import type { Materials } from '../src/render/materials'
import type { ReplayFrame, RobotBlueprint, Wear } from '../src/shared'

vi.mock('../src/render/materials', () => ({ paintTexture: () => new T.Texture() }))

it('prepares empty batches and renders real impacts without treating a landing as another strike', () => {
  const fx = new Effects()
  const camera = new T.PerspectiveCamera()
  const batches = fx.root.children.filter((o): o is T.InstancedMesh => o instanceof T.InstancedMesh)
  const frame: ReplayFrame = {
    tick: 0,
    robots: [],
    events: [],
    hazards: [],
    done: false,
    winner: -1,
    gravity: 9.81,
  }
  const update = () => fx.update(frame, [], camera, 1, true, frame.tick)
  for (let i = 0; i < 5; i++) {
    update()
    fx.prepare(i)
    expect(batches[i].visible).toBe(true)
    expect(batches.every((b) => b.count === 0)).toBe(true)
  }
  const colors = batches.map((b) => b.instanceColor)
  expect(colors.filter(Boolean)).toHaveLength(3)
  frame.tick++
  frame.events.push({
    id: 'drop',
    tick: 1,
    kind: 'landing',
    part: 'wheel',
    robot: -1,
    attacker: -1,
    p: [0, 0, 0],
    n: [0, 1, 0],
    impulse: 500,
    damage: 0,
  })
  update()
  expect(fx.contacts).toHaveLength(0)
  expect(batches.every((b) => b.count === 0)).toBe(true)
  frame.tick++
  frame.events = [{ ...frame.events[0], id: 'hit', kind: 'impact', robot: 0, tick: 2 }]
  update()
  expect(fx.contacts).toHaveLength(1)
  expect(batches[0].count).toBeGreaterThan(0)
  for (const [i, b] of batches.entries()) {
    expect(b.instanceColor).toBe(colors[i])
    if (!b.count || !b.instanceColor) continue
    expect(b.instanceMatrix.updateRanges).toEqual([{ start: 0, count: b.count * 16 }])
    expect(b.instanceColor.updateRanges).toEqual([{ start: 0, count: b.count * 3 }])
  }
  fx.reset()
  expect(batches.every((b) => b.count === 0)).toBe(true)
  fx.dispose()
})

it('keeps X-Ray creases on the deforming panel, even when seeking before the first dent', () => {
  const bp: RobotBlueprint = {
    version: 1,
    id: 'test',
    name: 'test',
    color: '#ff6700',
    connections: [],
    parts: [{ id: 'plate', type: 'plate', p: [0, 0, 0], rot: [0, 0, 0] }],
  }
  const mats = {
    base: new T.MeshStandardMaterial(),
    xray: new T.MeshBasicMaterial(),
    outline: new T.LineBasicMaterial(),
    shadow: new T.Texture(),
  }
  const rig = new Rig(bp, mats as unknown as Materials, true)
  rig.prepareNextContour()
  const piece = rig.pieces.get('plate')!
  const contour = piece.contour!
  expect(contour.visible).toBe(false)
  const pos = contour.geometry.getAttribute('position') as T.BufferAttribute
  const before = pos.array.slice()
  const wear: Wear = {
    hp: 0.85,
    function: 1,
    detached: false,
    dents: [{ p: [pos.getX(0), pos.getY(0), pos.getZ(0)], n: [0, -1, 0], depth: 0.06, radius: 0.25 }],
  }
  piece.skin(wear, true, false)
  const after = pos.array.slice()
  expect(after[1]).toBeLessThan(before[1])
  expect(piece.contour).toBe(contour)
  expect(contour.visible).toBe(true)
  const version = pos.version
  piece.skin(structuredClone(wear), true, false)
  expect(pos.version).toBe(version)
  piece.skin(undefined, false, false)
  expect(pos.array.every((n, i) => n === before[i])).toBe(true)
  piece.skin(wear, true, false)
  expect(pos.array.every((n, i) => n === after[i])).toBe(true)
  // Opening X-Ray after the event must reconstruct the same original creases.
  const late = new Rig(bp, mats as unknown as Materials, true)
  const panel = late.pieces.get('plate')!
  panel.skin(wear, false, false)
  panel.skin(wear, true, false)
  expect(panel.contour!.geometry.attributes.position.array.every((n, i) => n === after[i])).toBe(true)
  late.dispose()
  rig.dispose()
  Object.values(mats).forEach((m) => m.dispose())
})
