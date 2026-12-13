// Offline only: node --import tsx docs/release/balance.ts > /tmp/balance.json
// Bot IDs, maps and seeds 1–11 follow docs/polish/balance.ts. No game hooks or profile I/O.
import assert from 'node:assert/strict'
import { presets } from '../../src/content'
import { idle } from '../../src/shared'
import { initPhysics, Simulation } from '../../src/sim'
import { length } from '../../src/sim/math'
import { wheels, motors, thrusters } from '../../src/sim/shapes'
import type { Robot } from '../../src/sim/assembly'

await initPhysics()
const round = (v: number) => Math.round(v * 1000) / 1000
const time = (tick: number) => round(tick / 60)
const calls = [
  ...[17, 42, 93, 2026, 2027].map((seed) => [seed, 1, 1, 3]),
  [100, 1, 8, 1],
  [101, 2, 2, 4],
  [102, 6, 5, 8],
  [103, 16, 0, 9],
  [104, 21, 11, 7],
  [105, 1, 6, 3],
  [201, 3, 9, 6],
  [202, 4, 2, 8],
  [203, 5, 3, 5],
  [204, 7, 1, 10],
  [205, 8, 4, 7],
  [206, 9, 5, 9],
  [207, 10, 0, 11],
  [208, 11, 1, 2],
  [209, 12, 10, 6],
  [210, 13, 7, 3],
  [211, 14, 4, 0],
  [212, 15, 8, 9],
  [213, 17, 11, 1],
  [214, 18, 6, 8],
  [215, 19, 9, 4],
  [216, 20, 5, 2],
  [217, 22, 3, 10],
  [218, 23, 2, 7],
  [219, 24, 0, 1],
  [301, 1, 1, 3, 6, 9],
  [302, 6, 0, 8, 7, 2],
  [303, 11, 10, 4, 5, 11],
]
function hardware(b: Robot) {
  const count = (types: Set<string>) =>
    b.nodes.filter((n) => types.has(n.type) && n.live && n.efficiency > 0.05).length
  return {
    id: b.bp.name,
    kg: b.mass,
    kJ: round(b.energy / 1000),
    capacityKJ: round(b.capacity / 1000),
    wheels: count(wheels),
    motors: count(motors),
    jets: count(thrusters),
    activeDrive: b.activeDrive,
    speed: round(length(b.body.linvel())),
    core: round(b.core.state.hp),
    links: b.links.filter((l) => !l.health).length,
    detached: b.nodes.filter((n) => !n.live).map((n) => n.type),
    out: b.out,
  }
}
function run([seed, arena, ...ids]: number[], quick = false) {
  const s = new Simulation({
    mode: ids.length === 2 ? 'duel' : 'ffa',
    id: 'balance-' + seed,
    seed,
    arena,
    duration: ids.length === 4 ? 240 : 180,
    difficulty: 1,
    robots: ids.map((i) => structuredClone(presets[i])),
  })
  const times = s.robots.map((b) => ({
    tool: b.nodes.at(-1)!.type,
    weaponAt: null as number | null,
    emptyAt: null as number | null,
    wheelAt: null as number | null,
    remainingDriveAtWheel: false,
    firstDetachAt: null as number | null,
    ableTicks: 0,
    drivingTicks: 0,
    stoppedAt: null as number | null,
    outAt: null as number | null,
    maxC: 22,
    maxMps: 0,
    drawKJ: 0,
    peakKW: 0,
  }))
  let contact: number | null = null,
    rivalHit: number | null = null,
    detach: number | null = null,
    firstType: string | null = null,
    interval: number | null = null,
    detached = 0,
    initialLoss = 0,
    hits = 0,
    firstHits = 0
  const peaks: number[] = []
  const trace: string[] = []
  try {
    const input = quick ? [{ ...idle(), drive: 1, primary: true }] : []
    while (!s.done && s.tick < s.config.duration * 60) {
      s.step(input)
      const t = time(s.tick),
        events = s.damage.events
      assert.equal(new Set(events.map((e) => e.id)).size, events.length)
      let j = 0,
        hard = false
      for (const e of events) {
        const b = s.robots[e.robot],
          n = b.map.get(e.part)!
        if (e.kind === 'impact' || e.kind === 'contact') {
          contact ??= s.tick
          j = Math.max(j, e.impulse)
          if (e.attacker >= 0) rivalHit ??= s.tick
          hard ||= e.kind === 'impact' && e.impulse >= 55
        }
        if (e.kind === 'detach') {
          if (detach === null) {
            detach = s.tick
            interval = contact === null ? null : time(detach - contact)
            firstType = n.type
            firstHits = hits + Number(hard)
          }
          times[e.robot].firstDetachAt ??= t
          detached++
          if (contact !== null && s.tick <= contact + 6) initialLoss++
          if (wheels.has(n.type)) times[e.robot].wheelAt ??= t
        }
        if (trace.length < 8 && (e.kind === 'detach' || e.kind === 'impact'))
          trace.push(
            [s.tick, e.kind, n.key, n.type, round(e.impulse), round(e.damage), round(n.state.hp)].join(' '),
          )
      }
      if (j) peaks.push(j)
      hits += Number(hard)
      for (const [i, b] of s.robots.entries()) {
        const a = times[i]
        if (a.outAt !== null) continue
        const weapon = b.nodes.at(-1)!
        if (weapon.def.cat !== 'armor' && (!weapon.live || weapon.state.hp <= 0)) a.weaponAt ??= t
        if (!b.energy) a.emptyAt ??= t
        if (b.immobile === 0) a.stoppedAt = null
        else a.stoppedAt ??= t
        if (b.out) a.outAt = t
        if (!b.out && b.activeDrive && b.energy > 0) {
          a.ableTicks++
          const driving = b.nodes.some(
            (n) => n.live && (wheels.has(n.type) || thrusters.has(n.type)) && Math.abs(n.state.thrust) > 15,
          )
          if (driving && length(b.body.linvel()) > 0.5) {
            a.drivingTicks++
            if (a.wheelAt !== null && t > a.wheelAt) a.remainingDriveAtWheel = true
          }
        }
        a.maxC = Math.max(a.maxC, round(b.heat))
        a.maxMps = Math.max(a.maxMps, round(length(b.body.linvel())))
        a.drawKJ += b.power / 60000
        a.peakKW = Math.max(a.peakKW, round(b.power / 1000))
        assert.equal(
          b.mass,
          b.nodes.reduce((m, n) => m + (n.live ? n.def.mass : 0), 0),
        )
        assert.ok(
          b.energy >= 0 && b.energy <= b.capacity && b.links.every((l) => l.health >= 0 && l.health <= 1),
        )
      }
    }
    assert.ok(s.done)
    const end = times.map((a, i) => ({ ...a, drawKJ: round(a.drawKJ), ...hardware(s.robots[i]) }))
    assert.equal(
      detached,
      end.reduce((n, b) => n + b.detached.length, 0),
    )
    return {
      seed,
      arena,
      ids,
      quick,
      contact: contact === null ? null : time(contact),
      rival: rivalHit === null ? null : time(rivalHit),
      first: detach === null ? null : time(detach),
      interval,
      firstType,
      firstHits,
      initialLoss,
      detached,
      seconds: time(s.tick),
      winner: s.winner,
      end,
      trace,
      peaks,
    }
  } finally {
    s.dispose()
  }
}
type Run = ReturnType<typeof run>
const stats = (raw: (number | null)[]) => {
  const a = raw.filter((x) => x !== null).sort((a, b) => a - b)
  const n = a.length
  return { n, median: n ? round((a[Math.floor((n - 1) / 2)] + a[Math.floor(n / 2)]) / 2) : null }
}
function summarize(rs: Run[]) {
  const ends = rs.flatMap((r) => r.end)
  const reasons: Record<string, number> = {}
  for (const b of ends.filter((b) => b.out)) {
    const cause =
      b.out !== 'immobile'
        ? b.out
        : !b.capacityKJ
          ? 'battery lost'
          : !b.kJ
            ? 'exhausted'
            : (!b.motors || !b.wheels) && !b.jets
              ? 'no running gear'
              : b.activeDrive
                ? 'stalled'
                : 'no support'
    reasons[cause] = (reasons[cause] ?? 0) + 1
  }
  const peaks = rs.flatMap((r) => r.peaks).sort((a, b) => a - b)
  const first = (a: (number | null)[]) => a.filter((t) => t !== null).sort((a, b) => a - b)[0] ?? null
  return {
    n: rs.length,
    contact: stats(rs.map((r) => r.contact)),
    first: stats(rs.map((r) => r.first)),
    interval: stats(rs.map((r) => r.interval)),
    firstHits: stats(rs.filter((r) => r.first !== null).map((r) => r.firstHits)),
    initialLoss: rs.reduce((n, r) => n + r.initialLoss, 0),
    firstWeapon: stats(rs.map((r) => first(r.end.map((b) => b.weaponAt)))),
    firstWheel: stats(rs.map((r) => first(r.end.map((b) => b.wheelAt)))),
    mobileAfterWheel: ends.filter((b) => b.remainingDriveAtWheel).length,
    lostWheel: ends.filter((b) => b.wheelAt !== null).length,
    immobileSince: stats(ends.filter((b) => b.out === 'immobile').map((b) => b.stoppedAt)),
    supportedSeconds: stats(ends.map((b) => time(b.ableTicks))),
    thrustSeconds: stats(ends.map((b) => time(b.drivingTicks))),
    firstPerBot: [0, 1].map((i) => stats(rs.map((r) => r.end[i].firstDetachAt))),
    firstWeaponPerBot: [0, 1].map((i) => stats(rs.map((r) => r.end[i].weaponAt))),
    outPerBot: [0, 1].map((i) => rs.filter((r) => r.end[i].out).length),
    duration: stats(rs.map((r) => r.seconds)),
    range: [Math.min(...rs.map((r) => r.seconds)), Math.max(...rs.map((r) => r.seconds))],
    inRange: rs.filter((r) => r.seconds >= 45 && r.seconds <= 90).length,
    under20: rs.filter((r) => r.seconds < 20).length,
    timeout: rs.filter((r) => r.seconds === (r.ids.length === 4 ? 240 : 180)).length,
    detached: rs.reduce((n, r) => n + r.detached, 0),
    reasons,
    chargeKJ: stats(ends.map((b) => b.kJ)),
    drawKJ: stats(ends.map((b) => b.drawKJ)),
    maxC: Math.max(...ends.map((b) => b.maxC)),
    impulse: [0.5, 0.9].map((p) => round(peaks[Math.ceil(peaks.length * p) - 1])),
  }
}
const runs = calls.slice(0, Number(process.argv[2] ?? calls.length)).map((c) => run(c))
const quick = process.argv[2]
  ? []
  : [17, 42, 93, 2026, 2027, 71443, 117, 351, 414, 902, 914, 1013].map((seed) => run([seed, 1, 1, 3], true))
console.log(
  JSON.stringify(
    {
      control: summarize(runs.slice(0, 11)),
      duels: summarize(runs.slice(0, 30)),
      ffa: runs.length > 30 ? summarize(runs.slice(30)) : undefined,
      quick: quick.length ? summarize(quick) : undefined,
      quickRuns: quick.map(({ peaks, ...r }) => r),
      runs: runs.map(({ peaks, ...r }) => r),
    },
    null,
    2,
  ),
)
