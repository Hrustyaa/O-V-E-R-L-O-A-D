import { parts } from '../catalog'
import type { Lang, PartState, RobotBlueprint, RobotRuntime } from '../shared'
import type { NoticeItem } from '../impactPresentation'
import { stateOf } from '../vision'

export function mechanismStatus(part: PartState, energy: number, lang: Lang) {
  const t = (ru: string, en: string) => (lang === 'ru' ? ru : en)
  if (part.detached) return t('ОТРЫВ', 'DETACHED')
  if (stateOf(part) === 'failed') return t('ОТКАЗ', 'FAILED')
  if (energy <= 0) return t('НЕТ ЭНЕРГИИ', 'NO ENERGY')
  if (part.active) return t('АКТИВНО', 'ON')
}

// An alert describes just this module on the observed machine. A lost wheel
// says nothing about the motors, and a free rotor can still carry angular speed.
export function noticeText(item: NoticeItem, bp: RobotBlueprint, bot: RobotRuntime, lang: Lang) {
  const t = (ru: string, en: string) => (lang === 'ru' ? ru : en)
  const { event, link, reason } = item
  if (link)
    return {
      title:
        reason === 'broken'
          ? t('Обрыв крепления', 'Mount broken')
          : t('Крепление ослаблено', 'Mount weakened'),
      part: link.a + ' ↔ ' + link.b,
      detail: t('Обе детали на корпусе', 'Both parts still attached'),
    }
  const spec = bp.parts.find((p) => p.id === event.part)!
  const state = bot.parts.find((p) => p.id === event.part)!
  const def = parts[spec.type]
  const part = spec.id + ' · ' + def[lang]
  if (reason === 'detached') {
    const support = def.cat === 'wheel' || def.cat === 'track'
    const side = spec.p[0] - (bp.parts.find((p) => parts[p.type].cat === 'core')?.p[0] ?? 0)
    const detail = support
      ? side < 0
        ? t('Потеря опоры слева', 'Left support lost')
        : side > 0
          ? t('Потеря опоры справа', 'Right support lost')
          : t('Потеря опоры', 'Support lost')
      : state.hp === 1
        ? t('Оболочка цела · связь с ядром потеряна', 'Shell intact · path to core lost')
        : t('Модуль отделился от корпуса', 'Module separated from chassis')
    return { title: t('Отрыв', 'Detached'), part, detail }
  }
  if (reason === 'failed')
    return {
      title:
        state.hp === 0
          ? t('Оболочка разрушена', 'Shell destroyed')
          : t('Отказ механизма', 'Mechanism failure'),
      part,
      detail:
        bot.out === 'core' && def.cat === 'core'
          ? t('Управление отключено', 'Controls disabled')
          : t('Деталь осталась на корпусе', 'Part still attached'),
    }
  return {
    title:
      reason === 'heat' ? t('Тепловой урон', 'Thermal damage') : t('Повреждение оболочки', 'Shell damage'),
    part,
    detail: state.active
      ? t('Механизм активен', 'Mechanism active')
      : t('Деталь осталась на корпусе', 'Part still attached'),
  }
}
