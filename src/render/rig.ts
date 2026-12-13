import * as T from 'three'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import type { Dent, PartInstance, PartState, RobotBlueprint, RobotRuntime, V, Wear } from '../shared'
import { parts } from '../content'
import { extent } from '../workshop/graph'
import { hull } from '../workshop/stability'
import { H, TAU } from './fabrication'
import { machinePart, sides, bearing } from './machines'
import { Materials } from './materials'
import { interpolate } from './foundry'

export interface GarageOptions {
  selected?: string[]
  hidden?: string[]
  preview?: PartInstance[]
  invalid?: boolean
  opening?: number
  grid?: boolean
  centerX?: number
  autoRotate?: boolean
  reset?: boolean
  xray?: boolean
  vision?: boolean
}
const localQ = new T.Quaternion()
const p3 = (v: V) => new T.Vector3(...v)
const tmp = new T.Vector3(),
  impact = new T.Vector3(),
  direction = new T.Vector3(),
  offset = new T.Vector3(),
  axis = new T.Vector3()

// The pristine positions and colours are retained so seeking a replay backward
// rebuilds the exact geometry at that tick without accumulating rounding drift.
export function indent(geometry: T.BufferGeometry, dents: Dent[], scale: number) {
  const { position, color, normal } = geometry.attributes
  const orig = geometry.userData
  if (!orig.pos) {
    orig.pos = position.array.slice()
    orig.col = color.array.slice()
    orig.norm = normal.array.slice()
  }
  position.array.set(orig.pos)
  color.array.set(orig.col)
  normal.array.set(orig.norm)
  for (const { p, n, depth, radius } of dents) {
    impact.fromArray(p)
    direction.fromArray(n).normalize()
    const r = Math.max(0.08, radius),
      r2 = r * r
    for (let i = 0; i < position.count; i++) {
      tmp.fromBufferAttribute(position, i).sub(impact)
      const d2 = tmp.lengthSq()
      if (d2 >= r2) continue
      const x = Math.sqrt(d2 / r2),
        w = 1 - x * x * (3 - 2 * x)
      const wrinkle = Math.sin(tmp.x * 54 + tmp.z * 72 + tmp.y * 37) * Math.sin(x * Math.PI) * 0.084
      const dent = Math.min(depth, scale * 0.35) * (w + wrinkle)
      tmp.fromBufferAttribute(position, i).addScaledVector(direction, dent)
      offset.fromArray(orig.pos, i * 3)
      tmp
        .sub(offset)
        .clampLength(0, scale * 0.36)
        .add(offset)
      position.setXYZ(i, tmp.x, tmp.y, tmp.z)
      const grey = 0.032 + 0.28 * Math.abs(Math.sin(tmp.z * 147 + tmp.x * 71))
      const intensity = Math.min(1, (depth / 0.09) * w * 1.65)
      for (let ch = 0; ch < 3; ch++) {
        const j = i * 3 + ch
        color.array[j] = color.array[j] * (1 - intensity) + grey * intensity
      }
    }
  }
  position.needsUpdate = color.needsUpdate = normal.needsUpdate = true
  if (dents.length) geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  geometry.computeBoundingBox()
}

