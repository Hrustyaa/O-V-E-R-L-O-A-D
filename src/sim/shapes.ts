import R from '@dimforge/rapier3d-compat'
import { v, mul, angle, X, Y, Z, type V } from './math'

export const rotors = new Set(['horizontal', 'vertical', 'drum', 'saw', 'turret'])
export const arms = new Set(['hammer', 'axe', 'lifter', 'flipper', 'hinge'])
export const sliders = new Set(['piston', 'ram', 'spring'])
export const grippers = new Set(['arm', 'claw'])
export const mobile = new Set([...rotors, ...arms, ...sliders, ...grippers])
export const tracks = new Set(['track', 'crawler'])
export const wheels = new Set(['wheel', 'small', 'rubber', 'omni', 'big', ...tracks])
export const thrusters = new Set(['thruster', 'vector', 'fan'])
export const motors = new Set(['motor', 'torque', 'speed'])
export const cells = new Set(['cell', 'power', 'pack'])
export const cores = new Set(['core', 'armored'])
export const free = v()
const list = (vs: V[]) => new Float32Array(vs.flatMap((a) => [a.x, a.y, a.z]))

function wedge(x: number, y: number, z: number) {
  const points = [-1, 1].flatMap((sign) => [
    v(x * sign, -y, -z),
    v(x * sign, -y, z),
    v(x * sign, y, z),
    v(x * sign, -y * 0.8, -z),
  ])
  return R.ColliderDesc.convexHull(list(points))!
}
// Collision shape origin is the part centre. The joint pivot is separate.
// Convex proxies only: thin teeth use a compound, large panels a rounded box.
export function shape(id: string, size: V, bend = 0) {
  const { x, y, z } = mul(size, 0.493)
  if (id === 'wedge' || id === 'flipper' || id === 'lifter') return wedge(x, y, z)
  if (wheels.has(id) && !tracks.has(id)) {
    return R.ColliderDesc.cylinder(x, y).setRotation(angle(Z, Math.PI / 2))
  }
  if (id === 'horizontal' || id === 'turret')
    return R.ColliderDesc.compound(
      [new R.Cylinder(y * 0.9, x * 0.8), new R.Cuboid(x, y, x * 0.125), new R.Cuboid(x * 0.125, y, x)],
      [v(), v(), v()],
      [angle(Y, 0), angle(Y, 0), angle(Y, 0)],
    )
  if (id === 'drum' || id === 'saw' || id === 'vertical') {
    const r = Math.min(y, z)
    return R.ColliderDesc.compound(
      [
        new R.Cylinder(x, r * (id === 'saw' ? 0.96 : 0.84)),
        new R.Cuboid(x, r, r * 0.15),
        new R.Cuboid(x, r * 0.15, r),
      ],
      [v(), v(), v()],
      [angle(Z, Math.PI / 2), angle(Y, 0), angle(Y, 0)],
    )
  }
  if (id === 'hammer' || id === 'axe') {
    const head = id === 'hammer' ? x : x * 0.62
    return R.ColliderDesc.compound(
      [new R.Cuboid(x * 0.29, y * 0.38, z * 0.74), new R.Cuboid(head, y, z * 0.26)],
      [v(0, 0, z * 0.26), v(0, 0, -z * 0.74)],
      [angle(X, 0), angle(X, 0)],
    )
  }
  if (grippers.has(id)) {
    return R.ColliderDesc.compound(
      [new R.Cuboid(x * 0.1, y, z * 0.89), new R.Cuboid(x * 0.19, y, z * 0.11)],
      [v(0, 0, z * 0.11), v(0, 0, -z * 0.89)],
      [angle(X, 0), angle(X, 0)],
    )
  }
  const r = Math.min(0.024, x * 0.25, y * 0.25, z * 0.25)
  const compression = 1 - bend * 0.13
  return R.ColliderDesc.roundCuboid(x * compression - r, y * compression - r, z * compression - r, r)
}
