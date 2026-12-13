import * as T from 'three'
import { parts } from '../content'
import type { PartInstance, V } from '../shared'
import { Forge, type Finish, alloy, black, H, iron, PI, rubber, steel, TAU, white, zero } from './fabrication'

const across: V = [0, 0, H]
const scale = new T.Vector3()
const transform = new T.Matrix4()

// Positive axle angle rotates the upper run towards local +Z. A single drive
// revolution is an integer number of identical shoes, so wrapping the recorded
// angle at 2π never produces a discontinuity in the belt.
function layout([w, h, d]: V) {
  const r = h / 2 - 0.043,
    z = d / 2 - r - 0.042
  const length = 4 * z + TAU * r
  const shoes = Math.round(length / 0.14)
  const pitch = length / shoes
  const rollers = d > 1.6 ? 4 : 3
  return { w, h, d, r, z, length, pitch, shoes, rollers, steps: Math.round((Math.PI * h) / pitch) }
}
type Layout = ReturnType<typeof layout>

function roller(f: Forge, l: Layout, coat: Finish, factor = 1) {
  const { w, h } = l,
    r = (factor * h) / 3
  f.cyl(zero, r, w * 0.89, rubber, across, 16)
  f.cyl(zero, r * 0.78, w * 0.93, iron, across, 16)
  f.cyl(zero, r * 0.57, w * 0.95, coat, across, 12)
  f.cyl(zero, r * 0.29, w * 0.985, alloy, across, 6)
  // Half-turn symmetry keeps the 3:2 reduction continuous when angle wraps.
  for (const s of [-1, 1]) {
    f.box([0, r * 0.665 * s, 0], [w * 0.951, r * 0.19, r * 0.105], white)
    if (f.detail) f.cyl([0, 0, r * 0.441 * s], r * 0.056, w * 0.969, steel, across, 6)
  }
}

function pad(f: Forge, l: Layout, light: boolean) {
  f.box(zero, [l.w * 0.96, 0.065, l.pitch * 0.96], light ? rubber : iron)
  f.box([0, 0.033, 0], [l.w, 0.02, l.pitch * 0.27], steel)
}

// Share the path and pivots with the single-mesh garage and catalogue bake.
function rollerAt(l: Layout, i: number) {
  const end = i === 0 || i === l.rollers - 1
  const factor = end ? 1 : 0.5
  const z = end ? (i === 0 ? -l.z : l.z) : (i - (l.rollers - 1) / 2) * 0.27
  return { factor, z, y: (factor * l.h) / 3 - l.r + 0.032 }
}
function padAt(l: Layout, i: number, offset: number) {
  const distance = i * l.pitch + offset
  const half = l.length / 2
  const side = distance >= half ? -1 : 1
  const s = distance >= half ? distance - half : distance
  if (s < 2 * l.z)
    return transform.makeRotationX(side < 0 ? PI : 0).setPosition(0, side * l.r, side * (s - l.z))
  const theta = (s - 2 * l.z) / l.r
  return transform
    .makeRotationX(theta + (side < 0 ? PI : 0))
    .setPosition(0, side * l.r * Math.cos(theta), side * (l.z + l.r * Math.sin(theta)))
}

export function trackFrame(f: Forge, size: V, coat: Finish, id: string, animated: boolean) {
  const l = layout(size)
  f.plate(zero, [l.w * 0.82, l.h * 0.63, l.d * 0.82], black, 0.1)
  for (const s of [-1, 1]) f.box([s * l.w * 0.46, l.r * 0.65, 0], [0.025, l.r * 0.24, l.d * 0.82], coat)
  if (animated) return
  for (let i = 0; i < l.rollers; i++) {
    const { y, z, factor } = rollerAt(l, i)
    f.nest([0, y, z], zero, (g) => roller(g, l, coat, factor))
  }
  for (let i = 0; i < l.shoes; i++) {
    const m = padAt(l, i, 0).elements
    f.nest([0, m[13], m[14]], [Math.atan2(m[6], m[5]), 0, 0], (g) => pad(g, l, id === 'track'))
  }
}

export class TrackMotion {
  readonly rollers: T.InstancedMesh
  readonly shoes: T.InstancedMesh
  private l: Layout
  private pivots: ReturnType<typeof rollerAt>[]
  private angle = NaN
  constructor(data: PartInstance, coat: Finish, detail: boolean, material: T.Material) {
    const l = (this.l = layout(parts[data.type].size))
    const wheel = new Forge(detail),
      shoe = new Forge(detail)
    roller(wheel, l, coat)
    pad(shoe, l, data.type === 'track')
    this.pivots = Array.from({ length: l.rollers }, (_, i) => rollerAt(l, i))
    this.rollers = new T.InstancedMesh(wheel.finish(), material, l.rollers)
    this.shoes = new T.InstancedMesh(shoe.finish(), material, l.shoes)
    for (const mesh of [this.rollers, this.shoes]) {
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      mesh.boundingSphere = new T.Sphere(new T.Vector3(), Math.hypot(l.w, l.h, l.d) / 2 + 0.02)
    }
    this.pose(0)
  }

  pose(angle: number) {
    if (this.angle === angle) return
    this.angle = angle
    const l = this.l
    for (let i = 0; i < l.rollers; i++) {
      const { y, z, factor } = this.pivots[i]
      this.rollers.setMatrixAt(
        i,
        transform
          .makeRotationX((angle * 1.5) / factor)
          .scale(scale.set(1, factor, factor))
          .setPosition(0, y, z),
      )
    }
    const steps = (angle * l.steps) / TAU
    const offset = (steps - Math.floor(steps)) * l.pitch
    for (let i = 0; i < l.shoes; i++) this.shoes.setMatrixAt(i, padAt(l, i, offset))
    this.rollers.instanceMatrix.needsUpdate = this.shoes.instanceMatrix.needsUpdate = true
  }
}
