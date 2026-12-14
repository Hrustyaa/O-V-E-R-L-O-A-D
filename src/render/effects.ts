import * as T from 'three'
import type { ImpactEvent, ReplayFrame, V } from '../shared'
import { classifyImpact, presentationEvents } from '../impactPresentation'
import { parts } from '../content'
import type { Rig } from './rig'
import { paintTexture } from './materials'
import { H, random, TAU } from './fabrication'

const MAX = 768
const v = new T.Vector3(),
  u = new T.Vector3(),
  dir = new T.Vector3(),
  Y = new T.Vector3(0, 1, 0)
const q = new T.Quaternion(),
  obj = new T.Object3D(),
  color = new T.Color()
interface Particle {
  p: T.Vector3
  v: T.Vector3
  birth: number
  life: number
  kind: 'spark' | 'chip' | 'smoke' | 'jet' | 'glint'
  scale: number
}
const disc = () => {
  return paintTexture(96, 96, (c) => {
    const g = c.createRadialGradient(48, 48, 0, 48, 48, 48)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.16, 'rgba(255,255,255,.58)')
    g.addColorStop(0.47, 'rgba(255,255,255,.17)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    c.fillStyle = g
    c.fillRect(0, 0, 96, 96)
  })
}
function batch(g: T.BufferGeometry, m: T.Material, max = MAX) {
  const b = new T.InstancedMesh(g, m, max)
  b.instanceMatrix.setUsage(T.DynamicDrawUsage)
  b.count = 0
  b.frustumCulled = false
  return b
}
function stamp(batch: T.InstancedMesh, c?: T.Color) {
  if (batch.count >= batch.instanceMatrix.count) return
  obj.updateMatrix()
  if (c) batch.setColorAt(batch.count, c)
  batch.setMatrixAt(batch.count++, obj.matrix)
}
const maxMarks = 384