class Piece {
  root = new T.Group()
  meshes: T.Mesh[] = []
  wearKey = ''
  mount?: T.Mesh
  contour?: T.LineSegments<T.EdgesGeometry, T.LineBasicMaterial>
  constructor(
    public key: string,
    public data: PartInstance,
    color: string,
    private mats: Materials,
    detail: boolean,
  ) {
    const jaw = data.type === 'arm' || data.type === 'claw'
    if (parts[data.type].cat === 'rotor') {
      this.mount = new T.Mesh(bearing(data, color), mats.base)
      this.mount.castShadow = this.mount.receiveShadow = true
      this.mount.userData.part = data.id
    }
    this.root.name = data.id
    this.root.userData.part = data.id
    for (const hand of jaw ? sides : [0]) {
      const mesh = new T.Mesh(machinePart(data, color, detail, hand), mats.base)
      mesh.receiveShadow = mesh.castShadow = true
      mesh.userData.part = data.id
      mesh.userData.hand = hand
      const size = parts[data.type].size
      if (jaw) mesh.position.set(hand * size[0] * 0.42, 0, size[2] * 0.45)
      this.root.add(mesh)
      this.meshes.push(mesh)
    }
  }
  edit(p: PartInstance) {
    this.data = p
    this.root.position.fromArray(p.p)
    this.root.rotation.set(p.rot[0] * H, p.rot[1] * H, p.rot[2] * H)
    if (this.mount) {
      this.mount.position.copy(this.root.position)
      this.mount.quaternion.copy(this.root.quaternion)
    }
  }
  skin(
    wear: Wear | undefined,
    xray: boolean,
    selected: boolean,
    hot = false,
    ghost?: boolean,
    garage = false,
    angle = 0,
  ) {
    const { cat, size } = parts[this.data.type]
    const m = this.mats
    const mat =
      ghost !== undefined
        ? ghost
          ? m.error
          : m.ghost
        : selected
          ? m.selected
          : garage && wear?.detached
            ? m.error
            : xray && ['armor', 'frame', 'wheel', 'track'].includes(cat)
              ? m.xray
              : wear && (wear.hp < 0.15 || wear.function <= 0)
                ? m.worn
                : xray
                  ? cat === 'battery'
                    ? m.glow
                    : cat === 'core'
                      ? m.selected
                      : m.base
                  : hot
                    ? m.hot
                    : m.base
    const key = wear?.dents.length ? JSON.stringify(wear.dents) : ''
    for (const mesh of this.meshes) {
      if (this.wearKey !== key && !mesh.userData.hand)
        indent(mesh.geometry, wear?.dents ?? [], Math.min(...size))
      mesh.material = mat
      mesh.castShadow = !mat.transparent
      if (mesh.userData.hand) mesh.rotation.y = mesh.userData.hand * angle
    }
    if (this.contour && this.wearKey !== key) {
      this.contour.removeFromParent()
      this.contour.geometry.dispose()
      this.contour = undefined
    }
    if (
      (mat === m.xray || mat === m.ghost || mat === m.error || selected) &&
      !this.contour &&
      this.meshes.length === 1
    ) {
      this.contour = new T.LineSegments(new T.EdgesGeometry(this.meshes[0].geometry, 37), m.outline)
      this.contour.renderOrder = 3
      this.root.add(this.contour)
    }
    if (this.contour) this.contour.visible = mat === m.xray || mat === m.ghost || mat === m.error || selected
    if (this.mount) this.mount.material = mat
    this.wearKey = key
  }
  dispose() {
    this.contour?.geometry.dispose()
    this.mount?.removeFromParent()
    this.mount?.geometry.dispose()
    this.root.removeFromParent()
    for (const mesh of this.meshes) mesh.geometry.dispose()
  }
}

