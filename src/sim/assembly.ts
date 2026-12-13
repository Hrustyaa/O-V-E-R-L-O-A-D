import { copyMeasurements } from './measurements'
import R from '@dimforge/rapier3d-compat'
import { parts } from '../content'
import { connections, islands } from '../workshop/graph'
import {
  idle,
  type Input,
  type Connection,
  type RobotBlueprint,
  type PartInstance,
  type PartState,
  type RobotRuntime,
} from '../shared'
import {
  add,
  angle,
  clamp,
  compose,
  cross,
  dot,
  inv,
  mul,
  quarter,
  quat,
  rot,
  sub,
  tuple,
  v,
  X,
  Y,
  Z,
  type V,
  type Q,
} from './math'
import { FLOOR, groups } from './arena'
import { arms, cores, grippers, mobile, rotors, shape, sliders, tracks, wheels } from './shapes'

export interface Motion {
  body: R.RigidBody
  joint: R.UnitImpulseJoint
  axis: V
  hand: number
  slider: boolean
  anchor: V
  offset: V
  collider: R.Collider
}
export interface Grip {
  target: R.RigidBody
  local: V
  other: V
  ticks: number
}
const healthy = { hp: 1, function: 1, detached: false, dents: [] }
const transform = (body: R.RigidBody, p: V) => add(body.translation(), rot(body.rotation(), p))
export const position = (body: R.RigidBody, p: V) => transform(body, p)
export const relative = (body: R.RigidBody, p: V) => rot(inv(body.rotation()), sub(p, body.translation()))