// All visual fragments have bounded lifetime and share fixed-size GPU buffers.
// Simulation snapshots remain the sole source of large detached assemblies.
export class Effects {
  root = new T.Group()
  private glow = disc()
  private marks = batch(
    new T.PlaneGeometry(),
    new T.MeshBasicMaterial({
      color: 0x100f0d,
      depthWrite: false,
      transparent: true,
      opacity: 0.28,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
    maxMarks,
  )
  private marksCursor = 0
  private sparks = batch(
    new T.BoxGeometry(),
    new T.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      blending: T.AdditiveBlending,
    }),
  )
  private chips = batch(
    new T.BoxGeometry(),
    new T.MeshStandardMaterial({ color: 0x847c72, metalness: 0.78, roughness: 0.39 }),
  )
  private smoke = batch(
    new T.PlaneGeometry(),
    new T.MeshBasicMaterial({
      color: 0x48443e,
      map: this.glow,
      depthWrite: false,
      transparent: true,
      opacity: 0.48,
    }),
  )
  private lights = batch(
    new T.PlaneGeometry(),
    new T.MeshBasicMaterial({
      map: this.glow,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      blending: T.AdditiveBlending,
    }),
    MAX * 2,
  )
  private field = batch(
    new T.RingGeometry(0.968, 1, 56),
    new T.MeshBasicMaterial({
      color: 0x84e7ff,
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      opacity: 0.41,
      blending: T.AdditiveBlending,
    }),
    72,
  )
  private all = [this.sparks, this.chips, this.smoke, this.lights, this.field]
  private pool: Particle[] = Array.from({ length: MAX }, () => ({
    p: new T.Vector3(),
    v: new T.Vector3(),
    kind: 'spark',
    birth: -1,
    life: 0,
    scale: 0,
  }))
  private cursor = 0
  private tick = -1
  private traces = new Map<string, T.Vector3>()
  private random = random(83)
  private flash = new T.PointLight(0xff8e3d, 0, 4)
  private flashTick = -10
  private intensity = 0
  contacts: ImpactEvent[] = []
  constructor() {
    // The very first colour changes Three's shader variant. Allocate it before
    // rendering an empty batch so the first actual spark uses the same program.
    for (const b of [this.sparks, this.smoke, this.lights]) {
      b.setColorAt(0, color)
      b.instanceColor!.setUsage(T.DynamicDrawUsage)
    }
    this.root.add(...this.all, this.marks, this.flash)
  }
  prepare(index: number) {
    const b = this.all[index]
    if (b) b.visible = true
    return this.all.length
  }
  private mark(x: number, z: number, w: number, d: number, yaw: number) {
    obj.position.set(x, 0.006, z)
    obj.rotation.set(-H, yaw, 0, 'YXZ')
    obj.scale.set(w, d, 1)
    obj.updateMatrix()
    this.marks.setMatrixAt(this.marksCursor, obj.matrix)
    this.marksCursor = (this.marksCursor + 1) % maxMarks
    this.marks.count = Math.min(maxMarks, this.marks.count + 1)
    this.marks.instanceMatrix.needsUpdate = true
  }
  private emit(kind: Particle['kind'], p: V, velocity: T.Vector3, life: number, scale: number) {
    const a = this.pool[this.cursor]
    this.cursor = (this.cursor + 1) % MAX
    a.kind = kind
    a.p.fromArray(p)
    a.v.copy(velocity)
    a.life = life
    a.birth = this.tick
    a.scale = scale
  }
  private impact(e: ImpactEvent, quality: number, flashes: boolean, budget: number) {
    const { band, critical } = classifyImpact(e)
    const scrape = e.kind === 'wear' || e.kind === 'crush'
    if (!band && !critical && !scrape) return 0
    const strength = Math.min(1, Math.sqrt(Math.max(e.impulse, 0) / 1700))
    const k = critical
      ? 0.46
      : scrape
        ? 0.09
        : band === 'heavy'
          ? 0.5 + 0.5 * strength
          : band === 'medium'
            ? 0.23 + 0.46 * strength
            : 0.12
    const count = Math.min(
      budget,
      Math.ceil(
        (quality + 1) *
          (scrape
            ? 1.1
            : critical
              ? 3
              : band === 'heavy'
                ? 10 + 10 * strength
                : band === 'medium'
                  ? 4 + 7 * strength
                  : 1),
      ),
    )
    // Same event produces the same spray independent of other particles on screen.
    const r = random(e.tick * 3571 + e.robot * 79 + e.id.length + Math.round(e.impulse * 7))
    dir.fromArray(e.n).normalize()
    for (let i = 0; i < count; i++) {
      // The fan escapes to both sides of the contact plane. A vertical normal
      // has no privileged horizontal axis, as in a landing.
      const lateral = (i % 2 === 0 ? 1 : -1) * (0.42 + r() * 0.85)
      // Fan hot flecks mostly along the tangent. Solid chips retain a
      // stronger normal component on separation. No camera-relative spray.
      v.set(r() - 0.5, 0.2 + r() * 0.76, r() - 0.5)
      if (!critical && Math.abs(dir.y) < 0.82) {
        v.x += dir.z * lateral
        v.z -= dir.x * lateral
        v.addScaledVector(dir, 0.23 * lateral)
      } else v.addScaledVector(dir, lateral)
      v.y = Math.abs(v.y) * 0.63 + 0.08
      v.normalize().multiplyScalar(1.1 + r() * (2.6 + k * 9.5))
      const chip = critical && i % 5 === 0
      this.emit(
        chip ? 'chip' : 'spark',
        e.p,
        v,
        0.09 + r() * (chip ? 0.64 : 0.19 + k * 0.19),
        0.4 + 0.48 * k + 0.39 * r(),
      )
    }
    if (band === 'heavy' || band === 'medium') {
      if (e.p[1] < 0.46) this.mark(e.p[0], e.p[2], k * 0.34, k * 0.78, r() * TAU)
      if (flashes && this.tick - this.flashTick >= 4) {
        this.emit('glint', e.p, v.set(0, 0.22, 0), 0.105, k * 1.93)
        if (quality >= 1) this.flash.position.fromArray(e.p).y += 0.23
        this.flashTick = this.tick
        this.intensity = quality >= 1 ? k : 0
      }
    }
    return count
  }
  private halo(p: T.Vector3, size: number, c: T.Color, camera: T.Camera) {
    obj.position.copy(p)
    obj.quaternion.copy(camera.quaternion)
    obj.scale.setScalar(size)
    stamp(this.lights, c)
  }
  private magnet(p: V, r: number) {
    obj.position.fromArray(p)
    obj.rotation.set(-H, 0, 0)
    for (let i = 0; i < 3; i++) {
      const a = (this.tick / 60 + i / 3) % 1
      obj.position.y = p[1] + 0.11 + a * 0.2
      obj.scale.setScalar((0.67 + a * 0.96) * r)
      stamp(this.field)
    }
  }
  private collect(frame: ReplayFrame, rigs: Rig[], quality: number, flashes: boolean, camera: T.Camera) {
    const r = this.random
    if (this.tick !== frame.tick || frame.events.length) {
      if (frame.tick < this.tick || frame.tick - this.tick > 20) this.reset()
      this.tick = frame.tick
      this.contacts = this.contacts.filter((e) => this.tick - e.tick < 24)
      let budget = 32 + quality * 34
      for (const event of frame.events) {
        if (classifyImpact(event).band && this.contacts.length < 64) this.contacts.push(event)
      }
      for (const event of presentationEvents(frame.events)) {
        if (budget <= 0) break
        budget -= this.impact(event, quality, flashes, budget)
      }
      for (let i = 0; i < frame.robots.length; i++) {
        const b = frame.robots[i]
        const speed = Math.hypot(...b.v)
        for (const s of b.parts) {
          const part = rigs[i]?.pieces.get(s.id)
          if (!part) continue
          const def = parts[part.data.type]
          if ((s.temp >= 89 || s.hp < 0.25) && r() < 0.075 * quality)
            this.emit(
              'smoke',
              s.p,
              v.set((r() - 0.5) * 0.44, 0.68 + r(), (r() - 0.5) * 0.39),
              1.32,
              0.39 + r() * 0.48,
            )
          if (s.detached) continue
          if (
            quality &&
            s.load > 1 &&
            speed > 1.5 &&
            (def.cat === 'wheel' || def.cat === 'track') &&
            s.p[1] < 0.57
          ) {
            const id = i + '.' + s.id
            let last = this.traces.get(id)
            if (!last) this.traces.set(id, (last = new T.Vector3(...s.p)))
            v.fromArray(s.p).sub(last)
            const len = v.length()
            if (len > 0.25) {
              if (len < 1.6)
                this.mark(
                  (s.p[0] + last.x) * 0.5,
                  (s.p[2] + last.z) * 0.5,
                  def.size[0] * 0.67,
                  len + 0.036,
                  Math.atan2(v.x, v.z),
                )
              last.fromArray(s.p)
            }
          }
          if (def.cat === 'thrust' && s.active && s.thrust > 0) {
            const k = Math.min(1, s.thrust / def.force)
            if (def.id === 'booster') v.set(0, 0, 1)
            else v.set(0, -1, 0)
            v.applyQuaternion(q.fromArray(s.q))
            const p = u.fromArray(s.p).addScaledVector(v, 0.253)
            for (let j = 0; j <= quality; j++) {
              dir.set(r() - 0.5, r() - 0.5, r() - 0.5).addScaledVector(v, 1.9 + r() * (k * 3 + 2))
              this.emit('jet', p.toArray(), dir, 0.09 + k * 0.1, 0.17 + k * 0.26)
            }
          }
        }
      }
    }
    for (const hz of frame.hazards) {
      if (hz.kind === 'magnet' && hz.active) this.magnet(hz.p, hz.size[0] * 0.51)
      if (hz.warn) {
        const k = flashes ? 0.67 + 0.35 * Math.sin(this.tick * 0.27) : 0.52
        this.halo(v.fromArray(hz.p), hz.size[0] * 1.8, color.setRGB(k, 0.08, 0.004), camera)
        obj.rotation.set(-H, 0, 0)
        obj.position.set(hz.p[0], 0.036, hz.p[2])
        obj.scale.set(hz.size[0] * 0.75, hz.size[2] * 0.75, 1)
        stamp(this.field)
      }
    }
    for (let i = 0; i < frame.robots.length; i++) {
      const b = frame.robots[i]
      for (const s of b.parts) {
        const id = rigs[i]?.pieces.get(s.id)?.data.type
        if (!id || s.detached) continue
        if (id === 'magnet' && s.active) this.magnet(s.p, 0.61)
        if (s.temp > 90)
          this.halo(
            v.fromArray(s.p),
            1.11,
            color.setRGB(Math.min(0.74, (s.temp - 90) / 39), 0.035, 0),
            camera,
          )
      }
    }
  }
  private particles(camera: T.Camera, tick: number) {
    for (const a of this.pool) {
      const t = (tick - a.birth) / 60
      if (t < 0 || t >= a.life) continue
      const f = 1 - t / a.life
      obj.position.copy(a.p).addScaledVector(a.v, t)
      if (a.kind === 'spark' || a.kind === 'chip') {
        obj.position.y -= 4.9 * t * t
        if (obj.position.y < 0.006) obj.position.y = 0.006 + -obj.position.y * 0.21
        if (a.kind === 'spark') {
          const size = a.scale * (0.55 + f * 0.45)
          obj.quaternion.setFromUnitVectors(
            Y,
            v
              .copy(a.v)
              .addScaledVector(Y, -9.8 * t)
              .normalize(),
          )
          obj.scale.set(0.012 * size, 0.14 * size, 0.012 * size)
          stamp(this.sparks, color.setRGB(1.92 * f, 0.24 * f + 0.55 * f * f, 0.055 * f))
          this.halo(obj.position, 0.195 * size, color.setRGB(0.98 * f, 0.22 * f, 0.024 * f), camera)
        } else {
          obj.rotation.set(a.v.z * t, a.v.x * t, a.v.y * t)
          obj.scale.set(0.04 * a.scale, 0.018, 0.089 * a.scale)
          stamp(this.chips)
        }
      } else if (a.kind === 'smoke') {
        obj.quaternion.copy(camera.quaternion)
        obj.scale.setScalar(a.scale * (0.45 + t * 1.8))
        stamp(this.smoke, color.setScalar(0.87 * f))
      } else if (a.kind === 'glint') {
        this.halo(
          obj.position,
          a.scale * (1.21 - f * 0.56),
          color.setRGB(f * 2.31, f * 0.71, f * 0.13),
          camera,
        )
      } else {
        this.halo(obj.position, a.scale * (1.09 + t), color.setRGB(f * 0.19, f * 0.58, f * 0.96), camera)
      }
    }
  }
  update(frame: ReplayFrame, rigs: Rig[], camera: T.Camera, quality: number, flashes: boolean, tick: number) {
    for (const batch of this.all) batch.count = 0
    // Interpolation in replay uses the *next* key for pose.tick. Lifetimes
    // must start on the visible timeline, not advance to that future key.
    const visualTick = Math.max(0, Math.floor(tick))
    this.collect(
      visualTick === frame.tick ? frame : { ...frame, tick: visualTick },
      rigs,
      quality,
      flashes,
      camera,
    )
    this.particles(camera, tick)
    this.flash.intensity = flashes
      ? this.intensity * 11 * Math.max(0, 1 - (tick - this.flashTick) / 6) ** 2
      : 0
    for (const batch of this.all) {
      batch.visible = !!batch.count
      if (!batch.count) continue
      batch.instanceMatrix.clearUpdateRanges()
      batch.instanceMatrix.addUpdateRange(0, batch.count * 16)
      batch.instanceMatrix.needsUpdate = true
      if (batch.instanceColor) {
        batch.instanceColor.clearUpdateRanges()
        batch.instanceColor.addUpdateRange(0, batch.count * 3)
        batch.instanceColor.needsUpdate = true
      }
    }
  }
  reset() {
    this.contacts = []
    this.random = random(83)
    this.traces.clear()
    this.tick = -1
    this.cursor = this.marksCursor = 0
    this.marks.count = 0
    this.flash.intensity = this.intensity = 0
    this.flashTick = -10
    for (const p of this.pool) p.life = 0
    for (const b of this.all) b.count = 0
  }
  dispose() {
    for (const batch of [...this.all, this.marks]) {
      batch.dispose()
      batch.geometry.dispose()
      ;(batch.material as T.Material).dispose()
    }
    this.glow.dispose()
    this.root.removeFromParent()
  }
}
