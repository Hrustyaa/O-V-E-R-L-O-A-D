import type { PartState, V } from '../shared'
import { tuple, type V as Vector } from './math'

// Read-only local overlays. Keep point samples off the wire and out of saved recordings.
// Each new step allocates its own list. A stored snapshot never follows a mutable wheel.
export type ForceSample = {
  p: V // world metres, at application time
  force: V // world N, including lateral reaction at a contact
  reaction?: V // normal component N, wheel/track only
  load?: number // normal magnitude N
}
const measured = new WeakMap<PartState, ForceSample[]>()
export function clearMeasurements(s: PartState) {
  measured.delete(s)
}
export function measure(s: PartState, p: Vector, force: Vector, reaction?: Vector, load?: number) {
  let points = measured.get(s)
  if (!points) measured.set(s, (points = []))
  points.push({ p: tuple(p), force: tuple(force), reaction: reaction && tuple(reaction), load })
}
export function copyMeasurements(s: PartState, snapshot: PartState) {
  const points = measured.get(s)
  if (points) measured.set(snapshot, points)
}
export function measurements(s: PartState): readonly ForceSample[] | undefined {
  return s.detached ? undefined : measured.get(s)
}
