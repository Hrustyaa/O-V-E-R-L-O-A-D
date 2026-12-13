import { catalog, parts, presets } from '../content'
import type { ReplayFrame, RobotBlueprint, Wear } from '../shared'
import { islands } from './graph'
import { check, count, id, numberIn } from './check'
import { book, roll, type Transaction } from './ledger'

export interface Tournament {
  rounds: number[][]
  won: boolean
  finished: boolean
}
interface Bay {
  current: RobotBlueprint
  saved: RobotBlueprint[]
}
export interface Profile extends Bay {
  version: 1
  revision: number
  demo: boolean
  otherBay: Bay
  credits: number
  inventory: Record<string, number>
  damage: Record<string, Wear>
  fasteners: Record<string, number>
  wins: number
  matches: number
  completed: number[]
  tournament: Tournament | null
  freeCases: number
  transactions: Transaction[]
  history: { id: string; robot: string; score: number; won: boolean; reward: number }[]
}

export function counts(bp: RobotBlueprint) {
  const map: Record<string, number> = {}
  for (const p of bp.parts) map[p.type] = (map[p.type] ?? 0) + 1
  return map
}

export function freshProfile(): Profile {
  const inventory: Record<string, number> = {}
  for (const bp of presets.slice(0, 4))
    for (const [key, n] of Object.entries(counts(bp))) {
      inventory[key] = Math.max(inventory[key] ?? 0, n)
    }
  for (const key of ['wheel', 'block', 'panel', 'plate', 'brace', 'cooler', 'beam', 'bumper']) {
    inventory[key] = (inventory[key] ?? 0) + 2
  }
  return {
    version: 1,
    revision: 0,
    demo: false,
    inventory,
    credits: 2500,
    damage: {},
    fasteners: {},
    matches: 0,
    wins: 0,
    completed: [],
    tournament: null,
    transactions: [],
    history: [],
    freeCases: 1,
    current: structuredClone(presets[1]),
    saved: [],
    otherBay: { current: structuredClone(presets[1]), saved: [] },
  }
}

export function switchBay(profile: Profile, demo: boolean) {
  if (profile.demo === demo) return
  const { current, saved } = profile
  Object.assign(profile, profile.otherBay, { demo, otherBay: { current, saved } })
}

export function missing(profile: Profile, bp = profile.current) {
  if (profile.demo) return {}
  const result: Record<string, number> = {}
  for (const [key, n] of Object.entries(counts(bp))) {
    const delta = n - (profile.inventory[key] ?? 0)
    if (delta > 0) result[key] = delta
  }
  return result
}
export function cost(order: Record<string, number>) {
  let total = 0
  for (const [key, n] of Object.entries(order)) {
    check(Object.hasOwn(parts, key))
    total += parts[key].price * numberIn(n, 1, 144, true)
  }
  return total
}
export function missingCost(profile: Profile, bp = profile.current) {
  return cost(missing(profile, bp))
}

export function purchase(profile: Profile, order: Record<string, number>, key: string) {
  return book(profile, key, (draft) => {
    const delta = -cost(order)
    check(delta < 0)
    for (const [type, n] of Object.entries(order)) draft.inventory[type] = (draft.inventory[type] ?? 0) + n
    return { kind: 'buy', delta }
  })
}

// Each physical copy occupies a numbered stock slot. A design references
// stock by type and stable part-ID order. Editing, exporting or copying the
// blueprint does not erase the wear on that physical inventory.
export function slots(bp: RobotBlueprint) {
  const slots = new Map<string, string>(),
    index: Record<string, number> = {}
  for (const part of [...bp.parts].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    const n = (index[part.type] = (index[part.type] ?? 0) + 1)
    slots.set(part.id, part.type + ':' + n)
  }
  return slots
}

// A joint belongs to the two inventory slots it connects. Keeping it outside
// the clean blueprint prevents either replay or a design export resetting wear.
function joint(a: string, b: string, stock: Map<string, string>) {
  return [stock.get(a), stock.get(b)].sort().join('|')
}
function unmount(profile: Profile, slot: string) {
  delete profile.damage[slot]
  for (const key of Object.keys(profile.fasteners))
    if (key.split('|').includes(slot)) delete profile.fasteners[key]
}

export function battleBlueprint(profile: Profile, bp = profile.current): RobotBlueprint {
  const stock = slots(bp)
  const connections = bp.connections.map((link) => ({
    ...link,
    health: profile.demo ? 1 : (profile.fasteners[joint(link.a, link.b, stock)] ?? 1),
  }))
  return {
    ...bp,
    connections,
    parts: bp.parts.map((p) => {
      const wear = profile.demo ? undefined : profile.damage[stock.get(p.id)!]
      return { ...p, wear: wear ? structuredClone(wear) : undefined }
    }),
  }
}
export function needsRepair(profile: Profile, bp = profile.current) {
  const live = battleBlueprint(profile, bp)
  if (live.parts.some((p) => p.wear && (p.wear.detached || !p.wear.hp || !p.wear.function))) return true
  return live.connections.some((link) => link.health <= 0) && islands(live.parts, live.connections).length > 1
}

