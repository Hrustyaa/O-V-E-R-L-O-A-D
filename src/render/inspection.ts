import * as T from 'three'
import type { Dent, PartInstance, RobotRuntime, V } from '../shared'
import { rotate } from '../workshop/graph'

export interface Inspection {
  frame: RobotRuntime
  angle?: { yaw: number; pitch: number }
}

// Both sides look at the same damaged face, including rear and underside hits.
// The oblique view makes the depth of a depression visible against its rim.
export function inspectionAngle(part?: PartInstance) {
  const dents = part?.wear?.dents
  if (!part || !dents?.length) return
  // Several overlapping dents can make a larger fold than a single deeper hit.
  const overlap = (a: Dent) =>
    dents.reduce((sum, b) => {
      const distance = Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1], a.p[2] - b.p[2])
      return sum + b.depth * Math.max(0, 1 - distance / Math.max(0.001, b.radius))
    }, 0)
  const hit = dents.reduce((a, b) => (overlap(a) >= overlap(b) ? a : b))
  const [x, y, z] = rotate(hit.p, part.rot)
  const [nx, ny, nz] = rotate(hit.n, part.rot)
  const side = x - nx * 0.35
  const front = z - nz * 0.35
  const azimuth = Math.abs(side) > Math.abs(front) * 1.6 ? 1.05 : 0.52
  const yaw = (side < 0 ? -1 : 1) * (front > 0 ? azimuth : Math.PI - azimuth)
  const pitch = ny > 0.65 && y < 0 && Math.abs(z) < 0.2 ? -0.46 : ny < -0.55 ? 0.46 : 0.56
  return { yaw, pitch, hit }
}

// Presentation gain only. The simulation's Dent, collider and reported mm stay unchanged.
export function inspectionGain(material: string) {
  return material === 'steel' ? 1.7 : material === 'alloy' ? 1.8 : 1
}

// A pressed centre, sloped shoulders and a narrow return at the edge of the fold.
// The profile is evaluated in the original skin so overlapping hits cannot migrate.
export function inspectionProfile(x: number) {
  const crease = T.MathUtils.smoothstep(x, 0.14, 0.91)
  const lip = Math.sin(Math.PI * T.MathUtils.smoothstep(x, 0.68, 1))
  return 1 - 0.78 * crease - 0.22 * x - 0.095 * lip
}

// Convex collision proxies can be above a sloping panel or between bevels.
// Project to the nearest triangle facing the hit, within its recorded footprint.
// Work in mesh coordinates, including the two separate jaw pivots.
export function surfaceDents(mesh: T.Mesh, hits: Dent[]) {
  const geometry = mesh.geometry
  const positions = geometry.attributes.position
  const index = geometry.index!
  const tri = new T.Triangle()
  const normal = new T.Vector3(),
    closest = new T.Vector3()
  const projected: Dent[] = []
  for (const hit of hits) {
    const p = new T.Vector3(...hit.p).sub(mesh.position)
    const n = new T.Vector3(...hit.n).normalize()
    // A proxy can sit inside several layers. The first facing sheet on the
    // incoming ray is the visible skin, even if a hidden plate is nearer.
    const ray = new T.Ray(p.clone().addScaledVector(n, -hit.radius - 0.04), n)
    let front = Infinity
    let best = Infinity
    const delta = new T.Vector3()
    const centre = new T.Vector3()
    for (let i = 0; i < index.count; i += 3) {
      tri.setFromAttributeAndIndices(positions, index.getX(i), index.getX(i + 1), index.getX(i + 2))
      if (tri.getNormal(normal).dot(n) > -0.15) continue
      if (ray.intersectTriangle(tri.a, tri.b, tri.c, true, closest)) {
        const along = delta.subVectors(closest, p).dot(n)
        // Only prefer a ray hit outside the proxy. On glancing blows a
        // deeper intersection can be a distant face of the same sheet.
        if (along <= 0 && along < front) {
          front = along
          centre.copy(closest)
        }
      }
      if (Number.isFinite(front)) continue
      tri.closestPointToPoint(p, closest)
      const dist = closest.distanceToSquared(p)
      if (dist >= best) continue
      // Give the normal a little clearance for sloped proxy geometry without
      // moving the centre sideways onto an unrelated neighbouring feature.
      const along = delta.subVectors(closest, p).dot(n)
      if (dist - along * along > hit.radius ** 2 || Math.abs(along) > hit.radius + 0.04) continue
      centre.copy(closest)
      best = dist
    }
    if (Number.isFinite(front) || Number.isFinite(best)) projected.push({ ...hit, p: centre.toArray() as V })
  }
  return projected
}

