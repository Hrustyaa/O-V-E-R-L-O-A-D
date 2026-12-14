import * as T from 'three'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import type { Dent, PartInstance, PartState, RobotBlueprint, RobotRuntime, V, Wear } from '../shared'
import { parts } from '../content'
import type { PosePart } from '../replay'
import { analyze, extent } from '../workshop/graph'
import type { Foot } from '../workshop/stability'
import { balance, staticBalance, stateOf, vectorScale, type VisionMode } from '../vision'
import { measurements } from '../sim/measurements'
import type { ImpactEvent } from '../shared'
import { H, TAU } from './fabrication'
import { machinePart, sides, bearing, paintFor } from './machines'
import { Materials } from './materials'
import { interpolate } from './foundry'
import { TrackMotion } from './track'
import { inspectionProfile, refineContacts, surfaceDents, type Inspection } from './inspection'
import { mobile, wheels } from '../sim/shapes'

export interface GarageOptions {
  inspection?: Inspection
  catalog?: boolean
  mounts?: { p: V; axis: V; active: boolean }[]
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
const axleX = new T.Vector3(1, 0, 0),
  axleY = new T.Vector3(0, 1, 0)

// The six-tick recorder can sample more than half a turn apart. Infer only
// the missing *whole turns* from measured angular velocity; the actual angles
// and world-space poses of both endpoints stay authoritative.
function travel(p: PosePart, old: PartState, span: number) {
  const delta = p.angle - old.angle
  const expected = ((old.rpm + (p.nextRpm ?? p.rpm)) * span * Math.PI) / 60
  return delta + TAU * Math.round((expected - delta) / TAU)
}
// A linear change of measured RPM is a quadratic change of phase. Bound
// the slope so a sparse sample around a hit cannot invent an extra reversal.
function phase(p: PosePart, old: PartState, span: number, advance: number, t: number) {
  const limit = Math.abs(advance)
  const slope = ((old.rpm - (p.nextRpm ?? p.rpm)) * span * Math.PI) / 60
  return t * (advance + (1 - t) * T.MathUtils.clamp(slope, -limit, limit))
}
const p3 = (v: V) => new T.Vector3(...v)
const tmp = new T.Vector3(),
  impact = new T.Vector3(),
  direction = new T.Vector3(),
  offset = new T.Vector3()

// The pristine positions and colours are retained so seeking a replay backward
// rebuilds the exact geometry at that tick without accumulating rounding drift.
export function indent(geometry: T.BufferGeometry, dents: Dent[], scale: number, review = false) {
  const { position, color, normal } = geometry.attributes
  const orig = geometry.userData
  const finish = review ? geometry.attributes.finish : undefined
  if (finish) {
    orig.finish ??= finish.array.slice()
    finish.array.set(orig.finish)
    finish.needsUpdate = true
  }
  if (!orig.pos) {
    orig.pos = position.array.slice()
    orig.col = color?.array.slice()
    orig.norm = normal?.array.slice()
  }
  position.array.set(orig.pos)
  color?.array.set(orig.col)
  normal?.array.set(orig.norm)
  for (const { p, n, depth, radius } of dents) {
    impact.fromArray(p)
    direction.fromArray(n).normalize()
    const r = Math.max(0.08, radius),
      r2 = r * r
    for (let i = 0; i < position.count; i++) {
      if (review) tmp.fromArray(orig.pos, i * 3)
      else tmp.fromBufferAttribute(position, i)
      tmp.sub(impact)
      const d2 = tmp.lengthSq()
      if (d2 >= r2) continue
      const x = Math.sqrt(d2 / r2),
        w = 1 - x * x * (3 - 2 * x)
      const wrinkle = Math.sin(tmp.x * 54 + tmp.z * 72 + tmp.y * 37) * Math.sin(x * Math.PI) * 0.084
      // The inspection surface resolves the compressed edge around the hit.
      // Keep the measured central depth and the same displacement bound.
      const dent = review
        ? depth * inspectionProfile(x, wrinkle)
        : Math.min(depth, scale * 0.35) * (w + wrinkle)
      tmp.fromBufferAttribute(position, i).addScaledVector(direction, dent)
      offset.fromArray(orig.pos, i * 3)
      tmp
        .sub(offset)
        .clampLength(0, scale * 0.36)
        .add(offset)
      position.setXYZ(i, tmp.x, tmp.y, tmp.z)
      if (review) {
        if (finish) finish.setY(i, Math.min(1, finish.getY(i) + w * 0.14))
        continue
      }
      if (!color) continue // X-Ray creases use the same displacement as their panel.
      const grey = 0.032 + 0.28 * Math.abs(Math.sin(tmp.z * 147 + tmp.x * 71))
      const intensity = Math.min(1, (depth / 0.09) * w * 1.65)
      for (let ch = 0; ch < 3; ch++) {
        const j = i * 3 + ch
        color.array[j] = color.array[j] * (1 - intensity) + grey * intensity
      }
    }
  }
  position.needsUpdate = true
  if (color) color.needsUpdate = true
  if (normal) {
    if (dents.length) {
      geometry.computeVertexNormals()
      // Preserve authored smooth shading on undamaged fittings.
      if (review)
        for (let i = 0; i < normal.count; i++) {
          const j = i * 3
          if (
            position.getX(i) === orig.pos[j] &&
            position.getY(i) === orig.pos[j + 1] &&
            position.getZ(i) === orig.pos[j + 2]
          )
            normal.setXYZ(i, orig.norm[j], orig.norm[j + 1], orig.norm[j + 2])
        }
    } else normal.needsUpdate = true
  }
  geometry.computeBoundingSphere()
  geometry.computeBoundingBox()
}

const pristine: Dent[] = []
// Snapshots may reuse individual dents or deserialize equivalent values.
function sameDents(a: Dent[], b: Dent[]) {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    const x = a[i],
      y = b[i]
    if (x === y) continue
    if (x.depth !== y.depth || x.radius !== y.radius) return false
    for (let j = 0; j < 3; j++) if (x.p[j] !== y.p[j] || x.n[j] !== y.n[j]) return false
  }
  return true
}

