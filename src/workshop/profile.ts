import { useSyncExternalStore } from 'react'
import { parts } from '../content'
import type { Dent, ReplayFrame, RobotBlueprint, Wear } from '../shared'
import { array, check, count, id, label, numberIn, object } from './check'
import { award, freshProfile, service, switchBay, type Profile, type Tournament } from './economy'
import { parseBlueprint, vector } from './graph'
import { readTransaction, uid } from './ledger'
import { ProfileStore } from './storage'

export {
  missingCost,
  repairCost,
  battleBlueprint,
  needsRepair,
  type Profile,
  type Tournament,
} from './economy'

function readTournament(x: unknown): Tournament | null {
  if (x === null) return null
  object(x)
  const rounds = array(x.rounds, 4, (r) => array(r, 8, (entry) => numberIn(entry, -1, 11, true)))
  check(
    rounds.length &&
      rounds.every(
        (r, i) =>
          r.length === 8 / 2 ** i &&
          new Set(r).size === r.length &&
          (i === 0 || r.every((n, j) => rounds[i - 1].slice(2 * j, 2 * j + 2).includes(n))),
      ),
  )
  check(typeof x.won === 'boolean' && typeof x.finished === 'boolean')
  return { rounds, won: x.won, finished: x.finished }
}
function readWear(x: unknown): Wear {
  object(x)
  check(typeof x.detached === 'boolean')
  const dents = array(x.dents, 96, (d): Dent => {
    object(d)
    return {
      p: vector(d.p),
      n: vector(d.n, 1.01),
      depth: numberIn(d.depth, 0, 1),
      radius: numberIn(d.radius, 0, 4),
    }
  })
  return { hp: numberIn(x.hp, 0, 1), function: numberIn(x.function, 0, 1), detached: x.detached, dents }
}
function readBay(x: unknown) {
  object(x)
  return { current: parseBlueprint(x.current), saved: array(x.saved, 32, parseBlueprint) }
}
export function parseProfile(data: unknown): Profile {
  object(data)
  // Version 0 was a single-bay save. Recreate all new fields from defaults.
  const x: Record<string, unknown> = data.version === 0 ? { ...freshProfile(), ...data, version: 1 } : data
  check(x.version === 1 && typeof x.demo === 'boolean')
  const inventory: Record<string, number> = {},
    damage: Record<string, Wear> = {}
  object(x.inventory)
  for (const [key, n] of Object.entries(x.inventory)) {
    check(Object.hasOwn(parts, key))
    inventory[key] = count(n, 100000)
  }
  object(x.damage)
  check(Object.keys(x.damage).length <= 5000)
  for (const [key, state] of Object.entries(x.damage)) {
    const [type, idx] = key.split(':')
    check(Object.hasOwn(inventory, type) && /^[a-z]+:[1-9]\d*$/.test(key) && +idx <= inventory[type])
    damage[key] = readWear(state)
  }
  const savedLinks = x.fasteners ?? {}
  object(savedLinks)
  check(Object.keys(savedLinks).length <= 10000)
  const fasteners: Record<string, number> = {}
  for (const [key, v] of Object.entries(savedLinks)) {
    const slots = key.split('|')
    check(slots.length === 2 && slots[0] < slots[1] && slots.some((slot) => Object.hasOwn(damage, slot)))
    for (const slot of slots) {
      const [type, index] = slot.split(':')
      check(/^[a-z]+:[1-9]\d*$/.test(slot) && Object.hasOwn(inventory, type) && +index <= inventory[type])
    }
    fasteners[key] = numberIn(v, 0, 1)
  }
  const history = array(x.history, 64, (h) => {
    object(h)
    check(typeof h.won === 'boolean')
    return { id: id(h.id), robot: label(h.robot), score: count(h.score), won: h.won, reward: count(h.reward) }
  })
  const transactions = array(x.transactions, 50000, readTransaction)
  check(new Set(transactions.map((t) => t.id)).size === transactions.length)
  check(transactions.every((t) => !t.item || Object.hasOwn(parts, t.item)))
  const matches = count(x.matches)
  return {
    version: 1,
    revision: count(x.revision),
    demo: x.demo,
    inventory,
    damage,
    fasteners,
    history,
    transactions,
    ...readBay(x),
    otherBay: readBay(x.otherBay),
    credits: count(x.credits),
    matches,
    wins: count(x.wins, matches),
    freeCases: count(x.freeCases),
    completed: [...new Set(array(x.completed, 18, (n) => count(n, 18)))],
    tournament: readTournament(x.tournament),
  }
}

const store = new ProfileStore(freshProfile, parseProfile)
export const initProfile = store.init
export const getProfile = store.snapshot
export const updateProfile = store.update
export function useProfile() {
  return useSyncExternalStore(store.subscribe, store.snapshot)
}
export function useStorageStatus() {
  return useSyncExternalStore(store.subscribe, store.status)
}
export function setDemo(enabled: boolean) {
  return updateProfile((p) => switchBay(p, enabled))
}
export function repair(partId?: string) {
  return updateProfile((p) => {
    service(p, uid(), partId)
  })
}

export async function settleMatch(
  matchId: string,
  bp: RobotBlueprint,
  frame: ReplayFrame,
  player = 0,
  bonus = 0,
) {
  let amount = 0
  await updateProfile((profile) => {
    amount = award(profile, matchId, bp, frame, player, bonus)
  })
  return amount
}
