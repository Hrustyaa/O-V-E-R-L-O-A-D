import * as T from 'three'

export type XYZ = [number, number, number]
export type Finish = [T.ColorRepresentation, number, number, number?]
export const PI = Math.PI,
  TAU = PI * 2,
  H = PI / 2
export const zero: XYZ = [0, 0, 0]
export const iron: Finish = [0x424854, 0.77, 0.46]
export const alloy: Finish = [0xa7b0b9, 0.84, 0.31]
export const steel: Finish = [0x697583, 0.73, 0.39]
export const edge: Finish = [0xd4d9df, 0.85, 0.25]
export const black: Finish = [0x1a1e25, 0.56, 0.47]
export const groove: Finish = [0x090c11, 0.18, 0.79]
export const rubber: Finish = [0x25272b, 0.12, 0.76]
export const orange: Finish = [0xff5d12, 0.31, 0.42]
export const white: Finish = [0xeeeade, 0.28, 0.37]
export const copper: Finish = [0xa95b29, 0.6, 0.39]
export const led: Finish = [0x60eaff, 0.25, 0.26, 2.4]
export const amber: Finish = [0xff5106, 0.25, 0.36, 2.1]
export const lamp: Finish = [0xd4f5ff, 0.15, 0.15, 3.2]
export function random(seed: number) {
  return () => (seed = (1664525 * seed + 1013904223) >>> 0) / 0x100000000
}

const unitBox = new T.BoxGeometry()
const unitPlane = new T.PlaneGeometry()
const cylCache = new Map<string, T.CylinderGeometry>()
const v = new T.Vector3(),
  n = new T.Vector3(),
  c = new T.Color(),
  m = new T.Matrix4(),
  nm = new T.Matrix3()
const q = new T.Quaternion(),
  eul = new T.Euler(),
  scale = new T.Vector3()

// A single indexed mesh per rigid visual island. PBR coefficients travel with each
// vertex, so fasteners, paint, rubber and illuminated inserts share one draw call.
export class Forge {
  private pos: number[] = []
  private attr: number[] = []
  private norm: number[] = []
  private col: number[] = []
  private uv: number[] = []
  private ix: number[] = []
  private parent = new T.Matrix4()

