import type { Recording } from '../replay'
import type { Connection, PartState, RobotBlueprint, RobotRuntime } from '../shared'
import { stateOf } from '../vision'

export type Diagnosis = 'shell' | 'critical' | 'link' | 'failed' | 'detached'

function condition(state: PartState, links: Connection[]): Diagnosis | undefined {
  const status = stateOf(state)
  if (status === 'detached' || status === 'failed' || status === 'critical') return status
  if (status === 'worn' || state.dents.length) return 'shell'
  if (links.some((l) => l.health < 1)) return 'link'
}

// Rapier reports transforms in world space. Compare the assembly in its common
// blueprint pose, retaining measured dents and fixed-mount offsets. Detached pieces set the
// original bounding box and camera fit but are hidden on the assembled model.
function inspection(bp: RobotBlueprint, bot: RobotRuntime, tick: number) {
  const states = new Map(bot.parts.map((s) => [s.id, s]))
  const hidden: string[] = []
  const model = {
    ...bp,
    id: 'damage-review',
    parts: bp.parts.map((spec) => {
      const wear = states.get(spec.id)
      if (!wear || wear.detached) hidden.push(spec.id)
      return { ...spec, wear }
    }),
    connections: bot.connections ?? [],
  }
  const readings = new Map(
    bot.parts.map((state) => {
      const links = model.connections.filter((l) => l.a === state.id || l.b === state.id)
      return [state.id, { state, links, issue: condition(state, links) }]
    }),
  )
  return { model, readings, tick, hidden, mass: bot.mass, frame: bot }
}

export function compareDamage(record: Recording) {
  const { config, frames, player } = record
  const bp = config.robots[player]
  const view = (key: (typeof frames)[number]) => inspection(bp, key.robots[player], key.tick)
  // Recorder keeps the first key outside the rolling seek window for long labs.
  // Earlier v1 files fall back to the oldest available key, labelled by tick.
  const before = view(record.initial ?? frames[0])
  const after = view(frames.at(-1)!)
  const affected = bp.parts.filter((p) => after.readings.get(p.id)?.issue)
  return { before, after, affected }
}

export type DamagePair = ReturnType<typeof compareDamage>

export function damageView(view: DamagePair['after'], id?: string) {
  const part = view.model.parts.find((p) => p.id === id)
  if (!part) return { model: view.model, hidden: view.hidden }
  // Inspection on a workbench is deliberately separate from assembly visibility.
  const model: RobotBlueprint = {
    ...view.model,
    id: 'damage-module',
    // Garage already centres the selected spec. Its original Z and rotation
    // determine which face receives the plate finish and local dent marks.
    parts: [part],
    connections: [],
  }
  return { model, hidden: part.wear ? [] : [part.id] }
}

export function damagedLink(pair: DamagePair, id: string) {
  const old = pair.before.readings.get(id)?.links
  const links = pair.after.readings.get(id)?.links
  if (!links?.length) return
  const weakest = links.reduce((a, b) => (a.health <= b.health ? a : b))
  return { id: weakest.id, before: old?.find((l) => l.id === weakest.id)?.health, after: weakest.health }
}

export function reading(n?: number) {
  if (n === undefined) return '—'
  // Don't round a small but recorded loss back up to an intact 100%.
  if (n < 1 && n >= 0.9995) return '>99.9%'
  if (n > 0 && n < 0.0005) return '<0.1%'
  return (n * 100).toFixed(1) + '%'
}
