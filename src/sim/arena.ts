import R from '@dimforge/rapier3d-compat'
import {
  add,
  angle,
  clamp,
  dot,
  dt,
  inv,
  length,
  mul,
  rot,
  sub,
  unit,
  v,
  X,
  Y,
  Z,
  tuple,
  quat,
  type V,
  type Q,
} from './math'
import type { Hazard, MatchConfig } from '../shared'

export const FLOOR = 1,
  OBSTACLE = 2
export const groups = (membership: number, mask = 65535) => ((membership << 16) | mask) >>> 0
const identity = angle(Y, 0)
interface Fixture {
  id: string
  kind: string
  start: V
  size: V
  body: R.RigidBody
  surface: R.Collider
  active: boolean
  warn: boolean
  animate?: (obj: Fixture, t: number) => void
}
const pulse = (t: number, start: number, peak: number, end: number) =>
  clamp((t - start) / (peak - start)) * clamp((end - t) / (end - peak))
const surfaceKinds = new Set(['floor', 'ice', 'grip', 'ramp', 'launch', 'conveyor', 'turntable', 'lift'])
const fields = new Set(['magnet', 'wind', 'gravity', 'goal'])

export class Arena {
  objects: Fixture[] = []
  solids = new Map<number, Fixture>()
  magnets: Fixture[] = []
  cargo: Fixture[] = []
  gravity = 9.81
  switched = false
  private switching = false
  private towing = false
  private split?: R.ImpulseJoint
  private weak?: Fixture
  private time = 0
  constructor(
    public world: R.World,
    public config: MatchConfig,
  ) {
    this.build()
    this.update(0, false)
  }
  private add(
    kind: string,
    p: V,
    size: V,
    opts: {
      q?: Q
      mass?: number
      mu?: number
      move?: Fixture['animate']
      id?: string
    } = {},
  ) {
    const desc = opts.mass
      ? R.RigidBodyDesc.dynamic()
      : opts.move
        ? R.RigidBodyDesc.kinematicPositionBased()
        : R.RigidBodyDesc.fixed()
    const body = this.world.createRigidBody(
      desc
        .setTranslation(p.x, p.y, p.z)
        .setRotation(opts.q ?? identity)
        .setCcdEnabled(!!opts.mass),
    )
    const cylinder = kind === 'turntable' || kind === 'disc'
    const shape = cylinder
      ? R.ColliderDesc.cylinder(size.y / 2, size.x / 2)
      : R.ColliderDesc.cuboid(size.x / 2, size.y / 2, size.z / 2)
    const isGround = surfaceKinds.has(kind)
    const surface = this.world.createCollider(
      shape
        .setCollisionGroups(groups(isGround ? FLOOR : OBSTACLE))
        .setSensor(fields.has(kind))
        .setFriction(opts.mu ?? 0.75)
        .setRestitution(0.08)
        .setMass(opts.mass ?? 0),
      body,
    )
    const obj: Fixture = {
      kind,
      size,
      body,
      surface,
      start: p,
      id: opts.id ?? kind + this.objects.length,
      animate: opts.move,
      active: true,
      warn: false,
    }
    this.objects.push(obj)
    this.solids.set(surface.handle, obj)
    if (kind === 'magnet') this.magnets.push(obj)
    if (opts.mass) this.cargo.push(obj)
    if (kind === 'disc') {
      for (let i = 0; i < 3; i++) {
        const tooth = this.world.createCollider(
          R.ColliderDesc.cuboid(size.x * 0.57, size.y * 0.42, 0.11)
            .setRotation(angle(Y, (i * Math.PI) / 3))
            .setCollisionGroups(groups(OBSTACLE)),
          body,
        )
        this.solids.set(tooth.handle, obj)
      }
    }
    return obj
  }
  private build() {
    const { arena: id } = this.config
    const baseIce = id >= 6 && id <= 10
    if (id === 4) {
      // The pit floor actually disappears below the arena, leaving gaps on both sides.
      for (const i of [-1, 1]) this.add('floor', v(0, -0.27, i * 7.5), v(26, 0.54, 11))
      for (const i of [-1, 1]) this.add('floor', v(i * 10, -0.27, 0), v(6, 0.54, 4))
      this.add('floor', v(0, -0.27, 0), v(6, 0.54, 4))
      for (const s of [-1, 1])
        this.add('lift', v(s * 5, -0.27, 0), v(4, 0.54, 4), {
          move: (f, t) => {
            const phase = (t + (s > 0 ? 4 : 0)) % 8
            f.warn = phase > 2.5 && phase < 3.5
            f.active = phase >= 3.5 && phase < 7.6
            const y =
              0.9 * pulse(phase, 0.2, 1, 2) - 13 * clamp((phase - 3.5) / 0.68) * clamp((7.6 - phase) / 1.4)
            f.body.setNextKinematicTranslation(add(f.start, v(0, y)))
          },
        })
    } else this.add(baseIce ? 'ice' : 'floor', v(0, -0.25), v(26, 0.5, 26), { mu: baseIce ? 0.08 : 0.86 })
    for (const s of [-1, 1]) {
      this.add('wall', v(13.2 * s, 0.625), v(0.4, 1.25, 26.8))
      this.add('wall', v(0, 0.625, s * 13.2), v(26, 1.25, 0.4))
    }
    // A thin transparent roof above play. The renderer draws its perimeter.
    this.add('ceiling', v(0, (this.config.ceiling ?? 8) + 0.13), v(26, 0.26, 26))
    const press = (kind: string, x: number, z: number, offset: number) => {
      this.add(kind, v(x, 3.6, z), v(kind === 'press' ? 3 : 1.6, 0.8, 2), {
        move: (f, t) => {
          const phase = (t + offset) % 5.2
          f.warn = phase > 1.15 && phase < 2.2
          f.active = phase >= 2.2 && phase < 3.7
          const travel = clamp((phase - 2.2) / 0.27) * clamp((3.7 - phase) / 0.88)
          f.body.setNextKinematicTranslation(add(f.start, v(0, -3.02 * travel)))
        },
      })
    }
    const ramp = (x: number, z: number, axis: V, direction: number, slope = 0.27) => {
      const size = axis.x ? v(3, 0.24, 5) : v(5, 0.24, 3)
      this.add('ramp', v(x, Math.sin(slope) * 2.5 - 0.12, z), size, {
        q: angle(axis, slope * direction),
        mu: baseIce ? 0.12 : 0.92,
      })
    }
    const magnet = (x: number, y: number, z: number, move?: Fixture['animate']) =>
      this.add('magnet', v(x, y, z), v(2.6, 0.15, 2.6), { move })
    switch (id) {
      case 1:
        for (const s of [-1, 1]) {
          this.add('disc', v(s * 10.5, 0.42), v(2.65, 0.42, 2.65), {
            move: (f, t) => f.body.setNextKinematicRotation(angle(Y, t * s * 14)),
          })
          for (const z of [-9, 9]) press('hammer', s * 9, z, s * z > 0 ? 0 : 2.6)
        }
        break
      case 2:
        for (const x of [-6, 0, 6])
          for (const z of [-3, 3]) press('press', x, z, (x + 6) / 4 + (z < 0 ? 1.9 : 0))
        break
      case 3:
        this.add('turntable', v(0, -0.09), v(10, 0.27, 10), {
          mu: 1.2,
          move: (f, t) => f.body.setNextKinematicRotation(angle(Y, t * 1.05)),
        })
        break
      case 5:
        for (const s of [-1, 1]) {
          this.add('conveyor', v(s * 5.6, -0.08), v(9, 0.21, 2.4))
          this.add('conveyor', v(0, -0.08, s * 5.6), v(2.4, 0.21, 9))
          for (const side of [-1, 1])
            this.add('pusher', v(s * 12.6, 0.75, side * 4), v(0.8, 1.5, 3), {
              move: (f, t) => {
                const phase = (t + (s * side > 0 ? 0 : 2.8)) % 5.6
                f.warn = phase > 1 && phase <= 2
                f.active = phase > 2 && phase <= 4
                f.body.setNextKinematicTranslation(add(f.start, v(-s * 4 * pulse(phase, 2, 2.45, 4))))
              },
            })
        }
        break
      case 6:
        for (const x of [-1, 1])
          for (const z of [-1, 1])
            this.add('wall', v(x * 10.7, 0.6, z * 10.7), v(7, 1.2, 0.4), {
              q: angle(Y, (x * z * Math.PI) / 4),
            })
        break
      case 7:
      case 8:
        for (const x of [-5, 0, 5])
          for (const z of [-5, 0, 5])
            if ((x === 0) === (z === 0) || id === 8)
              this.add('grip', v(x, -0.08, z), v(3.7, 0.2, 3.7), {
                mu: 1.16,
                move:
                  id === 7
                    ? undefined
                    : (f, t) => {
                        const phase = (t + Math.abs(x + z) * 0.5) % 8
                        f.active = phase < 4
                        f.warn = phase % 4 > 3
                        f.surface.setFriction(f.active ? 1.16 : 0.08)
                      },
              })
        break
      case 9:
        for (const s of [-1, 1]) {
          ramp(5 * s, 0, X, s)
          this.add('grip', v(5 * s, -0.08, 6 * s), v(3, 0.2, 3))
        }
        break
      case 10:
        for (const s of [-1, 1]) {
          for (const shift of [-7.5, -4.5, -1.5, 1.5, 4.5, 7.5]) {
            ramp(shift, 10.55 * s, X, -s, 0.19)
            if (Math.abs(shift) < 7.5) ramp(10.55 * s, shift, Z, s, 0.19)
          }
        }
        break
      case 12:
        for (const s of [-1, 1]) {
          this.add('post', v(s * 4, 1.6, s * 4), v(1.25, 3.2, 1.25))
          this.add('grip', v(-s * 5, -0.05, s * 5), v(4, 0.15, 4))
        }
        break
      case 13:
        this.add('gravity', v(0, 0.01), v(4, 0.02, 4), {
          move: (f, t) => {
            f.warn = t % 5 > 4
            f.active = t % 10 > 5
          },
        })
        break
      case 14:
      case 15:
        for (const x of [-4, 4])
          for (const z of [-3.5, 3.5])
            this.add(id === 14 ? 'launch' : 'lift', v(x, -0.085, z), v(3, 0.22, 3), {
              move: (f, t) => {
                const phase = (t + (x * z > 0 ? 2.6 : 0)) % 5.2
                f.warn = id === 14 && phase > 1 && phase < 2
                f.active = id === 15 || (phase >= 2 && phase < 3.1)
                f.body.setNextKinematicTranslation(
                  add(
                    f.start,
                    v(
                      0,
                      id === 14
                        ? pulse(phase, 2, 2.12, 3.1) * 1.05
                        : 0.98 * (1 - Math.cos((phase / 5.2) * 2 * Math.PI)),
                    ),
                  ),
                )
              },
            })
        if (id === 15) for (const s of [-1, 1]) this.add('lift', v(7 * s, 1.05, -3.5 * s), v(3, 0.28, 4))
        break
      case 16:
        magnet(0, 0.03, 0)
        break
      case 17:
        for (const s of [-1, 1])
          magnet(8 * s, 0.04, 0, (f, t) => {
            f.warn = t % 4 > 3
            f.active = t % 8 < 4 === s < 0
          })
        break
      case 18:
        for (const x of [-4, 4]) for (const z of [-4, 4]) magnet(x, 0.02, z)
        break
      case 19:
        magnet(0, 4, 0, (f, t) =>
          f.body.setNextKinematicTranslation(v(Math.sin(t * 0.8) * 8, 4, Math.cos(t * 0.8) * 4)),
        )
        break
      case 20:
        for (let i = 0; i < 10; i++)
          this.add('scrap', v(5 * Math.sin(i * 0.628), 0.3, 5 * Math.cos(i * 0.628)), v(0.52, 0.25, 0.38), {
            mass: 9,
          })
        magnet(0, 0.03, 0, (f, t) => {
          f.warn = t % 6 > 5
          f.active = t % 6 < 3.5
        })
        break
      case 21:
      case 22:
      case 23:
      case 24:
        for (const s of [-1, 1])
          this.add('wind', v(12.8 * s, 1.7), v(0.14, 3, 6), {
            move: (f, t) => {
              f.active = id !== 22 || t % 6 < 2.5
              f.warn = id === 22 && t % 6 > 5
            },
          })
        break
      case 0:
        this.lab(ramp)
        break
    }
  }
  private lab(ramp: (x: number, z: number, axis: V, direction: number) => void) {
    const c = this.config.challenge ?? 0
    if (!c || c === 4) ramp(c === 4 ? 0 : -5, 0, X, 1)
    if ([0, 2, 8, 12, 18].includes(c))
      this.add('dummy', v(0, 0.82), v(1.16, 1.63, 0.66), { mass: 51, id: 'dummy' })
    if ([0, 5, 13, 15].includes(c))
      this.add('cargo', v(c ? 0 : 5, 0.35), v(0.85, 0.69, 0.85), { mass: c === 15 ? 15 : 37, id: 'cargo' })
    if (c === 15) this.cargo[0].active = false
    if ([13, 15, 17].includes(c)) this.add('goal', v(0, 0.01, -9.5), v(12, 0.02, 3))
    if (!c) {
      this.add('magnet', v(8, 0.03, -6), v(3, 0.05, 3))
      this.add('wind', v(-12.8, 1.6), v(0.25, 3, 4))
      this.add('target', v(-5, 0.9, -5), v(1.4, 1.79, 0.54), { mass: 80 })
    }
    if (c === 7) {
      for (const z of [-5, 0, 5]) this.add('ice', v(0, -0.09, z), v(7, 0.2, 2.8), { mu: 0.09 })
    }
    if (c === 14) {
      const foot = this.add('post', v(0, 0.12), v(1, 0.24, 0.8))
      const top = (this.weak = this.add('target', v(0, 0.84), v(0.8, 1.2, 0.6), { mass: 34 }))
      this.split = this.world.createImpulseJoint(
        R.JointData.fixed(v(0, 0.12), identity, v(0, -0.6), identity),
        foot.body,
        top.body,
        true,
      )
      this.split.setContactsEnabled(false)
    }
    if (c === 16) {
      for (let i = 0; i < 5; i++)
        this.add('target', v(0, 0.94, 2.5 - 1.35 * i), v(1.1, 1.87, 0.26), { mass: 22, id: 'd' + i })
    }
    if (c === 17) {
      for (const z of [-5, 0, 5]) this.add('post', v(z === 0 ? 6 : -6, 0.62, z), v(13, 1.24, 0.8))
    }
  }
  strike(handle: number, impulse: number) {
    if (this.weak && this.split && this.weak.surface.handle === handle && impulse > 54) {
      this.world.removeImpulseJoint(this.split, true)
      this.weak.active = false
      this.split = undefined
    }
  }
  update(t: number, gravitySwitch: boolean) {
    this.time = t
    if (gravitySwitch && !this.switching) this.switched = !this.switched
    this.switching = gravitySwitch
    const { arena: a, challenge: c } = this.config
    this.gravity =
      this.config.gravity ??
      (c === 15
        ? 0.35
        : a === 12
          ? 1.1
          : a === 13
            ? t % 10 < 5
              ? 1.62
              : 7.4
            : a >= 11 && a <= 15
              ? 2.25
              : 9.81)
    this.world.gravity =
      c === 13 && this.switched ? v(0, -0.72 * this.gravity, -0.69 * this.gravity) : v(0, -this.gravity)
    for (const f of this.objects) if (f.animate) f.animate(f, t)
    for (const f of this.cargo) {
      this.field(f.body, f.body.worldCom(), f.size, f.body.rotation(), true, f.body.mass())
      if (f.body.isSleeping() && this.magnets.some((m) => m.active)) f.body.wakeUp()
    }
  }
  tow(body: R.RigidBody, engaged: boolean) {
    if (this.config.challenge !== 15 || !this.cargo.length) return
    const payload = this.cargo[0],
      other = payload.body
    const delta = sub(other.worldCom(), body.worldCom()),
      distance = length(delta)
    const speed = sub(other.linvel(), body.linvel())
    if (!engaged || distance > 4.2) this.towing = false
    else if (distance < 3.1 && length(speed) < 1.65) this.towing = true
    payload.active = this.towing
    if (!this.towing) return
    const line = unit(delta)
    const extension = Math.max(0, distance - 2)
    const separation = dot(line, speed)
    const tether = mul(line, clamp(225 * extension + 48 * separation, 0, 155) * dt)
    body.applyImpulse(tether, true)
    other.applyImpulse(mul(tether, -1), true)
  }
  wind(position: V) {
    const t = this.time
    if (this.config.wind != null) return v(this.config.wind)
    switch (this.config.arena) {
      case 21:
        return v(20)
      case 22:
        return t % 6 < 2.5 ? v(30 * Math.sign(Math.cos(((t - 1.25) * Math.PI) / 6))) : v()
      case 23:
        return v(position.z > 0 ? 22 : -22)
      case 24:
        return v(0, 42 * clamp(1 - Math.hypot(position.x, position.z) / 8))
      case 0:
        if (
          this.config.challenge === 11 ||
          (!this.config.challenge && position.x < -8 && Math.abs(position.z) < 3)
        )
          return v(16)
    }
    return v()
  }
  // A projected box drag model and finite-range magnetic field evaluated at every component.
  field(body: R.RigidBody, p: V, size: V, q: Q, ferrous: boolean, mass: number) {
    const wind = this.wind(p)
    const rel = sub(wind, body.velocityAtPoint(p))
    const n = length(rel)
    if (n > 0.12) {
      const a = rot(inv(q), rel)
      const area =
        (Math.abs(a.x) * size.y * size.z +
          Math.abs(a.y) * size.x * size.z +
          Math.abs(a.z) * size.x * size.y) /
        n
      body.applyImpulseAtPoint(mul(rel, Math.min(0.48 * area * n * dt, mass * 0.16)), p, false)
    }
    if (ferrous)
      for (const m of this.magnets) {
        if (!m.active) continue
        const d = sub(m.body.translation(), p)
        const r = length(d),
          floor = this.config.arena === 18
        const falloff = clamp(1 - r / (floor ? 3.2 : this.config.arena ? 8 : 3.4))
        if (!falloff) continue
        body.applyImpulseAtPoint(
          mul(floor ? v(0, -1) : unit(d), dt * mass * falloff * (floor ? 22 : 12)),
          p,
          true,
        )
      }
  }
  surfaceVelocity(hit: R.Collider, p: V) {
    const f = this.solids.get(hit.handle)
    if (!f) return hit.parent()?.velocityAtPoint(p) ?? v()
    if (f.kind === 'conveyor')
      return f.start.x !== 0 ? v(0, 0, Math.sign(f.start.x) * 5) : v(-Math.sign(f.start.z) * 5)
    return f.body.velocityAtPoint(p)
  }
  friction(hit: R.Collider) {
    return this.config.grip ?? hit.friction()
  }
  hazards(): Hazard[] {
    return this.objects.map(({ id, kind, size, body, active, warn }) => ({
      id,
      kind,
      size: tuple(size),
      p: tuple(body.translation()),
      q: quat(body.rotation()),
      active,
      warn,
    }))
  }
}
