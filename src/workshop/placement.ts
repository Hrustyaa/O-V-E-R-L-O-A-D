import type { PartInstance, RobotBlueprint, V } from '../shared'
import { parts } from '../content'
import { connections, extent, GRID, validate } from './graph'
import { uid } from './ledger'

export type Pick = { id: string; point: V; normal: V }
export type Ghost = { part: PartInstance; moving: boolean }

export function component(type: string): PartInstance {
  return { id: uid(), type, p: [0, 0, 0], rot: [0, 0, 0], group: 1, direction: 1, limit: 1 }
}
export function axisStep(part: PartInstance, axis: number, sign: number) {
  const p = [...part.p] as V
  p[axis] += sign * GRID
  return { ...part, p }
}
export function spin(part: PartInstance, axis: number) {
  const rot = [...part.rot] as V
  rot[axis] = (rot[axis] + 1) % 4
  return { ...part, rot }
}
const snap = (v: number) => Math.round(v / GRID) * GRID

export function onFace(part: PartInstance, target: PartInstance, hit: Pick) {
  const size = extent(part),
    anchor = extent(target)
  const weights = hit.normal.map(Math.abs)
  const k = weights.indexOf(Math.max(...weights))
  const sign = Math.sign(hit.normal[k]) || 1
  const p = target.p.map((c, i) => {
    if (i === k) return c + (sign * (anchor[k] + size[k])) / 2
    // Start at the centre. A quarter-cell cursor offset preserves alignment
    // on odd-width parts, even when the centre lies on an eighth metre.
    return c + snap(hit.point[i] - c)
  }) as V
  return { ...part, p }
}
export function mirror(part: PartInstance): PartInstance {
  const [x, y, z] = part.p,
    [a, b, c] = part.rot
  return { ...part, id: part.id + '.m', p: [-x, y, z], rot: [a, (4 - (b % 4)) % 4, (4 - (c % 4)) % 4] }
}
export function previewParts(ghost: Ghost, reflect: boolean) {
  return !ghost.moving && reflect && ghost.part.p[0] !== 0 ? [ghost.part, mirror(ghost.part)] : [ghost.part]
}
export function assemble(bp: RobotBlueprint, items: PartInstance[]): RobotBlueprint {
  return { ...bp, parts: items, connections: connections(items) }
}
export function proposed(bp: RobotBlueprint, ghost: Ghost, reflect = false) {
  const part = ghost.part
  const items = ghost.moving
    ? bp.parts.map((p) => (p.id === part.id ? part : p))
    : [...bp.parts, ...previewParts(ghost, reflect)]
  return assemble(bp, items)
}
export function placementError(next: RobotBlueprint, g: Ghost, reflect: boolean, sandbox: boolean) {
  const issues = validate(next, sandbox)
  const fail = issues.find((code) =>
    ['limit', 'nodes', 'overweight', 'overbudget', 'overlap', 'bounds'].includes(code),
  )
  if (fail) return fail
  if (issues.includes('core') && parts[g.part.type].cat === 'core') return 'core'
  if (
    next.parts.length > 1 &&
    previewParts(g, reflect).some((p) => !next.connections.some((c) => c.a === p.id || c.b === p.id))
  ) {
    return issues.includes('mount') ? 'mount' : 'disconnect'
  }
  return undefined
}

/** For keyboard users: choose a legal first placement, then let pointer or
 * axis controls refine it. Prefer the selected socket and outward faces. */
export function initialPlacement(
  bp: RobotBlueprint,
  part: PartInstance,
  selected?: PartInstance,
  reflect = false,
  sandbox = false,
) {
  if (!bp.parts.length) return part
  const anchors = [...bp.parts].sort(
    (a, b) => Number(b.id === selected?.id) - Number(a.id === selected?.id) || b.p[1] - a.p[1],
  )
  const horizontal = ['track', 'wheel'].includes(parts[part.type].cat)
  const front = ['weapon', 'rotor'].includes(parts[part.type].cat)
  const axes = horizontal ? [1, -1] : front ? [-3, 2, 1, -1, 3, -2] : [2, 1, -1, 3, -3, -2]
  let first: PartInstance | undefined
  for (const anchor of anchors.slice(0, 12))
    for (const n of axes) {
      const normal: V = [0, 0, 0]
      normal[Math.abs(n) - 1] = Math.sign(n)
      const candidate = onFace(part, anchor, { id: anchor.id, point: anchor.p, normal })
      first ??= candidate
      const ghost = { part: candidate, moving: false }
      if (!placementError(proposed(bp, ghost, reflect), ghost, reflect, sandbox)) return candidate
    }
  return first ?? part
}
