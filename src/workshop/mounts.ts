import type { PartInstance, RobotBlueprint, V } from '../shared'
import { extent } from './graph'
import { type Ghost, onFace, placementError, proposed } from './placement'

export type Mount = { p: V; axis: V; active: boolean }

// Contacts are the actual attachment patch centres chosen by graph.scan, in local metres.
// For a wheel this matters even if several adjacent faces touch the axle.
export function activeMounts(bp: RobotBlueprint, pieces: PartInstance[]): Mount[] {
  const result: Mount[] = []
  for (const part of pieces) {
    const size = extent(part)
    for (const edge of bp.connections) {
      if (edge.a !== part.id && edge.b !== part.id) continue
      const axis: V = [0, 0, 0]
      const k = edge.p.findIndex((x, i) => Math.abs(Math.abs(x - part.p[i]) - size[i] / 2) < 1e-5)
      if (k === -1) continue
      axis[k] = Math.sign(part.p[k] - edge.p[k])
      result.push({ p: edge.p, axis, active: true })
    }
  }
  return result
}

// Offer a bounded sample of centred, legal alternatives. The user may still place
// off-centre by pointing at a face. Scan only on type/rotation changes, not on hover.
export function alternatives(
  bp: RobotBlueprint,
  ghost: Ghost,
  reflect: boolean,
  sandbox: boolean,
  selected?: string,
) {
  const options: { position: V; mark: Mount }[] = []
  const anchors = bp.parts
    .filter((p) => p.id !== ghost.part.id)
    .sort((a, b) => Number(b.id === selected) - Number(a.id === selected) || b.p[1] - a.p[1])
  const budget = bp.parts.length > 50 ? 3 : 9
  for (const anchor of anchors.slice(0, budget)) {
    for (const face of [2, 1, -1, -3, 3, -2]) {
      const normal: V = [0, 0, 0]
      normal[Math.abs(face) - 1] = Math.sign(face)
      const part = onFace(ghost.part, anchor, { id: anchor.id, point: anchor.p, normal })
      if (options.some((opt) => samePosition(opt.position, part.p))) continue
      const test = { ...ghost, part }
      const candidate = proposed(bp, test, reflect)
      if (placementError(candidate, test, reflect, sandbox)) continue
      const mark = activeMounts(candidate, [part]).find((m) => samePosition(m.axis, normal))
      if (!mark) continue
      options.push({ position: part.p, mark: { ...mark, active: false } })
      if (options.length === 6) return options
    }
  }
  return options
}

export function samePosition(a: V, b: V) {
  return a.every((n, i) => n === b[i])
}