export function basic(bp: RobotBlueprint) {
  return (
    bp.id === presets[0].id &&
    bp.parts.length === presets[0].parts.length &&
    bp.parts.every((p, i) => p.type === presets[0].parts[i].type)
  )
}
export function serviceCost(type: string, wear?: Wear) {
  if (!wear) return 0
  const severity = wear.detached ? 1 : Math.max(0.03, 1 - wear.hp, 1 - wear.function)
  return Math.max(1, Math.ceil(parts[type].price * 0.18 * severity))
}
export function repairCost(profile: Profile, bp = profile.current, partId?: string) {
  if (profile.demo || basic(bp)) return 0
  const stock = slots(bp)
  return bp.parts.reduce(
    (n, p) => (partId && partId !== p.id ? n : n + serviceCost(p.type, profile.damage[stock.get(p.id)!])),
    0,
  )
}
export function service(profile: Profile, key: string, partId?: string, replace = false) {
  return book(profile, key, (draft) => {
    const bp = draft.current
    const stock = slots(bp)
    if (replace) {
      const target = bp.parts.find((p) => p.id === partId)
      check(target)
      const slot = stock.get(target.id)!
      check(draft.damage[slot])
      let spare = 0
      for (let i = counts(bp)[target.type] + 1; i <= draft.inventory[target.type]; i++) {
        if (!draft.damage[target.type + ':' + i]) {
          spare = i
          break
        }
      }
      check(spare, 'missingPart')
      draft.damage[target.type + ':' + spare] = draft.damage[slot]
      unmount(draft, slot)
      return { kind: 'replace', delta: 0, item: target.type }
    }
    const delta = -repairCost(draft, bp, partId)
    for (const [part, slot] of stock) if (!partId || partId === part) unmount(draft, slot)
    return { kind: 'repair', delta }
  })
}
export function repairStock(profile: Profile, key: string, slot: string) {
  return book(profile, key, (draft) => {
    const wear = draft.damage[slot]
    check(wear)
    const type = slot.split(':')[0]
    unmount(draft, slot)
    return { kind: 'repair', delta: -serviceCost(type, wear), item: type }
  })
}

export const pools = [
  {
    ru: 'Сталь',
    en: 'Steel',
    price: 100,
    items: ['brace', 'plate', 'armor', 'roof', 'side', 'wedge', 'beam', 'bumper'],
  },
  {
    ru: 'Привод',
    en: 'Drive',
    price: 180,
    items: ['torque', 'speed', 'rubber', 'omni', 'track', 'crawler', 'power', 'cooler'],
  },
  {
    ru: 'Реактор',
    en: 'Reactor',
    price: 320,
    items: ['thruster', 'vector', 'fan', 'gyro', 'magnet', 'horizontal', 'claw', 'hammer'],
  },
]

export function openCase(profile: Profile, pool: number, key: string) {
  return book(profile, key, (draft) => {
    const group = pools[count(pool, pools.length - 1)]
    let delta = -group.price
    if (draft.freeCases > 0) {
      draft.freeCases--
      delta = 0
    }
    const type = group.items[roll(group.items.length)]
    draft.inventory[type] = (draft.inventory[type] ?? 0) + 1
    return { kind: 'case', delta, item: type }
  })
}
export function award(
  profile: Profile,
  matchId: string,
  bp: RobotBlueprint,
  frame: ReplayFrame,
  player = 0,
  bonus = 0,
) {
  if (profile.demo) return 0
  check(frame.done)
  return book(profile, 'm:' + id(matchId), (draft) => {
    const robot = frame.robots[player]
    check(robot)
    const won = frame.winner === player
    const score = Math.max(0, Math.round(robot.score))
    const reward = 180 + (won ? 200 : 0) + Math.min(240, score) + count(bonus)
    const stock = slots(bp)
    for (const part of robot.parts) {
      const slot = stock.get(part.id)
      if (!slot) continue
      if (part.hp < 1 || part.function < 1 || part.detached || part.dents.length) {
        draft.damage[slot] = {
          hp: Math.max(0, part.hp),
          function: Math.max(0, part.function),
          detached: part.detached,
          dents: structuredClone(part.dents),
        }
      }
    }
    for (const link of robot.connections) {
      if (!stock.has(link.a) || !stock.has(link.b)) continue
      const key = joint(link.a, link.b, stock)
      if (link.health < 1 && key.split('|').some((s) => draft.damage[s])) draft.fasteners[key] = link.health
      else delete draft.fasteners[key]
    }
    draft.matches++
    if (won) draft.wins++
    if (draft.matches % 3 === 0) draft.freeCases++
    draft.history.unshift({ id: matchId, robot: bp.name, score, won, reward })
    draft.history = draft.history.slice(0, 64)
    return { kind: 'match', delta: reward }
  }).delta
}

export function fullStock(profile: Profile, type: string) {
  return profile.demo ? Infinity : (profile.inventory[type] ?? 0)
}

export function totalStock(profile: Profile) {
  return catalog.reduce((n, d) => n + (profile.inventory[d.id] ?? 0), 0)
}
