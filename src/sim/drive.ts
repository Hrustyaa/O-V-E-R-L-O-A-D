import { clearMeasurements, measure } from './measurements'
import R from '@dimforge/rapier3d-compat'
import { add, bound, clamp, dot, dt, F, inv, length, mul, rot, side, sub, unit, v, X, Y, Z } from './math'
import type { Robot, Component } from './assembly'
import { Arena, FLOOR, groups } from './arena'
import { motors, tracks, wheels, thrusters } from './shapes'

function axle(bot: Robot, drive: Component[], wheel: Component) {
  // Central motors split output between axles. Assign side-mounted motors to their own side.
  const x = wheel.local.x - bot.core.local.x,
    right = side(x)
  let force = 0,
    max = 0
  const onSide = drive.filter((n) => side(n.local.x - bot.core.local.x) === right)
  const vel = wheel.body.velocityAtPoint(wheel.pos)
  for (const motor of bot.nodes) {
    if (!motor.live || !motors.has(motor.type)) continue
    const dx = motor.local.x - bot.core.local.x
    if (Math.abs(dx) > 0.01 && side(dx) !== right) continue
    if ((motor.spec.group ?? 1) !== (wheel.spec.group ?? 1)) continue
    const count = Math.abs(dx) < 0.01 ? drive.length : onSide.length
    const speed = Math.abs(dot(vel, rot(wheel.orientation, F)))
    const requested = clamp(Math.abs(bot.input.drive) + Math.abs(bot.input.turn))
    const out = Math.min(motor.def.force, (motor.def.power * (0.26 + 0.74 * requested)) / Math.max(1, speed))
    force += (out * motor.available) / Math.max(1, count)
    max = Math.max(motor.def.speed, max)
  }
  return { force, max, right }
}
export function traction(bot: Robot, arena: Arena) {
  const b = bot.body,
    input = bot.input
  const drive = bot.nodes.filter((n) => n.live && wheels.has(n.type))
  const rays = drive.reduce((cnt, n) => cnt + (tracks.has(n.type) ? 3 : 1), 0)
  const support = bot.mass / Math.max(1, rays)

  // Read all contact velocities before applying any impulse. The second
  // side must not see the partial suspension step of the first one.
  const impulses: { force: ReturnType<typeof v>; p: ReturnType<typeof v>; actor: R.RigidBody }[] = []
  const yawRate = dot(b.angvel(), rot(b.rotation(), Y))
  const steering = bound(input.turn * (2.85 - clamp(length(b.linvel()) / 12)) + yawRate, 2.8)
  let available = false
  for (const wheel of drive) {
    const { force, max, right } = axle(bot, drive, wheel)
    const s = wheel.state,
      track = tracks.has(wheel.type)
    clearMeasurements(s)
    s.load = s.thrust = 0
    const radius = wheel.size.y * 0.5,
      q = wheel.orientation
    const up = rot(q, Y),
      f = rot(q, F),
      x = rot(q, X)
    const flipped = up.y < 0 ? -1 : 1
    const down = mul(up, -flipped)
    const paired = bot.nodes.find(
      (n) =>
        n.live &&
        motors.has(n.type) &&
        n.group === wheel.group &&
        side(n.local.x - bot.core.local.x) === right,
    )
    const direction = (wheel.spec.direction ?? 1) * (paired?.spec.direction ?? 1)
    const desired = input.brake
      ? 0
      : (input.drive * max - input.turn * right * Math.min(max, 3.1)) * direction
    let rotation = 0,
      nHits = 0
    const samples = track ? [-0.36, 0, 0.36] : [0]
    const k = wheel.driver?.type === 'spring' && wheel.driver.efficiency > 0 ? 1.38 : 1
    const travel = 0.08 * k * (1 - 0.55 * wheel.bent)
    for (const dz of samples) {
      const origin = add(add(wheel.pos, mul(down, -0.09)), rot(q, v(0, 0, wheel.size.z * dz)))
      const hit = bot.world.castRayAndGetNormal(
        new R.Ray(origin, down),
        radius + travel + 0.09,
        false,
        undefined,
        groups(wheel.mask, FLOOR),
      )
      if (!hit || dot(hit.normal, down) > -0.15) continue
      const p = add(origin, mul(down, hit.timeOfImpact))
      const rel = sub(wheel.body.velocityAtPoint(p), arena.surfaceVelocity(hit.collider, p))
      const compression = radius + travel + 0.09 - hit.timeOfImpact
      const load = support * clamp((compression * 125) / k - dot(rel, hit.normal) * 19, 0, 85)
      if (load <= 0) continue
      nHits++
      const forward = unit(sub(f, mul(hit.normal, dot(f, hit.normal))))
      const lateral = unit(sub(x, mul(hit.normal, dot(x, hit.normal))))
      const speed = dot(rel, forward)
      const mu = arena.friction(hit.collider) * wheel.def.grip
      const locked = wheel.efficiency < 0.1
      const test = arena.config.challenge
      const totalLimit = test === 1 ? 240 : test === 6 ? 340 : Infinity
      const availableDrive = Math.min((force * wheel.efficiency) / samples.length, totalLimit / rays)
      const coast = Math.abs(input.drive) + Math.abs(input.turn) < 0.025
      const acceleration = bound((desired - speed) * support * 8, Math.min(mu * load, availableDrive))
      const effort =
        input.brake || locked
          ? -speed * support * 22
          : coast
            ? -speed * support * 1.1
            : bound(acceleration - right * steering * support * 7.3, availableDrive)
      const sideload =
        -dot(rel, lateral) * support * (wheel.type === 'omni' ? 1.1 : Math.abs(input.turn) > 0.1 ? 3 : 8)
      const factor = Math.min(1, (mu * load) / Math.max(0.001, Math.hypot(effort, sideload)))
      const along = effort * factor
      const corner = sideload * factor
      const worldForce = add(mul(hit.normal, load), add(mul(forward, along), mul(lateral, corner)))
      measure(s, p, worldForce, mul(hit.normal, load), load)
      impulses.push({ force: mul(worldForce, dt), p, actor: wheel.body })
      s.load += load
      s.thrust += along
      wheel.displacement = bound((compression - travel) * flipped, 0.11)
      const slip =
        !input.brake && !locked && !coast && availableDrive > 0 ? (desired - speed) * (1 - factor) * 0.65 : 0
      rotation += locked ? 0 : (-(speed + slip) * flipped) / radius
      available ||=
        wheel.efficiency > 0.08 && bot.nodes.some((n) => n.live && motors.has(n.type) && n.efficiency > 0.05)
    }
    if (!nHits) wheel.displacement = 0
    const target = nHits ? rotation / nHits : force ? -desired / radius : wheel.omega * 0.995
    wheel.omega += (target - wheel.omega) * (input.brake ? 0.62 : 0.22)
    s.angle = (s.angle + wheel.omega * dt) % (Math.PI * 2)
    s.rpm = (wheel.omega * 30) / Math.PI
    s.active = Math.abs(s.thrust) > 3
  }
  for (const { force, p, actor } of impulses) actor.applyImpulseAtPoint(force, p, true)
  bot.activeDrive = available
}

