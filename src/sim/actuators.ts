import R from '@dimforge/rapier3d-compat'
import { position, relative, type Robot, type Component } from './assembly'
import { selected } from './power'
import { grippers, rotors } from './shapes'
import { add, bound, clamp, dot, dt, F, inv, length, mul, rot, sub, unit, v, Y, type V } from './math'
import { type Arena } from './arena'

export function startGrip(node: Component, target: R.RigidBody, p: V) {
  if (
    !node.live ||
    !grippers.has(node.type) ||
    !selected(node.owner, node) ||
    node.grip ||
    node.cooldown > 0 ||
    !target.isDynamic()
  )
    return
  const reach = rot(inv(node.orientation), sub(p, node.pos))
  if (
    Math.abs(reach.x) > node.size.x * 0.58 ||
    Math.abs(reach.y) > node.size.y * 0.8 ||
    Math.abs(reach.z) > node.size.z * 0.62
  )
    return
  node.grip = { target, local: relative(node.owner.body, p), other: relative(target, p), ticks: 0 }
}
function hold(n: Component, on: boolean) {
  const grip = n.grip
  if (!grip) return
  const release = () => {
    n.grip = undefined
    n.cooldown = 1.35
  }
  if (!on || !n.available || !grip.target.isValid() || ++grip.ticks > 180) return release()
  const b = n.owner.body,
    t = grip.target
  const a = position(b, grip.local),
    p = position(t, grip.other)
  if (length(sub(a, p)) > 0.75) return release()
  const spring = add(mul(sub(a, p), 9000), mul(sub(b.velocityAtPoint(a), t.velocityAtPoint(p)), 425))
  const impulse = mul(unit(spring), dt * Math.min(n.def.force * n.available, length(spring)))
  t.applyImpulseAtPoint(impulse, p, true)
  b.applyImpulseAtPoint(mul(impulse, -1), a, true)
}

function mechanism(n: Component, on: boolean, limit: number) {
  const b = n.body,
    s = n.state
  const { type: t, def: d } = n
  const gripper = grippers.has(t)
  const impact = t === 'hammer' || t === 'axe'
  const single = t === 'flipper' || t === 'ram' || impact
  if (single) {
    if (!n.cooldown && on) {
      n.cooldown = impact ? 1.18 : 0.91
      n.fired = true
    }
    if (n.cooldown < (impact ? 0.75 : 0.67)) n.fired = false
    on = n.fired
  }
  if (gripper) {
    hold(n, on)
    on = on && !n.cooldown
  }
  const factor = n.available * (0.66 + 0.34 * s.hp)
  for (const m of n.motion) {
    const axis = rot(b.rotation(), m.axis)
    n.omega = dot(sub(m.body.angvel(), b.angvel()), axis)
    s.rpm = (n.omega * 30) / Math.PI
    if (rotors.has(t)) {
      const target = d.speed * (n.spec.direction ?? 1)
      const torque = on
        ? factor * Math.min(d.force, d.power / Math.max(Math.abs(n.omega), 1))
        : d.force * 0.09
      m.joint.setMotorMaxForce(torque)
      m.joint.configureMotorVelocity(on ? target : 0, d.force * 0.78)
      if (s.hp < 0.6 && Math.abs(n.omega) > 1) {
        const uneven = rot(m.body.rotation(), v(0, 0, 0.02))
        m.body.applyImpulseAtPoint(
          mul(uneven, d.mass * (1 - s.hp) * Math.abs(n.omega) * dt),
          n.centre,
          true,
        )
      }
      continue
    }
    const range = n.range * (0.4 + 0.6 * s.hp)
    const pos = n.jointPosition(m)
    const target = (impact ? !on : on) ? range * m.hand : 0
    const rate = on ? d.speed : d.speed * 0.53
    if (t === 'spring') {
      m.joint.setMotorMaxForce(d.force)
      m.joint.configureMotorPosition(0, d.force / Math.max(0.01, range), d.mass * 21)
    } else {
      const moment = Math.max(1, Math.min(d.force, limit) * factor)
      const gap = target - pos
      const velocity = bound(gap * 23, rate)
      m.joint.setMotorMaxForce(moment)
      m.joint.configureMotorVelocity(velocity, d.force * 1.25)
    }
    s.active = on && factor > 0
  }
}
function magnet(n: Component, bots: Robot[], arena: Arena) {
  const p = n.pos,
    b = n.body
  const range = n.def.range || 4
  let capacity = n.def.force * n.available
  const attract = (t: R.RigidBody | undefined, q: V) => {
    const dir = sub(q, p),
      d = length(dir)
    if (d > range || capacity <= 0) return
    const force = Math.min(capacity, n.def.force * n.available * (1 - d / range) ** 2)
    const impulse = mul(unit(dir), dt * force)
    b.applyImpulseAtPoint(impulse, p, true)
    t?.applyImpulseAtPoint(mul(impulse, -1), q, true)
    capacity -= force
    n.state.thrust += force
  }
  for (const other of bots)
    for (const part of other.nodes)
      if ((other !== n.owner || !part.live) && part.def.magnetic && part.colliders.length)
        attract(part.main, part.centre)
  for (const f of arena.cargo) attract(f.body, f.body.worldCom())
  if (arena.config.arena < 6 || [16, 17, 18, 19, 20].includes(arena.config.arena))
    attract(undefined, v(p.x, 0, p.z))
}
export function actuate(bot: Robot, bots: Robot[], arena: Arena) {
  for (const n of bot.nodes) {
    if (!n.live) continue
    const s = n.state,
      b = n.body,
      d = n.def
    const on = selected(bot, n) && n.available > 0
    if (n.motion.length) mechanism(n, on, arena.config.challenge === 5 ? 760 : Infinity)
    if (n.type === 'booster') {
      s.thrust = bot.input.boost ? d.force * n.available : 0
      if (s.thrust) b.applyImpulseAtPoint(mul(rot(n.orientation, F), dt * s.thrust), n.pos, true)
    }
    if (n.type === 'gyro') {
      const axis = rot(n.orientation, Y)
      const inertia = (d.mass * n.size.x ** 2) / 8
      const rate = dot(axis, b.angvel())
      const target = bot.input.manual ? (on ? 1 : 0) : -bot.input.turn * axis.y * 1.95
      const max = d.force * n.available
      const torque = bound((target - rate) * d.force, max)
      const next = bound(n.omega - (dt * torque) / inertia, d.speed)
      if (n.omega !== next) b.applyTorqueImpulse(mul(axis, (n.omega - next) * inertia), true)
      n.omega = next
      s.rpm = (n.omega * 30) / Math.PI
      s.angle += dt * n.omega
      s.load = Math.abs(n.omega) / Math.max(0.1, d.speed)
    }
    if (n.type === 'magnet') {
      s.thrust = 0
      if (on) magnet(n, bots, arena)
    }
  }
}