class Piece {
  root = new T.Group()
  meshes: T.Mesh[] = []
  track?: TrackMotion
  detached = false
  private dents = pristine
  mount?: T.Mesh
  contour?: T.LineSegments<T.EdgesGeometry, T.LineBasicMaterial>
  private secondJaw?: Piece['contour']
  constructor(
    public key: string,
    public data: PartInstance,
    color: string,
    private mats: Materials,
    detail: boolean,
    animated: boolean,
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
      const mesh = new T.Mesh(machinePart(data, color, detail, hand, animated), mats.base)
      mesh.receiveShadow = mesh.castShadow = true
      mesh.userData.part = data.id
      mesh.userData.hand = hand
      const size = parts[data.type].size
      if (jaw) mesh.position.set(hand * size[0] * 0.42, 0, size[2] * 0.45)
      this.root.add(mesh)
      this.meshes.push(mesh)
    }
    if (animated && parts[data.type].cat === 'track') {
      this.track = new TrackMotion(data, paintFor(data, color), detail, mats.base)
      for (const mesh of [this.track.rollers, this.track.shoes]) {
        mesh.userData.part = data.id
        mesh.receiveShadow = true
        this.root.add(mesh)
        this.meshes.push(mesh)
      }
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
  // Only called for a fresh inspection piece, never during a live frame.
  inspect(isolated: boolean) {
    const wear = this.data.wear
    if (!wear) return
    this.dents = wear.dents
    for (const mesh of this.meshes) {
      const g = mesh.geometry
      const hits = surfaceDents(mesh, wear.dents)
      if (!hits.length) continue
      refineContacts(g, hits, isolated)
      indent(g, hits, Math.min(...parts[this.data.type].size), true)
    }
  }
  // Keep manufactured seams stable through deformations and reverse replay.
  // Rebuilding EdgesGeometry hashes every triangle, even for a single local dent.
  prepareContour() {
    if (this.meshes[0].userData.hand) {
      // The two gripper meshes have independent Rapier poses and pivots.
      const lineFor = (mesh: T.Mesh) => {
        const line = new T.LineSegments(new T.EdgesGeometry(mesh.geometry, 37), this.mats.outline)
        line.renderOrder = 3
        line.visible = false
        mesh.add(line)
        return line
      }
      this.contour = lineFor(this.meshes[0])
      this.secondJaw = lineFor(this.meshes[1])
      return
    }
    const g = this.meshes[0].geometry
    const original = g.userData.pos
    const source = original
      ? new T.BufferGeometry().setIndex(g.index).setAttribute('position', new T.BufferAttribute(original, 3))
      : g
    const line = new T.LineSegments(new T.EdgesGeometry(source, 37), this.mats.outline)
    if (this.dents.length) indent(line.geometry, this.dents, Math.min(...parts[this.data.type].size))
    line.renderOrder = 3
    line.visible = false
    this.root.add(line)
    this.contour = line
  }
  private surface(
    wear: Wear | undefined,
    xray: boolean,
    selected: boolean,
    hot: boolean,
    ghost?: boolean,
    garage = false,
  ) {
    const m = this.mats
    if (ghost !== undefined) return ghost ? m.error : m.ghost
    if (garage && wear?.detached) return m.error
    const failed = wear && (wear.hp < 0.15 || wear.function <= 0)
    if (xray && !wear?.detached) {
      if (selected) return m.xraySelection
      if (failed) return m.xrayFault
      switch (parts[this.data.type].cat) {
        case 'armor':
        case 'frame':
        case 'wheel':
        case 'track':
          return m.xray
        case 'core':
          return m.xrayCore
        case 'battery':
          return m.xrayCell
        case 'motor':
        case 'thrust':
        case 'joint':
          return m.xrayDrive
        default:
          return m.xrayTool
      }
    }
    if (selected && !wear?.detached) return m.selected
    return failed ? m.worn : hot ? m.hot : m.base
  }
  skin(
    wear: Wear | undefined,
    xray: boolean,
    selected: boolean,
    hot = false,
    ghost?: boolean,
    garage = false,
    angle = 0,
    diagnostic?: T.Material,
  ) {
    const { size } = parts[this.data.type]
    const m = this.mats
    this.detached = !!wear?.detached
    const mat = diagnostic ?? this.surface(wear, xray, selected, hot, ghost, garage)
    const dents = wear?.dents ?? pristine
    const changed = !sameDents(this.dents, dents)
    for (const mesh of this.meshes) {
      if (changed && !mesh.userData.hand && !(mesh instanceof T.InstancedMesh))
        indent(mesh.geometry, dents, Math.min(...size))
      mesh.material = mat
      mesh.castShadow = !mat.transparent
      mesh.renderOrder =
        mat === m.xray ? 1 : mat === m.xrayCore || mat === m.xrayCell ? 3 : mat.transparent ? 2 : 0
      if (mesh.userData.hand) mesh.rotation.y = mesh.userData.hand * angle
    }
    if (changed) {
      this.dents = dents.length ? dents.slice() : pristine
      if (this.contour && !this.secondJaw) indent(this.contour.geometry, dents, Math.min(...size))
    }
    const outlined =
      mat === m.xray ||
      mat === m.xrayTool ||
      mat === m.ghost ||
      mat === m.error ||
      (selected && !this.detached)
    if (outlined && !this.contour) this.prepareContour()
    if (this.contour) this.contour.visible = outlined
    if (this.secondJaw) this.secondJaw.visible = outlined
    if (this.mount) {
      this.mount.material = mat
      this.mount.castShadow = !mat.transparent
      this.mount.renderOrder = this.meshes[0].renderOrder
    }
  }
  dispose() {
    this.contour?.geometry.dispose()
    this.secondJaw?.geometry.dispose()
    this.mount?.removeFromParent()
    this.mount?.geometry.dispose()
    this.root.removeFromParent()
    for (const mesh of this.meshes) {
      if (mesh instanceof T.InstancedMesh) mesh.dispose()
      mesh.geometry.dispose()
    }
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
  support?: ReturnType<typeof staticBalance>
  garage: GarageOptions = {}
  constructor(
    public bp: RobotBlueprint,
    private mats: Materials,
    detail: boolean,
    private animated = false,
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
    const inspection = this.garage.inspection
    for (const p of list) {
      const refine = inspection && p.wear?.dents.length && !this.garage.hidden?.includes(p.id)
      const k = [
        p.type,
        p.color || this.bp.color,
        p.finish,
        p.decal,
        p.p[2] < 0 && parts[p.type].cat === 'armor',
        detail,
        refine ? (list.length === 1 ? 'part' : 'assembly') : '',
      ].join('.')
      let obj = map.get(p.id)
      if (
        !obj ||
        obj.key !== k ||
        (refine && !sameDents(obj.data.wear?.dents ?? pristine, p.wear?.dents ?? pristine))
      ) {
        obj?.dispose()
        obj = new Piece(k, p, this.bp.color, this.mats, detail, this.animated)
        if (refine) obj.inspect(list.length === 1)
        map.set(p.id, obj)
        this.root.add(obj.root)
        if (obj.mount && map === this.pieces) this.root.add(obj.mount)
      }
      obj.edit(p)
      // Compare the actual offset of bent fixed mounts in chassis coordinates.
      // The bench centres loose fragments and ignores drive/suspension motion.
      if (
        inspection &&
        list.length > 1 &&
        p.wear?.dents.length &&
        !p.wear.detached &&
        !mobile.has(p.type) &&
        !wheels.has(p.type)
      ) {
        const { frame } = inspection
        const saved = frame.parts.find((part) => part.id === p.id)
        if (saved)
          obj.root.position
            .fromArray(saved.p)
            .sub(tmp.fromArray(frame.p))
            .applyQuaternion(localQ.fromArray(frame.q).invert())
      }
    }
  }
  rebuild(bp: RobotBlueprint, options: GarageOptions, detail = true) {
    this.bp = bp
    this.garage = options
    this.support = options.vision ? staticBalance(analyze(bp)) : undefined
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
      obj.skin(
        obj.data.wear,
        xray,
        !!this.garage.selected?.includes(id),
        false,
        undefined,
        true,
        0,
        this.garage.inspection ? this.mats.base : undefined,
      )
      if (id === 'pack' && this.bp.id === 'box' && (this.garage.opening ?? 0) > 0.32)
        obj.meshes[0].material = this.mats.hot
    }
  }
  prepareNextContour() {
    for (const piece of this.pieces.values()) {
      if (
        piece.contour ||
        !['armor', 'frame', 'wheel', 'track', 'rotor', 'weapon', 'special'].includes(
          parts[piece.data.type].cat,
        )
      )
        continue
      piece.prepareContour()
      return
    }
  }
  update(
    robot: RobotRuntime,
    prev: RobotRuntime | undefined,
    t: number,
    xray: boolean,
    selected?: string,
    span = 0,
  ) {
    for (let i = 0; i < robot.parts.length; i++) {
      const p: PosePart = robot.parts[i],
        piece = this.pieces.get(p.id)
      if (!piece) continue
      const previous = prev?.parts[i]
      const old = previous?.id === p.id && previous.detached === p.detached ? previous : undefined
      interpolate(piece.root, p, old, t)
      // Component.frame includes virtual wheel spin even once the hub belongs
      // to a free fragment. Remove that frozen local offset, never spin twice.
      const kind = parts[piece.data.type].cat
      const blending = !p.detached && old && old !== p && t < 1
      if (p.detached && kind === 'wheel') piece.root.rotateX(-p.angle)
      if (piece.track) {
        const angle = blending ? old.angle + phase(p, old, span, travel(p, old, span), t) : p.angle
        piece.track.pose(angle)
      } else if (blending && span > 1 / 60 && (kind === 'wheel' || kind === 'rotor')) {
        // Remove local spin before interpolating the mount to avoid shortest-
        // path slerp reversing a fast wheel/rotor on sparse replay or network keys.
        const axis = piece.data.type === 'horizontal' ? axleY : axleX
        const advance = travel(p, old, span)
        piece.root.quaternion
          .fromArray(p.q)
          .multiply(localQ.setFromAxisAngle(axis, -advance))
          .slerp(localQ.fromArray(old.q), 1 - t)
          .multiply(localQ.setFromAxisAngle(axis, phase(p, old, span, advance, t)))
      }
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
      piece.skin(p, xray, p.id === selected, p.temp > 88, undefined, false, p.angle)
      if (p.jaws) {
        // The visual pivots are local to a virtual base. Convert both independent
        // world-space joint poses, including free fragments, back to that frame.
        localQ.copy(piece.root.quaternion).invert()
        for (let j = 0; j < 2; j++) {
          const jaw = piece.meshes[j]
          interpolate(jaw, p.jaws[j], old?.jaws?.[j], t)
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
  root = new T.Group()
  private pos = new T.BufferAttribute(new Float32Array(8192 * 3), 3).setUsage(T.DynamicDrawUsage)
  private colors = new T.BufferAttribute(new Float32Array(8192 * 3), 3).setUsage(T.DynamicDrawUsage)
  mesh = new LineSegments2(
    new LineSegmentsGeometry()
      .setPositions(this.pos.array as Float32Array)
      .setColors(this.colors.array as Float32Array),
    new LineMaterial({
      vertexColors: true,
      linewidth: 2.7,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      opacity: 0.98,
      toneMapped: false,
    }),
  )
  private fillPoints = new T.BufferAttribute(new Float32Array(1536 * 3), 3).setUsage(T.DynamicDrawUsage)
  private surface = new T.Mesh(
    new T.BufferGeometry().setAttribute('position', this.fillPoints),
    new T.MeshBasicMaterial({
      transparent: true,
      opacity: 0.16,
      depthTest: false,
      depthWrite: false,
      side: T.DoubleSide,
      toneMapped: false,
    }),
  )
  private badge = new T.Sprite(
    new T.SpriteMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      sizeAttenuation: false,
    }),
  )
  private label = ''
  private cursor = 0
  private color = new T.Color()
  private right = new T.Vector3()
  private up = new T.Vector3()
  private facing = new T.Vector3()
  private a = new T.Vector3()
  private b = new T.Vector3()
  private cap = new T.Vector3()
  private from = new T.Vector3()
  private to = new T.Vector3()
  private normal = new T.Vector3()
  constructor() {
    this.surface.renderOrder = 9
    this.mesh.renderOrder = 10
    this.badge.renderOrder = 11
    this.surface.frustumCulled = this.mesh.frustumCulled = this.badge.frustumCulled = false
    this.root.add(this.surface, this.mesh, this.badge)
    this.reset()
    this.finish()
  }
  // Exercise the real renderer with empty draw ranges during countdown.
  prepare(index: number) {
    if (index === 0) this.mesh.visible = true
    else if (index === 1) {
      this.surface.geometry.setDrawRange(0, 0)
      this.surface.visible = true
    } else if (index === 2) {
      this.badge.scale.set(0, 0, 1)
      this.marker(tmp.setScalar(0))
    } else return false
    this.root.visible = true
    return true
  }
  private marker(p: T.Vector3) {
    const label = document.documentElement.lang === 'ru' ? 'ЦМ' : 'COM'
    if (label !== this.label) {
      const canvas = document.createElement('canvas')
      canvas.width = 240
      canvas.height = 156
      const ctx = canvas.getContext('2d')!
      ctx.beginPath()
      ctx.arc(50, 105, 31, 0, TAU)
      ctx.fillStyle = '#0a1421e6'
      ctx.fill()
      ctx.lineWidth = 7
      ctx.strokeStyle = '#ffe36b'
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(50, 105, 10, 0, TAU)
      ctx.fillStyle = '#fff8b7'
      ctx.fill()
      ctx.beginPath()
      ctx.moveTo(74, 83)
      ctx.lineTo(105, 52)
      ctx.lineTo(221, 52)
      ctx.lineWidth = 5
      ctx.stroke()
      ctx.fillStyle = '#ffe36b'
      ctx.fillRect(101, 6, 126, 50)
      ctx.fillStyle = '#0b1319'
      ctx.font = '900 39px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(label, 164, 45)
      const map = new T.CanvasTexture(canvas)
      map.colorSpace = T.SRGBColorSpace
      this.badge.material.map?.dispose()
      this.badge.material.map = map
      this.badge.material.needsUpdate = true
      this.badge.center.set(50 / 240, 1 - 105 / 156)
      this.label = label
    }
    this.badge.position.copy(p)
    this.badge.visible = true
  }
  private line(a: T.Vector3, b: T.Vector3, col: number) {
    if (this.cursor + 2 > this.pos.count || a.distanceToSquared(b) < 1e-10) return
    const c = this.color.setHex(col)
    this.pos.setXYZ(this.cursor, a.x, a.y, a.z)
    this.colors.setXYZ(this.cursor++, c.r, c.g, c.b)
    this.pos.setXYZ(this.cursor, b.x, b.y, b.z)
    this.colors.setXYZ(this.cursor++, c.r, c.g, c.b)
  }
  // Keep arrowheads in a plane facing the camera. Shafts remain in world axes.
  private arrow(origin: V, force: V, component: number, col: number) {
    const v = direction.fromArray(force).multiplyScalar(component)
    const length = Math.min(vectorScale.max, v.length())
    if (length < 0.012) return
    v.normalize()
    const start = this.from.fromArray(origin),
      end = this.to.copy(start).addScaledVector(v, length)
    this.line(start, end, col)
    const head = Math.min(0.19, length * 0.37)
    this.normal
      .crossVectors(this.facing, v)
      .normalize()
      .multiplyScalar(head * 0.55)
    this.cap.copy(end).addScaledVector(v, -head)
    this.line(end, this.a.copy(this.cap).add(this.normal), col)
    this.line(end, this.b.copy(this.cap).sub(this.normal), col)
  }
  private ring(p: T.Vector3, r: number, col: number, segments = 14) {
    for (let i = 0; i < segments; i++) {
      const a = (i * TAU) / segments,
        b = ((i + 1) * TAU) / segments
      this.line(
        this.a
          .copy(p)
          .addScaledVector(this.right, r * Math.cos(a))
          .addScaledVector(this.up, r * Math.sin(a)),
        this.b
          .copy(p)
          .addScaledVector(this.right, r * Math.cos(b))
          .addScaledVector(this.up, r * Math.sin(b)),
        col,
      )
    }
  }
  private cross(p: T.Vector3, r: number, col: number) {
    for (const k of sides)
      this.line(
        this.a
          .copy(p)
          .addScaledVector(this.right, r)
          .addScaledVector(this.up, k * r),
        this.b
          .copy(p)
          .addScaledVector(this.right, -r)
          .addScaledVector(this.up, -k * r),
        col,
      )
  }
  private support(poly: Foot[], plane: number, com: T.Vector3, col: number) {
    const y = plane + 0.01
    if (poly.length >= 3) {
      let cursor = 0
      for (let i = 1; i < poly.length - 1 && cursor + 3 <= this.fillPoints.count; i++) {
        for (const p of [poly[0], poly[i], poly[i + 1]]) this.fillPoints.setXYZ(cursor++, p.x, y, p.z)
      }
      this.fillPoints.needsUpdate = true
      this.surface.geometry.setDrawRange(0, cursor)
      this.surface.material.color.setHex(col)
      this.surface.visible = true
    }
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i],
        b = poly[(i + 1) % poly.length]
      this.line(this.a.set(a.x, y, a.z), this.b.set(b.x, y, b.z), col)
    }
    if (!poly.length) return
    const h = com.y - y,
      n = Math.min(32, Math.max(3, Math.round(Math.abs(h) / 0.09)))
    for (let i = 0; i < n; i++) {
      this.line(
        this.a.set(com.x, y + (h * i) / n, com.z),
        this.b.set(com.x, y + (h * (i + 0.55)) / n, com.z),
        0xffee9b,
      )
    }
    this.line(this.a.set(com.x - 0.09, y, com.z), this.b.set(com.x + 0.09, y, com.z), 0xffe36b)
    this.line(this.a.set(com.x, y, com.z - 0.09), this.b.set(com.x, y, com.z + 0.09), 0xffe36b)
  }
  reset() {
    this.cursor = 0
    this.surface.visible = this.badge.visible = false
  }
  rig(
    rig: Rig,
    state: RobotRuntime | undefined,
    mode: VisionMode | undefined,
    xray: boolean,
    camera: T.PerspectiveCamera,
    height: number,
    layers: { velocity: boolean; forces: boolean; impacts: boolean },
    selected?: string,
    hit?: ImpactEvent,
  ) {
    const mounts = state ? undefined : rig.garage.mounts
    if (!xray && !mode && !mounts?.length) return
    this.right.setFromMatrixColumn(camera.matrixWorld, 0)
    this.up.setFromMatrixColumn(camera.matrixWorld, 1)
    this.facing.setFromMatrixColumn(camera.matrixWorld, 2)
    if (mounts?.length) {
      const scale = Math.max(
        0.022,
        (camera.position.distanceTo(rig.center) * Math.tan((camera.fov * Math.PI) / 360) * 13) / height,
      )
      for (const m of mounts) {
        const p = this.from.fromArray(m.p)
        if (m.active) {
          this.ring(p, scale * 1.42, 0x84ffb5)
          this.cross(p, scale * 0.69, 0xffffff)
          this.arrow(m.p, m.axis, 0.49, 0x84ffb5)
        } else this.ring(p, scale, 0x81dfff, 4)
      }
    }
    if (!xray && !mode) return
    const { com } = rig
    if (xray || mode === 'damage') {
      const links = (state ? state.connections : rig.bp.connections) ?? []
      for (const link of links) {
        const a = rig.pieces.get(link.a),
          b = rig.pieces.get(link.b)
        if (!a?.root.visible || !b?.root.visible || !Number.isFinite(link.health)) continue
        if (link.health <= 0) {
          // A failed link no longer joins parts that can be metres apart.
          const location = this.from.fromArray(link.p)
          if (state) location.applyQuaternion(localQ.fromArray(state.q)).add(tmp.fromArray(state.p))
          this.cross(location, 0.069, 0xff4536)
        } else if (!a.detached && !b.detached)
          this.line(a.root.position, b.root.position, link.health > 0.6 ? 0x55e9b7 : 0xffb333)
      }
    }
    if (mode === 'balance') {
      if (state) {
        const read = balance(rig.bp, state)
        if (read.plane !== undefined)
          this.support(read.hull, read.plane, com, read.estimated ? 0xbdcfde : 0x55f0bd)
        for (const { p, load } of read.points) {
          const ratio = load / read.total
          this.ring(
            this.from.fromArray(p),
            0.055 + 0.11 * Math.sqrt(ratio),
            ratio > 0.33 ? 0xf7edff : 0xc790ff,
          )
        }
      } else if (rig.support) {
        this.support(rig.support.hull, rig.floor, com, 0xa1deda)
      }
      if (state ? state.mass > 0 : rig.support?.mass) {
        const size = 2 * Math.tan((camera.fov * Math.PI) / 360) * T.MathUtils.clamp(86 / height, 0.08, 0.15)
        this.badge.scale.set(size, size * 0.65, 1)
        this.marker(com)
      }
    }
    if (mode === 'forces' && state) {
      if (layers.velocity) this.arrow(state.com, state.v, 1 / vectorScale.velocity, 0x47eaff)
      if (layers.forces) {
        for (const s of state.parts) {
          for (const sample of measurements(s) ?? []) {
            if (sample.reaction) {
              this.arrow(sample.p, sample.reaction, 1 / vectorScale.forces, 0xffbf46)
              const tangent = tmp.fromArray(sample.force).sub(offset.fromArray(sample.reaction))
              this.arrow(sample.p, tangent.toArray(), 1 / vectorScale.forces, 0xff8a36)
            } else this.arrow(sample.p, sample.force, 1 / vectorScale.forces, 0xffbf46)
          }
        }
      }
      if (hit && layers.impacts) {
        this.ring(this.from.fromArray(hit.p), 0.125, 0xff5731)
        // The raw pair normal of a contact is not oriented to the recipient.
        if (hit.kind === 'impact') this.arrow(hit.p, hit.n, hit.impulse / vectorScale.impacts, 0xff5731)
      }
    }
    if (state) {
      for (const s of state.parts) {
        if (mode !== 'damage' && s.id !== selected) continue
        const obj = rig.pieces.get(s.id)
        if (!obj?.root.visible) continue
        const p = obj.root.position
        if (s.id === selected) this.ring(p, 0.19, 0xffffff, 4)
        if (mode !== 'damage') continue
        const health = stateOf(s)
        if (health === 'detached' || health === 'failed') this.cross(p, 0.122, 0xff4230)
        else if (health === 'critical' || health === 'worn')
          this.ring(p, 0.105, health === 'critical' ? 0xff4a20 : 0xffb544, 6)
      }
    }
  }
  finish() {
    this.mesh.visible = this.cursor > 0
    this.root.visible = this.mesh.visible || this.surface.visible || this.badge.visible
    this.mesh.geometry.instanceCount = this.cursor / 2
    if (this.cursor) {
      this.mesh.geometry.attributes.instanceStart.needsUpdate = true
      this.mesh.geometry.attributes.instanceColorStart.needsUpdate = true
    }
  }
  dispose() {
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.surface.geometry.dispose()
    this.surface.material.dispose()
    this.badge.material.map?.dispose()
    this.badge.material.dispose()
    this.root.clear()
    this.root.removeFromParent()
  }
}