export class Rig {
  root = new T.Group()
  pieces = new Map<string, Piece>()
  ghost = new Map<string, Piece>()
  shadow: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>
  center = new T.Vector3()
  size = new T.Vector3()
  com = new T.Vector3()
  floor = 0
  garage: GarageOptions = {}
  constructor(
    public bp: RobotBlueprint,
    private mats: Materials,
    detail: boolean,
  ) {
    const shadow = new T.MeshBasicMaterial({
      map: mats.shadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.93,
    })
    this.shadow = new T.Mesh(new T.PlaneGeometry(), shadow)
    this.shadow.rotation.x = -H
    this.root.add(this.shadow)
    this.rebuild(bp, {}, detail)
  }
  private sync(list: PartInstance[], map: Map<string, Piece>, detail: boolean) {
    const ids = new Set(list.map((p) => p.id))
    for (const [key, value] of map)
      if (!ids.has(key)) {
        value.dispose()
        map.delete(key)
      }
    for (const p of list) {
      const k = [
        p.type,
        p.color || this.bp.color,
        p.finish,
        p.decal,
        p.p[2] < 0 && parts[p.type].cat === 'armor',
        detail,
      ].join('.')
      let obj = map.get(p.id)
      if (!obj || obj.key !== k) {
        obj?.dispose()
        obj = new Piece(k, p, this.bp.color, this.mats, detail)
        map.set(p.id, obj)
        this.root.add(obj.root)
        if (obj.mount && map === this.pieces) this.root.add(obj.mount)
      }
      obj.edit(p)
    }
  }
  rebuild(bp: RobotBlueprint, options: GarageOptions, detail = true) {
    this.bp = bp
    this.garage = options
    this.sync(bp.parts, this.pieces, detail)
    this.sync(options.preview ?? [], this.ghost, detail)
    this.com.setScalar(0)
    const bounds = new T.Box3()
    let mass = 0
    for (const p of bp.parts) {
      const obj = this.pieces.get(p.id)!
      obj.root.visible = !options.hidden?.includes(p.id)
      if (obj.mount) obj.mount.visible = obj.root.visible && bp.parts.length > 1 && !p.wear?.detached
      const half = p3(extent(p)).multiplyScalar(0.5)
      bounds.expandByPoint(p3(p.p).sub(half))
      bounds.expandByPoint(p3(p.p).add(half))
      if (!p.wear?.detached) {
        const m = parts[p.type].mass
        this.com.addScaledVector(tmp.fromArray(p.p), m)
        mass += m
      }
    }
    for (const obj of this.ghost.values()) obj.skin(undefined, false, false, false, !!options.invalid)
    if (bounds.isEmpty()) bounds.set(new T.Vector3(-0.5, -0.5, -0.5), new T.Vector3(0.5, 0.5, 0.5))
    this.com.divideScalar(mass || 1)
    bounds.getCenter(this.center)
    bounds.getSize(this.size)
    this.floor = bounds.min.y
    this.shadow.position.copy(this.center).y = this.floor + 0.009
    this.shadow.scale.set(this.size.x * 1.32, this.size.z * 1.29, 1)
    if (bp.id === 'box' && options.opening) {
      const f = T.MathUtils.clamp(options.opening, 0, 1)
      const a = T.MathUtils.smootherstep(f, 0.14, 0.79) * 1.79
      const lid = this.pieces.get('top')
      if (lid) {
        lid.root.rotation.x = a
        lid.root.position.y += 0.375 * Math.sin(a) + 0.044 * Math.sin(f * Math.PI)
        lid.root.position.z += 0.375 * (1 - Math.cos(a))
      }
    }
    this.style(!!options.xray)
  }
  style(xray: boolean) {
    for (const [id, obj] of this.pieces) {
      obj.skin(obj.data.wear, xray, !!this.garage.selected?.includes(id), false, undefined, true)
      if (id === 'pack' && this.bp.id === 'box' && (this.garage.opening ?? 0) > 0.32)
        obj.meshes[0].material = this.mats.hot
    }
  }
  update(robot: RobotRuntime, prev: RobotRuntime | undefined, t: number, xray: boolean) {
    for (let i = 0; i < robot.parts.length; i++) {
      const p = robot.parts[i],
        piece = this.pieces.get(p.id)
      if (!piece) continue
      const old = prev?.parts[i]
      interpolate(piece.root, p, old && old.detached === p.detached ? old : undefined, t)
      if (piece.mount) {
        piece.mount.visible = !p.detached
        interpolate(piece.mount, robot, prev, t)
        piece.mount.position.add(tmp.fromArray(piece.data.p).applyQuaternion(piece.mount.quaternion))
        const [x, y, z] = piece.data.rot
        piece.mount
          .rotateX(x * H)
          .rotateY(y * H)
          .rotateZ(z * H)
      }
      piece.skin(p, xray, false, p.temp > 88, undefined, false, p.angle)
      if (p.jaws) {
        // The visual pivots are local to a virtual base. Convert both independent
        // world-space joint poses, including free fragments, back to that frame.
        localQ.copy(piece.root.quaternion).invert()
        for (let j = 0; j < 2; j++) {
          const jaw = piece.meshes[j]
          interpolate(jaw, p.jaws[j], old?.detached === p.detached ? old.jaws?.[j] : undefined, t)
          jaw.position.sub(piece.root.position).applyQuaternion(localQ)
          jaw.quaternion.premultiply(localQ)
        }
      }
    }
    this.com.fromArray(robot.com)
    this.shadow.position.set(robot.com[0], 0.014, robot.com[2])
    this.shadow.scale.setScalar(Math.max(this.size.x, this.size.z) * 1.32)
    this.shadow.material.opacity = Math.max(0, 1 - robot.com[1] * 0.23)
    this.shadow.visible = this.shadow.material.opacity > 0.025
  }
  dispose() {
    for (const map of [this.pieces, this.ghost]) for (const item of map.values()) item.dispose()
    this.shadow.geometry.dispose()
    this.shadow.material.dispose()
    this.root.clear()
    this.root.removeFromParent()
  }
}

