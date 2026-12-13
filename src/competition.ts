import type { Mode, RobotBlueprint, MatchConfig, ReplayFrame } from './shared'
import type { Rules } from './ui/Setup'
import { presets } from './content'
import { Simulation } from './sim'
import { award, type Profile } from './workshop/economy'
import { battleBlueprint } from './workshop/profile'
export const official = (mode: Mode) => ['duel', 'ffa', 'survival', 'tournament'].includes(mode)
export function createMatch(
  mode: Mode,
  r: Rules,
  bp: RobotBlueprint,
  p: Profile,
  wave = 1,
  challenge?: number,
): MatchConfig {
  const robots = [official(mode) && !p.demo ? battleBlueprint(p, bp) : bp]
  const seed = Math.floor(Math.random() * 0x7fffffff)
  const pool = presets.filter((b) => b.id !== bp.id)
  const bracket = p.tournament?.rounds.at(-1)
  const opponent =
    mode === 'tournament' && bracket
      ? bracket[1]
      : mode === 'survival'
        ? [0, 2, 6, 8, 11][wave - 1]
        : r.opponent
  const count = mode === 'survival' ? Math.min(4, Math.ceil(wave / 2) + 1) : r.count
  for (let k = 1; k < count; k++) {
    const bot = k === 1 && opponent >= 0 ? presets[opponent] : pool[(seed + 3 * k) % pool.length]
    robots.push(bot)
    if (pool.includes(bot)) pool.splice(pool.indexOf(bot), 1)
  }
  return {
    id: crypto.randomUUID?.() ?? Date.now() + '-' + seed,
    mode,
    arena: r.arena,
    robots,
    duration: r.duration,
    difficulty: mode === 'survival' ? Math.floor(wave / 2) : r.difficulty,
    gravity: r.gravity,
    grip: r.grip,
    wind: r.wind,
    seed,
    challenge,
  }
}
// Resolve the non-player bracket via headless matches, yielding between batches.
export async function advance(p: Profile, c: MatchConfig, frame: ReplayFrame) {
  const round = p.tournament?.rounds.at(-1)
  if (!round || round.length < 2 || round[0] !== -1) throw Error('Invalid pairing')
  const next = [frame.winner === 0 ? -1 : round[1]]
  for (let i = 2; i < round.length; i += 2) {
    const world = new Simulation({
      ...c,
      robots: [presets[round[i]], presets[round[i + 1]]],
      duration: 30,
      seed: c.seed + i,
    })
    try {
      while (!world.done) {
        for (let n = 0; n < 150 && !world.done; n++) world.step([])
        await new Promise((resolve) => setTimeout(resolve, 0))
      }
      next.push(round[i + (world.winner === 1 ? 1 : 0)])
    } finally {
      world.dispose()
    }
  }
  return next
}
export function settle(draft: Profile, c: MatchConfig, f: ReplayFrame, wave: number, next?: number[]) {
  if (draft.transactions.some((x) => x.id === 'm:' + c.id)) return 0
  const won = f.winner === 0
  if (next && draft.tournament) {
    draft.tournament.rounds.push(next)
    draft.tournament.finished = !won || next.length === 1
    draft.tournament.won = won && next.length === 1
  }
  const bonus = won ? (c.mode === 'survival' ? wave * 80 : next?.length === 1 ? 1000 : 0) : 0
  return award(draft, c.id, c.robots[0], f, 0, bonus)
}