export class Component {
  def
  size: V
  local: V
  q: Q
  driver?: Component
  motion: Motion[] = []
  colliders: R.Collider[] = []
  grip?: Grip
  cooldown = 0
  available = 0
  state: PartState
  bent = 0
  omega = 0
  fatigue = 0
  displacement = 0
  fired = false
  constructor(
    public owner: Robot,
    public spec: PartInstance,
    public body: R.RigidBody,
  ) {
    this.def = parts[spec.type]
    this.size = v(...this.def.size)
    this.local = v(...spec.p)
    this.q = quarter(spec.rot)
    const wear = spec.wear ?? healthy
    this.state = {
      id: spec.id,
      p: [0, 0, 0],
      q: [0, 0, 0, 1],
      rpm: 0,
      load: 0,
      thrust: 0,
      temp: 22,
      angle: 0,
      active: false,
      ...wear,
      dents: [...wear.dents],
    }
  }
  get id() {
    return this.spec.id
  }
  get type() {
    return this.spec.type
  }
  get live() {
    return !this.state.detached
  }
  get main() {
    return this.motion[0]?.body ?? this.body
  }
  get efficiency() {
    const s = this.state
    return !this.live || s.hp <= 0 || s.temp >= 121 ? 0 : s.function * clamp((123 - s.temp) / 32)
  }
  get group() {
    return this.spec.group ?? 1
  }
  get mask() {
    return this.live ? 4 << this.owner.index : 256
  }
  get pos() {
    return transform(this.body, this.local)
  }
  get orientation() {
    return compose(this.body.rotation(), this.q)
  }
  get centre() {
    return this.motion.length && !grippers.has(this.type) ? transform(this.main, this.local) : this.pos
  }
  get rotation() {
    return this.motion.length && !grippers.has(this.type)
      ? compose(this.main.rotation(), this.q)
      : this.orientation
  }
  get range() {
    return this.def.range * (this.spec.limit ?? 1)
  }
  get key() {
    return this.owner.index + '.' + this.id
  }
  attach(world: R.World) {
    if (mobile.has(this.type) && this.live) {
      for (const hand of grippers.has(this.type) ? [-1, 1] : [1]) this.hinge(world, hand)
    } else this.rigid(world)
  }
  private register(world: R.World, body: R.RigidBody, p: V, mass: number) {
    const wheel = wheels.has(this.type) && this.live
    const allowed = this.live ? 65535 ^ this.mask ^ (wheel ? FLOOR : 0) : 65535
    const desc = shape(this.type, this.size, this.bent)
    desc
      .setMass(mass)
      .setRotation(compose(this.q, desc.rotation))
      .setTranslation(...tuple(p))
      .setFriction(this.type === 'wedge' ? 0.18 : wheel ? 0.24 : 0.52)
      .setRestitution(this.type === 'bumper' ? 0.44 : 0.055)
      .setCollisionGroups(groups(this.mask, allowed))
      .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS)
      .setContactForceEventThreshold(22)
    const coll = world.createCollider(desc, body)
    this.colliders.push(coll)
    return coll
  }
  private rigid(world: R.World) {
    this.register(world, this.body, this.local, this.def.mass)
  }
  private hinge(world: R.World, hand: number) {
    const t = this.type
    const claw = grippers.has(t),
      slider = sliders.has(t)
    const axis = rot(
      this.q,
      claw || t === 'horizontal' || t === 'turret' || t === 'spring' ? Y : slider ? mul(Z, -1) : X,
    )
    const offset = claw ? rot(this.q, v(hand * this.size.x * 0.42)) : v()
    const anchor = add(
      add(this.local, offset),
      rot(this.q, v(0, 0, claw || arms.has(t) ? this.size.z * 0.45 : 0)),
    )
    // The moving body inherits the reference frame of the chassis so an arbitrary
    // quarter-turn part mount needs only a rotated local axis.
    const child = world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setCcdEnabled(true)
        .setAdditionalSolverIterations(3)
        .setTranslation(...tuple(this.body.translation()))
        .setRotation(this.body.rotation())
        .setAngularDamping(0.06),
    )
    const collider = this.register(world, child, add(this.local, offset), this.def.mass / (claw ? 2 : 1))
    const data = slider
      ? R.JointData.prismatic(anchor, anchor, axis)
      : R.JointData.revolute(anchor, anchor, axis)
    const joint = world.createImpulseJoint(data, this.body, child, true) as R.UnitImpulseJoint
    joint.setContactsEnabled(false)
    joint.configureMotorModel(R.MotorModel.ForceBased)
    if (!rotors.has(t)) {
      const range = Math.max(0.01, this.range)
      if (t === 'spring') joint.setLimits(-range, range)
      else if (claw && hand < 0) joint.setLimits(-range, 0)
      else joint.setLimits(0, range)
    }
    this.motion.push({ body: child, joint, axis, hand, slider, anchor, offset, collider })
  }
  jointPosition(m: Motion) {
    if (m.slider)
      return dot(
        sub(transform(m.body, m.anchor), transform(this.body, m.anchor)),
        rot(this.body.rotation(), m.axis),
      )
    const diff = compose(inv(this.body.rotation()), m.body.rotation())
    return 2 * Math.atan2(dot(diff, m.axis) * Math.sign(diff.w || 1), Math.abs(diff.w))
  }
  bend(n: V) {
    if (this.bent || this.motion.length || !this.live) return
    this.bent = 1
    this.local = add(this.local, mul(rot(this.q, n), Math.min(...this.def.size) * 0.12))
    const coll = this.colliders[0]
    coll.setTranslationWrtParent(this.local)
    if (!wheels.has(this.type) && this.type !== 'wedge') {
      const desc = shape(this.type, this.size, 1)
      coll.setShape(desc.shape)
      coll.setMass(this.def.mass)
    }
    this.body.recomputeMassPropertiesFromColliders()
  }
  separate(world: R.World, fragment?: R.RigidBody) {
    this.state.detached = true
    this.state.active = false
    this.state.load = this.state.thrust = this.available = 0
    this.grip = undefined
    if (this.motion.length) {
      for (const m of this.motion) {
        world.removeImpulseJoint(m.joint, true)
        m.collider.setCollisionGroups(groups(this.mask))
        m.body.setAngularDamping(0.13)
        // A surviving edge to a detached beam is still a physical hinge.
        // Motor torque is absent once the command path breaks.
        if (fragment) {
          const data = m.slider
            ? R.JointData.prismatic(m.anchor, m.anchor, m.axis)
            : R.JointData.revolute(m.anchor, m.anchor, m.axis)
          const retained = world.createImpulseJoint(data, fragment, m.body, true) as R.UnitImpulseJoint
          retained.setContactsEnabled(false)
          m.joint = retained
        }
      }
      if (fragment) this.body = fragment
      return
    }
    if (!fragment || fragment === this.body) {
      for (const collider of this.colliders) collider.setCollisionGroups(groups(this.mask))
      return
    }
    for (const collider of this.colliders) world.removeCollider(collider, true)
    this.colliders = []
    this.body = fragment
    this.rigid(world)
  }
  frame(): PartState {
    const s = this.state
    let p = this.centre,
      q = this.rotation
    if (wheels.has(this.type) && this.live) p = add(p, rot(q, v(0, this.displacement)))
    if (wheels.has(this.type) && !tracks.has(this.type)) q = compose(q, angle(X, s.angle))
    if (this.motion.length && this.live) s.angle = this.jointPosition(this.motion.at(-1)!)
    if (!this.live && this.motion.length)
      s.rpm = (dot(this.main.angvel(), rot(this.main.rotation(), this.motion[0].axis)) * 30) / Math.PI
    const state = { ...s, p: tuple(p), q: quat(q), dents: [...s.dents] }
    if (this.motion.length === 2) {
      const jaw = (m: Motion) => ({
        p: tuple(transform(m.body, m.anchor)),
        q: quat(compose(m.body.rotation(), this.q)),
      })
      state.jaws = [jaw(this.motion[0]), jaw(this.motion[1])]
      if (!this.live) {
        state.p = tuple(mul(add(this.motion[0].body.worldCom(), this.motion[1].body.worldCom()), 0.5))
        state.q = state.jaws[0].q
      }
    }
    if (this.live && (s.load || s.thrust)) copyMeasurements(s, state)
    return state
  }
}