export function flight(bot: Robot, arena: Arena) {
  const b = bot.body,
    input = bot.input,
    q = b.rotation()
  const up = rot(q, Y),
    lv = b.linvel(),
    av = rot(inv(q), b.angvel())
  const engines = bot.nodes.filter((n) => n.live && thrusters.has(n.type))
  if (!engines.length) return
  const mg = Math.max(0.1, arena.gravity) * bot.mass
  const capacity = engines.reduce((s, n) => s + n.def.force * n.available, 0)
  const vector = engines.some((n) => n.type === 'vector')
  const active = bot.hover || input.lift > 0
  const auto = !input.manual
  const factor = auto
    ? clamp((mg + bot.mass * (input.lift * 9 - lv.y * 2.6)) / Math.max(1, capacity))
    : clamp(0.48 + input.lift * 0.52)
  const ground = b.translation().y < 0.55
  const spin = auto ? bound(-input.turn * 1.9 - av.y * 0.85) : -input.turn
  const localUp = rot(inv(q), Y)
  const pitch = auto
    ? bound((localUp.z - (vector ? 0 : input.drive * 0.35)) * 2.1 - av.x * 0.65 + input.pitch)
    : input.pitch
  const roll = auto ? bound(-localUp.x * 2.1 - av.z * 0.65 + input.roll) : input.roll
  // Angular equilibrium feed-forward. Include mass carried by the joints;
  // shifting an implement changes the expected trim, even at idle.
  const weighted = engines.reduce((sum, n) => add(sum, mul(n.local, n.def.force * n.available)), v())
  const centre = mul(weighted, 1 / Math.max(1, capacity))
  let massMoment = mul(b.localCom(), b.mass())
  for (const part of bot.nodes)
    if (part.live)
      for (const m of part.motion) {
        const local = rot(inv(q), sub(m.body.worldCom(), b.translation()))
        massMoment = add(massMoment, mul(local, m.body.mass()))
      }
  const trim = sub(mul(massMoment, 1 / bot.mass), centre)
  const variance = (axis: 'x' | 'z') =>
    Math.max(
      0.065,
      engines.reduce((sum, n) => sum + (n.local[axis] - centre[axis]) ** 2 * n.def.force * n.available, 0) /
        Math.max(1, capacity),
    )
  const dx = variance('x'),
    dz = variance('z')
  for (const n of engines) {
    const s = n.state
    const arm = sub(n.local, centre)
    const effective = n.def.force * n.available
    const diff =
      (roll * arm.x - pitch * arm.z) * 0.42 +
      (auto ? factor * ((trim.x * arm.x) / dx + (trim.z * arm.z) / dz) : 0)
    let throttle = clamp(factor + diff)
    let axis = Y
    if (n.type === 'vector') {
      const localV = rot(inv(q), lv)
      const brakeX = auto ? bound(localV.x * 0.1, 0.25) : 0
      const brakeZ = auto && !input.drive ? bound(localV.z * 0.1, 0.25) : 0
      axis = unit(v(spin * arm.z * 0.27 - brakeX, 1, -input.drive * 0.46 - spin * arm.x * 0.27 - brakeZ))
      throttle = clamp(throttle / axis.y)
    }
    const thrust = active ? effective * throttle : 0
    s.thrust = thrust
    s.active = thrust > 0
    s.rpm = (n.def.speed * throttle * n.available * 30) / Math.PI
    s.angle = (s.angle + ((s.rpm * Math.PI) / 30) * dt) % (Math.PI * 2)
    clearMeasurements(s)
    if (thrust > 0) {
      const direction = rot(n.orientation, axis),
        point = n.pos
      measure(s, point, mul(direction, thrust))
      n.body.applyImpulseAtPoint(mul(direction, thrust * dt), point, true)
    }
  }
  if (ground && input.lift < 0 && Math.abs(lv.y) < 0.6) bot.hover = false
  bot.activeDrive ||=
    engines.some((n) => n.efficiency > 0.08) &&
    up.y > 0.08 &&
    engines.reduce((s, n) => s + n.def.force * n.efficiency, 0) > mg * 0.65
}
