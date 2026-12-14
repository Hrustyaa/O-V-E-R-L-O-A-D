import R from '@dimforge/rapier3d-compat'
import { type ImpactEvent } from '../shared'
import { add, clamp, cross, dot, dt, inv, length, mul, rot, sub, tuple, unit, v, type V } from './math'
import { Component, type Robot } from './assembly'
import { startGrip } from './actuators'
import { FLOOR, type Arena } from './arena'
import { rotors, wheels } from './shapes'

interface Kinematics {
  v: V
  w: V
  centre: V
}
type Contact = { a: R.Collider; b: R.Collider; impulse: number; n: V; p: V }

// A large contact can throw the entire robot rather than spend all its impulse
// on one panel. Soften only the local damage response. Keep the Rapier impulse
// and contact event intact, including on CCD substeps.
function localResponse(value: number, limit: number) {
  return value / Math.sqrt(1 + (value / limit) ** 2)
}
const velocity = (body: R.RigidBody, prior: Map<number, Kinematics>, p: V) => {
  const k = prior.get(body.handle)
  return k ? add(k.v, cross(k.w, sub(p, k.centre))) : body.velocityAtPoint(p)
}

function closestPoint(a: R.Collider, b: R.Collider) {
  // A transient CCD manifold may have expired by event delivery. Anchor
  // the visual mark to the two surfaces instead of the centre of a wall.
  const pa = a.projectPoint(b.translation(), false)?.point ?? a.translation()
  const pb = b.projectPoint(pa, false)?.point ?? b.translation()
  return mul(add(pa, pb), 0.5)
}
export class Damage {
  readonly queue = new R.EventQueue(true)
  private byCollider = new Map<number, Component>()
  private prior = new Map<number, Kinematics>()
  private recent = new Map<string, number>()
  private strikes = new Map<Component, { shell: number; mount: number }>()
  private fractures = new Set<Robot>()
  private bent = new Map<Component, V>()
  private tick = 0
  events: ImpactEvent[] = []
  contacts = 0
  constructor(
    private bots: Robot[],
    private arena: Arena,
  ) {
    this.reindex()
  }
  private reindex() {
    this.byCollider.clear()
    for (const b of this.bots)
      for (const n of b.nodes) for (const c of n.colliders) this.byCollider.set(c.handle, n)
  }
  capture(tick: number) {
    this.tick = tick
    this.events = []
    this.contacts = 0
    this.strikes.clear()
    this.prior.clear()
    this.arena.world.forEachRigidBody((b) => {
      if (b.isDynamic()) this.prior.set(b.handle, { v: b.linvel(), w: b.angvel(), centre: b.worldCom() })
    })
  }
  private record(kind: string, node: Component, p: V, n: V, impulse: number, damage: number, attacker = -1) {
    this.events.push({
      kind,
      robot: node.owner.index,
      part: node.id,
      p: tuple(p),
      n: tuple(n),
      tick: this.tick,
      id: this.tick + '.' + this.events.length,
      impulse,
      attacker,
      damage,
    })
  }
  private hit(
    node: Component,
    other: Component | undefined,
    p: V,
    n: V,
    impulse: number,
    speed: number,
    shear: number,
    fixture: string,
    fresh: boolean,
  ) {
    if (!node.live || node.owner.out || !node.state.hp) return
    const mounted = other?.live
    const opponent = mounted && other.owner !== node.owner ? other.owner : undefined
    const tool = other?.type ?? fixture
    const rotating = rotors.has(tool) || tool === 'disc'
    const shaft = rotating && other?.motion[0]
    const angularSpeed =
      !mounted && shaft
        ? dot(
            this.prior.get(shaft.body.handle)?.w ?? shaft.body.angvel(),
            rot(shaft.body.rotation(), shaft.axis),
          )
        : (other?.omega ?? 0)
    const cutting = tool === 'saw' && Math.abs(angularSpeed) > 5
    const thermal = tool === 'heat'
    const press = ['press', 'hammer', 'claw', 'arm', 'pusher'].includes(tool)
    const resting = fixture === 'floor' || fixture === 'ice' || fixture === 'grip'
    const force = impulse / dt
    const severity = Math.max(0, impulse - (resting ? 50 : 16))
    const hard = fresh && speed + (rotating ? shear * 0.42 : 0) > (resting ? 2.6 : 1.5) && severity > 0
    const crush = force > (press ? 400 : 4500) && !hard && !resting
    const wear = shear > 4 && force > 130 && (!resting || shear > 12)
    if (!hard && !crush && !wear && !thermal) return
    const spin = rotating ? (other ? clamp(Math.abs(angularSpeed) / Math.max(1, other.def.speed)) : 1) : 0
    const coefficient = rotating
      ? 1 + 0.72 * clamp(spin / 0.75)
      : tool === 'axe' || tool === 'hammer'
        ? 1.27
        : tool === 'bumper'
          ? 0.61
          : 1
    let impact = 0,
      mount = 0
    if (hard) {
      // Several surfaces can load the same part during one solver step. Apply
      // the incremental response to the summed load, not one full peak per face.
      const prior = this.strikes.get(node) ?? { shell: 0, mount: 0 }
      // A broad drum distributes contact along its width. A thin edge can
      // concentrate that load on one tyre even when both tools spin at speed.
      const width = other && rotating ? (tool === 'horizontal' ? other.size.y : other.size.x) : 0.25
      const cut =
        wheels.has(node.type) && node.def.material === 'rubber'
          ? clamp((spin - 0.5) / 0.3) * clamp((severity - 90) / 180) * Math.min(1, 0.25 / width)
          : 0
      const armor = node.def.cat === 'armor'
      const structure = node.def.cat === 'frame' || node.def.cat === 'core'
      const stress =
        severity *
        (armor ? 0.104 : structure ? 0.075 : 0.05 + 0.054 * cut) *
        Math.sqrt(Math.max(1, speed + (rotating ? shear * 0.7 : 0)))
      const shellLimit = armor ? 40 : structure ? 30 : 22 + cut * 43
      impact =
        (localResponse(prior.shell + stress, shellLimit) - localResponse(prior.shell, shellLimit)) *
        coefficient
      mount = localResponse(prior.mount + severity, 220) - localResponse(prior.mount, 220)
      if (resting || fixture === 'wall' || fixture === 'ceiling') {
        // A glancing scrape on a smooth surface can report a very large CCD
        // impulse. The normal component drives crushing, wear handles sliding.
        const incidence = 0.4 + (0.6 * speed) / Math.max(0.01, Math.hypot(speed, shear))
        mount *= incidence
        impact *= incidence
      }
      prior.shell += stress
      prior.mount += severity
      this.strikes.set(node, prior)
    }
    const abrasion = wear ? Math.min(55, shear * force * 0.0016) * (cutting ? 1.8 : 0.17) * dt : 0
    const pressure = crush ? Math.min(95, force * (press ? 0.023 : 0.0032)) * dt : 0
    const amount = (thermal ? 0.27 : impact + abrasion + pressure) * (node.type === 'bumper' ? 0.59 : 1)
    if (amount < 0.001) return
    const state = node.state
    const before = state.hp
    const loss = Math.min(before, amount / node.def.hp)
    const kind = thermal ? 'heat' : hard ? 'impact' : crush ? 'crush' : 'wear'
    const attacker = opponent?.index ?? -1
    if (hard || this.tick % 8 === 0 || loss >= before) this.record(kind, node, p, n, impulse, loss, attacker)
    state.hp = clamp(before - loss)
    state.function = clamp(1 - (1 - state.hp) ** 1.5)
    if (thermal) state.function = Math.max(0, state.function - 0.1)
    if (opponent && loss > 0) {
      opponent.score += loss * node.def.hp
      node.owner.lastHits.set(opponent.index, this.tick)
    }
    if (hard && loss > 0.025 && node.def.material !== 'rubber') {
      const q = inv(node.rotation)
      const local = rot(q, sub(p, node.centre)),
        inward = rot(q, n)
      for (const axis of ['x', 'y', 'z'] as const)
        local[axis] = clamp(local[axis], -node.size[axis] / 2, node.size[axis] / 2)
      if (dot(local, inward) > 0) Object.assign(inward, mul(inward, -1))
      const depth = clamp(0.009 + loss * 0.157, 0.009, Math.min(0.17, Math.min(...node.def.size) * 0.36))
      const radius = Math.max(depth * 2.2, 0.12 + loss * 0.26)
      if (state.dents.length < 8) state.dents.push({ p: tuple(local), n: tuple(inward), radius, depth })
      if (depth >= 0.045) this.bent.set(node, inward)
    }
    if (!thermal) {
      const localHit = rot(inv(node.owner.body.rotation()), sub(p, node.owner.body.translation()))
      node.fatigue += loss * 0.17
      // Parallel load paths share the shock. A single mount still receives
      // the full local response, and becomes more vulnerable as it fatigues.
      let paths = 0
      for (const link of node.owner.links)
        if (link.health && (link.a === node.id || link.b === node.id)) paths++
      const support = Math.sqrt(Math.max(1, paths))
      for (const link of node.owner.links) {
        if (!link.health || (link.a !== node.id && link.b !== node.id)) continue
        const d = length(sub(v(...link.p), localHit))
        const load =
          (hard ? (mount * (1.32 - 0.75 * link.health)) / support : 4 * pressure + abrasion) *
          (0.52 + 0.62 / (1 + 4 * d)) *
          (1 + node.fatigue)
        link.health = clamp(link.health - load / link.strength)
        if (!state.hp) link.health = 0
        if (!link.health) this.fractures.add(node.owner)
      }
    }
  }
  private pair({ a, b, impulse, n, p }: Contact) {
    const node = this.byCollider.get(a.handle),
      other = this.byCollider.get(b.handle)
    if (!node?.live && !other?.live) {
      // Debris keeps its original part ID. Only a real impact with a supporting
      // surface can trigger a landing, never separation or resting contact.
      const part = node ?? other
      if (!part || impulse <= 1.5) return
      const surface = node ? b : a
      if (!((surface.collisionGroups() >>> 16) & FLOOR)) return
      const key = 'floor/' + part.key
      if (this.tick - (this.recent.get(key) ?? -99) <= 7) return
      const rel = sub(velocity(a.parent()!, this.prior, p), velocity(b.parent()!, this.prior, p))
      if (Math.abs(dot(rel, n)) <= 1) return
      this.recent.set(key, this.tick)
      this.record('landing', part, p, node ? mul(n, -1) : n, impulse, 0)
      return
    }
    const A = a.parent()!,
      B = b.parent()!
    if (node) startGrip(node, B, p)
    if (other) startGrip(other, A, p)
    this.arena.strike(a.handle, impulse)
    this.arena.strike(b.handle, impulse)
    const rel = sub(velocity(A, this.prior, p), velocity(B, this.prior, p))
    const normal = dot(rel, n),
      speed = Math.abs(normal),
      shear = length(sub(rel, mul(n, normal)))
    const x = node?.key ?? 'f' + a.handle,
      y = other?.key ?? 'f' + b.handle
    const key = x < y ? x + '/' + y : y + '/' + x
    const fresh = this.tick - (this.recent.get(key) ?? -99) > 6
    // Continuous pressure stays pressure. Only a renewed approach after
    // unloading may deliver another impact to the same pair.
    if (impulse > 16) this.recent.set(key, this.tick)
    const before = this.events.length
    if (node)
      this.hit(
        node,
        other,
        p,
        mul(n, -1),
        impulse,
        speed,
        shear,
        this.arena.solids.get(b.handle)?.kind ?? '',
        fresh,
      )
    if (other)
      this.hit(other, node, p, n, impulse, speed, shear, this.arena.solids.get(a.handle)?.kind ?? '', fresh)
    const target = node ?? other
    if (target && fresh && this.events.length === before && impulse > 10 && speed > 1.5)
      this.record('contact', target, p, n, impulse, 0)
    // Belt force on the chassis or debris is friction-limited by this same contact.
    for (const [surface, object] of [
      [a, B],
      [b, A],
    ] as const)
      if (this.arena.solids.get(surface.handle)?.kind === 'conveyor') {
        const belt = this.arena.surfaceVelocity(surface, p),
          diff = sub(belt, object.velocityAtPoint(p))
        diff.y = 0
        object.applyImpulseAtPoint(
          mul(unit(diff), Math.min(impulse * 0.67, length(diff) * object.mass())),
          p,
          true,
        )
      }
  }
  resolve() {
    const hits = new Map<string, Contact>()
    this.queue.drainContactForceEvents((e) => {
      const a = this.arena.world.getCollider(e.collider1()),
        b = this.arena.world.getCollider(e.collider2())
      if (!a || !b) return
      this.contacts++
      const key = a.handle + '|' + b.handle
      let impulse = e.totalForceMagnitude() * dt
      if (!Number.isFinite(impulse) || impulse < 0.5 || impulse <= (hits.get(key)?.impulse ?? 0)) return
      let n = e.maxForceDirection(),
        p = v(),
        count = 0,
        constraintImpulse = 0
      this.arena.world.contactPair(a, b, (m, flipped) => {
        for (let i = 0; i < m.numContacts(); i++) constraintImpulse += m.contactImpulse(i)
        if (!m.numSolverContacts()) return
        n = mul(m.normal(), flipped ? -1 : 1)
        for (let i = 0; i < m.numSolverContacts(); i++) {
          const pt = m.solverContactPoint(i)
          if (pt) {
            p = add(p, pt)
            count++
          }
        }
      })
      // On CCD frames the callback force may refer to only part of dt.
      // Prefer the actual accumulated solver impulse whenever available.
      if (constraintImpulse > 0) impulse = constraintImpulse
      p = count ? mul(p, 1 / count) : closestPoint(a, b)
      hits.set(key, { a, b, p, n, impulse })
    })
    // Resolve stronger contacts first. Multiple callbacks on one tooth cannot stack damage.
    for (const hit of [...hits.values()].sort((a, b) => b.impulse - a.impulse)) this.pair(hit)
    for (const b of this.bots)
      for (const n of b.nodes)
        if (n.live && n.state.temp > 116) this.hit(n, undefined, n.centre, v(), 0, 0, 0, 'heat', false)
    for (const [n, axis] of this.bent) n.bend(axis)
    for (const bot of this.fractures)
      for (const node of bot.fracture()) {
        const source = [...this.events].reverse().find((e) => e.robot === bot.index && e.part === node.id)
        this.record(
          'detach',
          node,
          node.centre,
          source ? v(...source.n) : v(),
          source?.impulse ?? 0,
          0,
          source?.attacker,
        )
      }
    if (this.fractures.size) this.reindex()
    this.fractures.clear()
    this.bent.clear()
    if (this.tick % 180 === 0)
      for (const [key, tick] of this.recent) if (this.tick - tick > 7) this.recent.delete(key)
  }
}