export class Robot {
  readonly body: R.RigidBody
  readonly nodes: Component[]
  readonly links: Connection[]
  readonly map = new Map<string, Component>()
  readonly core: Component
  score = 0
  energy = 0
  capacity = 0
  power = 0
  mass = 0
  heat = 22
  out = ''
  immobile = 0
  input: Input = idle()
  lastHits = new Map<number, number>()
  hover = false
  activeDrive = false
  constructor(
    public world: R.World,
    public bp: RobotBlueprint,
    public index: number,
    spawn: V,
    orientation: Q,
  ) {
    this.body = world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(...tuple(spawn))
        .setRotation(orientation)
        .setCcdEnabled(true)
        .setAngularDamping(0.23)
        .setLinearDamping(0.05),
    )
    this.nodes = bp.parts.map((spec) => new Component(this, spec, this.body))
    this.core = this.nodes.find((n) => cores.has(n.type)) ?? this.nodes[0]
    const saved = new Map(bp.connections.map((e) => [e.id, e.health]))
    this.links = connections(bp.parts).map((l) => ({ ...l, health: clamp(saved.get(l.id) ?? 1) }))
    for (const node of this.nodes) this.map.set(node.id, node)
    // Removing a hinge exposes only descendants with no rigid bypass.
    // A second path to the core keeps a panel on the main chassis.
    const branches = new Map<Component, Set<string>>()
    for (const joint of this.nodes.filter((n) => n.live && n.def.cat === 'joint')) {
      const rest = bp.parts.filter((p) => p.id !== joint.id && !p.wear?.detached)
      const groups = islands(
        rest,
        this.links.filter((e) => e.health && e.a !== joint.id && e.b !== joint.id),
      )
      const children = groups.filter((group) => !group.includes(this.core.spec)).flat()
      const ids = new Set(children.map((p) => p.id))
      branches.set(joint, ids)
    }
    for (const [driver, ids] of branches)
      for (const id of ids) {
        const child = this.map.get(id)!
        if (!child.driver || branches.get(child.driver)!.size > ids.size) child.driver = driver
      }
    const built = new Set<Component>()
    const attach = (node: Component) => {
      if (built.has(node) || !node.live) return
      built.add(node)
      if (node.driver) {
        attach(node.driver)
        node.body = node.driver.main
      }
      node.attach(world)
      this.mass += node.def.mass
      this.capacity += node.def.capacity * node.state.function
      if (node.state.dents.some((d) => d.depth >= 0.045)) node.bend(v(...node.state.dents.at(-1)!.n))
    }
    for (const n of this.nodes) attach(n)
    this.energy = this.capacity
    this.body.recomputeMassPropertiesFromColliders()
  }
  /** Split every disconnected island once, retaining the old world
   * frame and carrying the velocity field v(COM) + omega x r. */
  fracture() {
    const disconnected: Component[] = []
    const active = this.nodes.filter((n) => n.live).map((n) => n.spec)
    const original = new Map<R.RigidBody, { com: V; velocity: V; spin: V }>()
    const sourceOf = new Map<R.RigidBody, R.RigidBody>()
    for (const cluster of islands(
      active,
      this.links.filter((edge) => edge.health > 0),
    )) {
      if (cluster.some((p) => p.id === this.core.id)) continue
      const nodes = cluster.map((p) => this.map.get(p.id)!)
      const fragments = new Map<R.RigidBody, R.RigidBody>()
      for (const n of nodes) {
        const b = n.body
        if (n.motion.length || fragments.has(b)) continue
        if (!original.has(b)) original.set(b, { com: b.worldCom(), velocity: b.linvel(), spin: b.angvel() })
        if (n.driver && nodes.includes(n.driver)) {
          fragments.set(b, b)
        } else {
          const fragment = this.world.createRigidBody(
            R.RigidBodyDesc.dynamic()
              .setCcdEnabled(true)
              .setTranslation(...tuple(b.translation()))
              .setRotation(b.rotation())
              .setAngularDamping(0.16),
          )
          fragments.set(b, fragment)
          sourceOf.set(fragment, b)
        }
      }
      for (const n of nodes) {
        const parent = n.driver && nodes.includes(n.driver) ? n.driver.main : fragments.get(n.body)
        n.separate(this.world, parent)
        disconnected.push(n)
        this.mass -= n.def.mass
      }
    }
    for (const b of original.keys()) sourceOf.set(b, b)
    for (const [body, source] of sourceOf) {
      const { com, velocity, spin } = original.get(source)!
      body.recomputeMassPropertiesFromColliders()
      body.setLinvel(add(velocity, cross(spin, sub(body.worldCom(), com))), true)
      body.setAngvel(spin, true)
    }
    return disconnected
  }
  frame(): RobotRuntime {
    let weighted = mul(this.body.worldCom(), this.body.mass())
    for (const n of this.nodes)
      if (n.live) for (const m of n.motion) weighted = add(weighted, mul(m.body.worldCom(), m.body.mass()))
    return {
      p: tuple(this.body.translation()),
      q: quat(this.body.rotation()),
      v: tuple(this.body.linvel()),
      w: tuple(this.body.angvel()),
      parts: this.nodes.map((n) => n.frame()),
      com: tuple(mul(weighted, 1 / Math.max(0.01, this.mass))),
      mass: this.mass,
      energy: this.energy,
      capacity: this.capacity,
      power: this.power,
      temp: this.heat,
      score: this.score,
      out: this.out,
      immobilized: this.immobile,
      connections: this.links.map((e) => ({ ...e })),
    }
  }
}
