/** Signed distance from projected COM to the support polygon. Margins are
 * metres at rest on a horizontal floor, not dynamic roll-over probabilities. */
export type Foot = { x: number; z: number }
function turn(o: Foot, a: Foot, b: Foot) {
  return (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x)
}
function chain(sorted: Foot[]) {
  const h: Foot[] = []
  for (const p of sorted) {
    while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], p) <= 1e-9) h.pop()
    h.push(p)
  }
  h.pop()
  return h
}
export function hull(points: Foot[]) {
  if (points.length < 2) return points
  const sorted = [...points].sort((a, b) => a.x - b.x || a.z - b.z)
  return [...chain(sorted), ...chain(sorted.reverse())]
}
export function margin(points: Foot[], p: Foot) {
  if (points.length < 3) return 0
  let dist = Infinity
  let inside = true
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length]
    if (turn(a, b, p) < 0) inside = false
    const x = b.x - a.x,
      z = b.z - a.z
    const t = Math.min(1, Math.max(0, ((p.x - a.x) * x + (p.z - a.z) * z) / (x * x + z * z)))
    dist = Math.min(dist, Math.hypot(a.x + t * x - p.x, a.z + t * z - p.z))
  })
  return inside ? dist : -dist
}