  constructor(public detail = true) {}
  nest(at: XYZ, rot: XYZ, draw: (f: Forge) => void) {
    const prev = this.parent
    this.parent = prev
      .clone()
      .multiply(new T.Matrix4().makeRotationFromEuler(eul.set(...rot)).setPosition(...at))
    draw(this)
    this.parent = prev
    return this
  }
  private offset(at: XYZ, rot: XYZ, size: XYZ) {
    m.compose(v.set(...at), q.setFromEuler(eul.set(...rot)), scale.set(...size)).premultiply(this.parent)
    nm.getNormalMatrix(m)
  }
  private push(g: T.BufferGeometry, finish: Finish, decal = -1) {
    const a = g.attributes,
      first = this.pos.length / 3
    const [color, metal, rough, emission = 0] = finish
    c.set(color)
    const shift = (first * 0.047) % 0.22
    for (let i = 0; i < a.position.count; i++) {
      v.fromBufferAttribute(a.position, i).applyMatrix4(m)
      n.fromBufferAttribute(a.normal, i).applyMatrix3(nm).normalize()
      this.pos.push(v.x, v.y, v.z)
      this.norm.push(n.x, n.y, n.z)
      this.attr.push(metal, rough, emission)
      this.col.push(c.r, c.g, c.b)
      const u = a.uv.getX(i),
        w = a.uv.getY(i)
      if (decal >= 0) {
        this.uv.push(
          ((decal % 4) + 0.01 + u * 0.98) * 0.25,
          (3 - Math.floor(decal / 4) + 0.02 + w * 0.96) * 0.0625,
        )
      } else {
        this.uv.push(0.055 + shift + u * 0.68, 0.29 + shift * 0.52 + w * 0.54)
      }
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.ix.push(first + g.index.getX(i))
    else for (let i = 0; i < a.position.count; i++) this.ix.push(first + i)
    return this
  }
  box(at: XYZ, size: XYZ, finish: Finish, rot: XYZ = zero) {
    this.offset(at, rot, size)
    return this.push(unitBox, finish)
  }
  decal(at: XYZ, width: number, height: number, index: number, rot: XYZ = [-H, 0, 0], color: Finish = white) {
    this.offset(at, rot, [width, height, 1])
    return this.push(unitPlane, color, index)
  }
  cyl(at: XYZ, radius: number, height: number, finish: Finish, rot: XYZ = zero, sides = 16, taper = 1) {
    const key = sides + ':' + taper
    if (!cylCache.has(key)) cylCache.set(key, new T.CylinderGeometry(taper, 1, 1, sides))
    this.offset(at, rot, [radius, height, radius])
    return this.push(cylCache.get(key)!, finish)
  }
  lathe(at: XYZ, profile: [number, number][], finish: Finish, rot: XYZ, sides = 24) {
    const geometry = new T.LatheGeometry(
      profile.map((p) => new T.Vector2(...p)),
      sides,
    )
    this.offset(at, rot, [1, 1, 1])
    this.push(geometry, finish)
    geometry.dispose()
    return this
  }
  // Plate with clipped corners and machined edge profile. Broad faces have
  // interior samples for plastic displacements, including on sloped wedges.
  plate(at: XYZ, size: XYZ, finish: Finish, cut = 0.05, rot: XYZ = zero, slope = 0, dense = false) {
    const [w, h, d] = size,
      a = w / 2,
      b = h / 2,
      z = d / 2
    const radius = Math.min(a * 0.76, z * 0.76, cut)
    const bevel = Math.min(radius * 0.42, b * 0.34, (1 - slope) * b * 0.7)
    const ring = (h0: number, inset: number, top: boolean) => {
      const x = a - inset,
        t = z - inset,
        r = radius - inset * 0.45
      return [
        [-x + r, -t],
        [-x, -t + r],
        [-x, t - r],
        [-x + r, t],
        [x - r, t],
        [x, t - r],
        [x, -t + r],
        [x - r, -t],
      ].map(([x, z0]) => {
        const y = top ? h0 - slope * h * (0.5 - z0 / d) : h0
        return new T.Vector3(x, y, z0)
      })
    }
    const rings = [
      ring(-b, bevel, false),
      ring(-b + bevel, 0, false),
      ring(b - bevel, 0, true),
      ring(b, bevel, true),
    ]
    this.offset(at, rot, [1, 1, 1])
    c.set(finish[0])
    const add = (
      a: T.Vector3,
      b: T.Vector3,
      d: T.Vector3,
      t: T.Vector3,
      nu: number,
      nv: number,
      shine = 1,
    ) => {
      const base = this.pos.length / 3
      const normal = b.clone().sub(a).cross(t.clone().sub(a)).applyMatrix3(nm).normalize()
      const u0 = new T.Vector3(),
        u1 = new T.Vector3()
      for (let j = 0; j <= nv; j++) {
        u0.lerpVectors(a, t, j / nv)
        u1.lerpVectors(b, d, j / nv)
        for (let i = 0; i <= nu; i++) {
          v.lerpVectors(u0, u1, i / nu).applyMatrix4(m)
          this.pos.push(v.x, v.y, v.z)
          this.attr.push(finish[1], finish[2] / shine, finish[3] || 0)
          this.norm.push(normal.x, normal.y, normal.z)
          this.col.push(c.r * shine, c.g * shine, c.b * shine)
          this.uv.push(0.04 + (i / nu) * 0.86, 0.29 + (j / nv) * 0.65)
          if (i < nu && j < nv) {
            const p = base + j * (nu + 1) + i
            this.ix.push(p, p + 1, p + nu + 1, p + nu + 1, p + 1, p + nu + 2)
          }
        }
      }
    }
    const div = (len: number) => (dense ? Math.max(1, Math.ceil(len / 0.078)) : 1)
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8,
        count = div(rings[1][i].distanceTo(rings[1][j]))
      for (let k = 0; k < 3; k++)
        add(
          rings[k][i],
          rings[k][j],
          rings[k + 1][j],
          rings[k + 1][i],
          count,
          k === 1 ? div(h) : 1,
          k === 1 ? 1 : 1.28,
        )
    }
    for (const k of [0, 3]) {
      const [a, b, c, d, e, f, g, h] = rings[k]
      for (const [p, r, s, t] of [
        [a, b, c, d],
        [a, d, e, h],
        [h, e, f, g],
      ]) {
        const du = div(p.distanceTo(r)),
          dv = div(p.distanceTo(t))
        if (k === 0) add(t, s, r, p, du, dv)
        else add(p, r, s, t, du, dv)
      }
    }
    return this
  }
  cable(points: XYZ[], radius: number, finish: Finish, steps = 12) {
    const path = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)))
    const geometry = new T.TubeGeometry(path, steps, radius, this.detail ? 7 : 4, false)
    this.offset(zero, zero, [1, 1, 1])
    this.push(geometry, finish)
    geometry.dispose()
    return this
  }
  bolt(at: XYZ, r = 0.024, rot: XYZ = zero) {
    if (!this.detail) return this
    return this.nest(at, rot, (f) => {
      f.cyl([0, 0.002, 0], r * 1.35, 0.007, groove, zero, 10)
      f.cyl([0, 0.009, 0], r, 0.012, alloy, zero, 6)
      f.cyl([0, 0.0155, 0], r * 0.51, 0.002, black, zero, 6)
    })
  }
  finish() {
    const g = new T.BufferGeometry()
    g.setIndex(this.ix)
    for (const [name, a] of Object.entries({
      position: this.pos,
      normal: this.norm,
      color: this.col,
      finish: this.attr,
      uv: this.uv,
    }))
      g.setAttribute(name, new T.Float32BufferAttribute(a, name === 'uv' ? 2 : 3))
    g.computeBoundingSphere()
    return g
  }
}