// Split only long edges near contacts before the inspection mesh is uploaded.
// Interpolate all Forge attributes together so stripes and decals fold with the
// sheet. Indexed midpoint sharing prevents cracks within a continuous surface.
export function refineContacts(geometry: T.BufferGeometry, dents: Dent[], isolated: boolean) {
  if (!dents.length) return
  const original = geometry.attributes.position
  const pos = Array.from(original.array)
  const old = geometry.index!.array
  const next: number[] = []
  const mids = new Map<number, number>()
  const limit = isolated ? 7000 : 1500
  const parents: number[] = []
  let spacing = Math.max(
    isolated ? 0.024 : 0.052,
    Math.hypot(...dents.map((d) => d.radius)) * (isolated ? 0.105 : 0.2),
  )
  const edge = new T.Line3(),
    nearest = new T.Vector3()
  const areas = dents.map((d) => ({ centre: new T.Vector3(...d.p), radius: d.radius }))
  function score(i: number, j: number) {
    edge.start.fromArray(pos, 3 * i)
    edge.end.fromArray(pos, 3 * j)
    const len = edge.distanceSq()
    if (len <= spacing * spacing) return 0
    for (const { centre, radius } of areas) {
      edge.closestPointToPoint(centre, true, nearest)
      if (nearest.distanceToSquared(centre) < (radius + Math.sqrt(len) * 0.5) ** 2) return len
    }
    return 0
  }
  function split(a: number, b: number, c: number) {
    if (mids.size >= limit) return
    const ab = score(a, b),
      bc = score(b, c),
      ca = score(c, a)
    const longest = Math.max(ab, bc, ca)
    if (!longest) {
      next.push(a, b, c)
      return
    }
    if (longest === bc) [a, b, c] = [b, c, a]
    else if (longest === ca) [a, b, c] = [c, a, b]
    const key = Math.min(a, b) * 0x100000000 + Math.max(a, b)
    let mid = mids.get(key)
    if (mid === undefined) {
      mid = pos.length / 3
      mids.set(key, mid)
      parents.push(a, b)
      for (let i = 0; i < 3; i++) pos.push((pos[3 * a + i] + pos[3 * b + i]) * 0.5)
    }
    split(a, mid, c)
    split(mid, b, c)
  }
  // Exceeding the budget must not leave half a seam subdivided. Retry at a
  // coarser spacing across all layers, including the very last decal.
  do {
    pos.length = original.array.length
    next.length = parents.length = 0
    mids.clear()
    for (let i = 0; i < old.length && mids.size < limit; i += 3) split(old[i], old[i + 1], old[i + 2])
    spacing *= 1.5
  } while (mids.size >= limit)
  if (!mids.size) return
  geometry.setIndex(next)
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  for (const [name, attr] of Object.entries(geometry.attributes)) {
    if (name === 'position') continue
    const size = attr.itemSize
    const values = new Float32Array((original.count + mids.size) * size)
    values.set(attr.array)
    let at = attr.array.length
    for (let i = 0; i < parents.length; i += 2)
      for (let j = 0; j < size; j++)
        values[at++] = (values[parents[i] * size + j] + values[parents[i + 1] * size + j]) * 0.5
    geometry.setAttribute(name, new T.BufferAttribute(values, size))
  }
}
