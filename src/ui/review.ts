import type { ImpactEvent, RobotBlueprint, ReplayFrame, Lang } from '../shared'
import type { Recording } from '../replay'
import { parts } from '../catalog'

function snapshot(frame: ReplayFrame | undefined, index: number, part: string) {
  const robot = frame?.robots[index]
  const state = robot?.parts.find((p) => p.id === part)
  if (!state || !frame || !robot) return
  return {
    state,
    tick: frame.tick,
    links: robot.connections?.filter((l) => l.a === part || l.b === part) ?? [],
  }
}
const keyModules = ['wheel', 'track', 'rotor', 'weapon', 'motor', 'thrust', 'core', 'battery']
// Only use frames in this recording. A prior key can precede the impact by several ticks.
export function analyzeStrike(record: Recording, index?: number, id?: string) {
  let best: { event: ImpactEvent; frame: ReplayFrame; score: number } | undefined
  const specs = record.config.robots.map((bp) => new Map(bp.parts.map((s) => [s.id, s])))
  for (const frame of record.frames)
    for (const event of frame.events) {
      if ((index !== undefined && event.robot !== index) || (id && event.part !== id)) continue
      const spec = specs[event.robot]?.get(event.part)
      if (!spec || !parts[spec.type] || !Number.isFinite(event.impulse)) continue
      const lost = event.kind === 'detach'
      if (lost && !frame.robots[event.robot]?.parts.some((p) => p.id === event.part && p.detached)) continue
      const contact = event.kind === 'impact' || event.kind === 'contact'
      if (!lost && !contact && (!id || event.damage <= 0)) continue
      const priority = lost ? (keyModules.includes(parts[spec.type].cat) ? 3 : 2) : contact ? 1 : 0
      // Last loss in the highest tier, otherwise the strongest measured strike.
      const score = priority + (lost ? 0 : Math.max(0, event.impulse) / (Math.max(0, event.impulse) + 1))
      if (
        !best ||
        score > best.score ||
        (score === best.score &&
          (event.tick > best.event.tick || (event.tick === best.event.tick && event.robot === record.player)))
      )
        best = { event, frame, score }
    }
  if (!best) return
  const { event, frame } = best
  const i = event.robot
  const spec = specs[i].get(event.part)!
  const previous = record.frames.findLast((f) => f.tick < event.tick)
  const before = snapshot(previous, i, event.part),
    after = snapshot(frame, i, event.part)
  const lost = event.kind === 'detach'
  const source = lost
    ? frame.events.findLast(
        (e) =>
          e.robot === i &&
          e.tick === event.tick &&
          e.part === event.part &&
          e.kind !== 'landing' &&
          e.kind !== 'detach' &&
          e.impulse === event.impulse,
      )
    : event
  const contact =
    source &&
    Array.isArray(source.p) &&
    Array.isArray(source.n) &&
    ['contact', 'impact', 'crush', 'wear'].includes(source.kind)
      ? source
      : undefined
  const simultaneous = Array.from(
    new Set(
      frame.events
        .filter(
          (e) =>
            e.tick === event.tick &&
            e.robot === i &&
            e.kind === 'detach' &&
            e.part !== event.part &&
            specs[i].has(e.part) &&
            frame.robots[i].parts.some((p) => p.id === e.part && p.detached),
        )
        .map((e) => e.part),
    ),
  )
  const links = after?.links
    .map((link) => {
      const old = before?.links.find((x) => x.id === link.id)?.health
      return { id: link.id, old, health: link.health, drop: old === undefined ? 0 : old - link.health }
    })
    .sort((a, b) => b.drop - a.drop)
  const link = links?.[0]
  return { event, contact, before, after, link, lost, simultaneous, spec, def: parts[spec.type] }
}
export type Analysis = NonNullable<ReturnType<typeof analyzeStrike>>
export function explain(info: Analysis, lang: Lang) {
  const t = (ru: string, en: string) => (lang === 'ru' ? ru : en)
  const { lost, def, after } = info
  const rolling = ['wheel', 'track', 'motor', 'thrust'].includes(def.cat)
  const mechanism = def.cat === 'rotor' || def.cat === 'weapon'
  const finding = lost
    ? after?.state.hp === 1
      ? t('Связь с ядром потеряна. Оболочка уцелела.', 'Path to core lost. Shell survived.')
      : after && after.state.hp > 0
        ? t('Связь с ядром потеряна. Оболочка повреждена.', 'Path to core lost. Shell damaged.')
        : t('Модуль отделился от корпуса.', 'Module separated from chassis.')
    : info.link?.health === 0 && info.link.drop > 0 && after?.state.hp === 1
      ? t('Крепление разрушено. Оболочка цела.', 'Mount broken. Shell intact.')
      : info.event.kind === 'heat'
        ? t('Повреждение от нагрева.', 'Thermal damage.')
        : after?.state.hp === 0
          ? t('Оболочка разрушена.', 'Shell destroyed.')
          : info.event.damage > 0
            ? t('Оболочка повреждена.', 'Shell damaged.')
            : t('Контакт без записанного урона оболочке.', 'No shell damage recorded for this contact.')
  const advice = lost
    ? t('Проверьте второй путь крепления к ядру.', 'Check for a second mounting path to the core.')
    : rolling
      ? t('Сравните защиту ходовой на полигоне.', 'Test drive protection in the lab.')
      : mechanism
        ? t('Проверьте опору механизма и его вылет.', 'Check the mount and overhang in the lab.')
        : t('Сравните защиту и массу на полигоне.', 'Compare protection and mass in the lab.')
  return { finding, advice }
}
export const percentage = (value: number | undefined) => (value == null ? '—' : Math.round(value * 100) + '%')

// Consumed once by the matching garage. This handoff never persists or grants rewards.
let pending: { bp: string; part: string; type: string; note: string } | undefined
export function offerReview(bp: RobotBlueprint, info: Analysis | undefined, lang: Lang) {
  pending = info
    ? {
        bp: bp.id,
        part: info.spec.id,
        type: info.spec.type,
        note: info.def[lang] + ' · ' + explain(info, lang).advice,
      }
    : undefined
}
export function takeReview(bp: RobotBlueprint) {
  const current = pending
  pending = undefined
  return current &&
    bp.id === current.bp &&
    bp.parts.some((x) => x.id === current.part && x.type === current.type)
    ? { part: current.part, note: current.note }
    : undefined
}