export class Vision {
  private pos = new T.BufferAttribute(new Float32Array(8192 * 3), 3).setUsage(T.DynamicDrawUsage)
  private colors = new T.BufferAttribute(new Float32Array(8192 * 3), 3).setUsage(T.DynamicDrawUsage)
  mesh = new LineSegments2(
    new LineSegmentsGeometry()
      .setPositions(this.pos.array as Float32Array)
      .setColors(this.colors.array as Float32Array),
    new LineMaterial({
      vertexColors: true,
      linewidth: 1.85,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      opacity: 0.91,
      toneMapped: false,
    }),
  )
  private cursor = 0
  constructor() {
    this.mesh.renderOrder = 10
    this.mesh.frustumCulled = false
  }
  line(a: T.Vector3, b: T.Vector3, col: number) {
    if (this.cursor + 2 > this.pos.count) return
    const c = new T.Color(col)
    for (const p of [a, b]) {
      this.pos.setXYZ(this.cursor, p.x, p.y, p.z)
      this.colors.setXYZ(this.cursor++, c.r, c.g, c.b)
    }
  }
  arrow(a: T.Vector3, v: T.Vector3, col: number) {
    const b = a.clone().add(v)
    if (v.lengthSq() < 0.0001) return
    this.line(a, b, col)
    const normal = new T.Vector3(0.5, 1, 0.5).cross(v).normalize().multiplyScalar(0.074)
    const end = b.clone().addScaledVector(v.normalize(), -0.15)
    this.line(b, end.clone().add(normal), col)
    this.line(b, end.sub(normal), col)
  }
  reset() {
    this.cursor = 0
  }
  rig(
    rig: Rig,
    state: RobotRuntime | undefined,
    vision: boolean,
    xray: boolean,
    layers = { velocity: true, forces: true },
  ) {
    const com = rig.com
    const floor = state?.parts ? 0 : rig.floor
    const points = [] as { x: number; z: number }[]
    if (xray) {
      for (const link of state?.connections ?? rig.bp.connections) {
        const a = rig.pieces.get(link.a),
          b = rig.pieces.get(link.b)
        if (a && b && a.root.visible && b.root.visible)
          this.line(a.root.position, b.root.position, link.health > 0.6 ? 0x38f597 : 0xff3620)
      }
    }
    if (!vision) return
    if (state && layers.velocity) this.arrow(com, p3(state.v).multiplyScalar(0.2), 0x40f6ff)
    const foot = new T.Vector3(com.x, floor + 0.026, com.z)
    this.line(com, foot, 0xffffff)
    for (const d of [new T.Vector3(0.16, 0, 0), new T.Vector3(0, 0.16, 0), new T.Vector3(0, 0, 0.16)]) {
      this.line(com.clone().add(d), com.clone().sub(d), 0xffffff)
    }
    for (let i = 0; i < 24; i++) {
      const a = (i * TAU) / 24,
        b = ((i + 1) * TAU) / 24
      this.line(
        com.clone().add(new T.Vector3(Math.cos(a) * 0.13, Math.sin(a) * 0.13, 0)),
        com.clone().add(new T.Vector3(Math.cos(b) * 0.13, Math.sin(b) * 0.13, 0)),
        0xffffff,
      )
    }
    let idx = 0
    for (const obj of rig.pieces.values()) {
      const s: PartState | undefined = state?.parts[idx++]
      if (!obj.root.visible || s?.detached || obj.data.wear?.detached) continue
      const { position: p, quaternion: q } = obj.root
      const def = parts[obj.data.type]
      if (def.cat === 'wheel' || def.cat === 'track') {
        if (!s || s.load > 0) {
          const half = def.cat === 'track' ? def.size[2] * 0.4 : 0
          for (const a of half ? sides : [0]) {
            const v = new T.Vector3(0, 0, a * half).applyQuaternion(q).add(p)
            points.push({ x: v.x, z: v.z })
          }
        }
        if (s && layers.forces)
          this.arrow(new T.Vector3(p.x, floor, p.z), new T.Vector3(0, s.load * 0.001, 0), 0xff9e33)
      }
      if (def.cat === 'thrust' && layers.forces) {
        axis.set(0, 1, 0)
        if (def.id === 'booster') axis.set(0, 0, -1)
        this.arrow(p, axis.applyQuaternion(q).multiplyScalar((s ? s.thrust : def.force) * 0.001), 0xff9e33)
      }
    }
    const outline = hull(points)
    outline.forEach((a, i) => {
      const b = outline[(i + 1) % outline.length]
      this.line(new T.Vector3(a.x, floor + 0.02, a.z), new T.Vector3(b.x, floor + 0.02, b.z), 0xffffff)
    })
  }
  finish() {
    this.mesh.visible = this.cursor > 0
    this.mesh.geometry.instanceCount = this.cursor / 2
    if (this.cursor) {
      this.mesh.geometry.attributes.instanceStart.needsUpdate = true
      this.mesh.geometry.attributes.instanceColorStart.needsUpdate = true
    }
  }
  dispose() {
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.removeFromParent()
  }
}
