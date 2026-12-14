import { beforeAll, expect, it } from 'vitest'
import { initPhysics, Simulation } from '../src/sim'
import { parts, presets } from '../src/content'
import { idle, type ReplayFrame } from '../src/shared'
import { Recorder, seek } from '../src/replay'
import { noticeAt } from '../src/impactPresentation'
import { mechanismStatus, noticeText } from '../src/ui/damageNotices'
import { compareDamage } from '../src/ui/damageData'
import { analyzeStrike } from '../src/ui/review'

beforeAll(initPhysics)

function run(ids: number[], ticks: number, start = 0, arena = 0) {
  const robots = ids.map((id) => presets[id])
  const sim = new Simulation({
    id: 'notifications',
    robots,
    mode: ids.length === 4 ? 'ffa' : 'duel',
    seed: 61,
    difficulty: 1,
    duration: 12,
    arena,
  })
  const rec = new Recorder(sim.config, 0)
  const live: ReplayFrame[] = []
  try {
    for (;;) {
      const frame = sim.frame()
      live.push(frame)
      rec.take(frame)
      if (frame.tick >= ticks || frame.done) break
      const cmd = sim.tick < start ? idle() : { ...idle(), drive: 1, primary: true, boost: true }
      sim.step(robots.map(() => cmd))
    }
  } finally {
    sim.dispose()
  }
  const clip = rec.record
  function read(tick: number, focus: number, replay = false) {
    const key = replay ? seek(clip, tick).frame : live[tick]
    return noticeAt(replay ? clip.frames : live, key, robots[focus], focus, tick) ?? []
  }
  return { live, clip, robots, read }
}

it('reports the next detachment immediately, preserving both IDs and not repeating a landing', () => {
  const { read, live, robots } = run([9, 10], 445, 120)
  for (const replay of [false, true]) {
    expect(
      read(255, 1, replay)
        .filter((n) => n.reason === 'detached')
        .map((n) => n.event.part),
    ).toEqual(['P06', 'P14'])
    expect(
      read(441, 0, replay)
        .filter((n) => n.reason === 'detached')
        .map((n) => n.event.part),
    ).toEqual(['P10', 'P06'])
    expect(read(353, 1, replay).some((n) => n.event.part === 'P14')).toBe(false)
  }
  const at = read(198, 1)[0]
  expect(at.reason).toBe('damaged')
  expect(at.kind).toBe('weapon')
  expect(noticeText(at, robots[1], live[198].robots[1], 'ru')).toMatchObject({
    title: 'Повреждение оболочки',
    detail: 'Механизм активен',
  })
  const snapped = read(284, 1).filter((n) => n.reason === 'broken')
  expect(snapped.map((n) => n.link?.id).sort()).toEqual(['P02/P04', 'P02/P08', 'P02/P12'])
  expect(snapped.every((n) => n.kind === 'link')).toBe(true)
  expect(noticeText(snapped[0], robots[1], live[284].robots[1], 'en').title).toBe('Mount broken')
  expect(read(353, 1).some((n) => n.link)).toBe(false)
})

it('distinguishes matched IDs in FFA and holds the correct state across a seek in both languages', () => {
  const { live, read, robots } = run([1, 5, 3, 9], 200)
  for (const replay of [false, true]) {
    const loss = read(172, 1, replay)[0]
    expect(loss).toMatchObject({ event: { robot: 1, part: 'P06' }, reason: 'detached', kind: 'drive' })
    const bot = live[172].robots[1]
    expect(noticeText(loss, robots[1], bot, 'ru')).toMatchObject({ title: 'Отрыв', part: 'P06 · Колесо' })
    expect(noticeText(loss, robots[1], bot, 'en')).toMatchObject({
      title: 'Detached',
      part: 'P06 · Road wheel',
    })
    expect(read(172, 0, replay).some((n) => n.reason === 'detached' && n.event.part === 'P06')).toBe(false)
    expect(read(171, 1, replay).some((n) => n.reason === 'detached')).toBe(false)
    expect(read(172, 1, replay)[0]).toEqual(loss)
  }
  expect(read(172, 0)[0]).toMatchObject({ event: { robot: 0, part: 'P06' }, reason: 'damaged' })
  expect(read(77, 0)[0].reason).toBe('detached')
  const wheel = live[77].robots[0].parts.find((p) => p.id === 'P10')!
  const motors = robots[0].parts.filter((p) => parts[p.type].cat === 'motor')
  expect(wheel.detached).toBe(true)
  expect(motors.length).toBeGreaterThan(0)
  for (const m of motors)
    expect(live[77].robots[0].parts.find((p) => p.id === m.id)!.function).toBeGreaterThan(0)
})

it('uses the same simultaneous losses for HUD, Kill Cam and Results with no future or duplicate IDs', () => {
  const { live, clip, read, robots } = run([2, 3], 389, 0, 2)
  const hit = analyzeStrike(clip)!
  const ids = ['P02', 'P03', 'P04', 'P05', 'P07']
  expect(hit.event.tick).toBe(369)
  expect([hit.event.part, ...hit.simultaneous].sort()).toEqual(ids)
  for (const replay of [true, false]) {
    const lost = read(369, 0, replay).filter((n) => n.reason === 'detached' && n.event.tick === 369)
    expect(lost.map((n) => n.event.part).sort()).toEqual(ids)
    expect(read(368, 0, replay).every((n) => n.event.tick < 369)).toBe(true)
    expect(read(369, 1, replay).every((n) => n.event.robot === 1)).toBe(true)
  }
  const pair = compareDamage(clip)
  for (const id of ids) {
    expect(pair.before.hidden).not.toContain(id)
    expect(pair.after.hidden).toContain(id)
  }
  const key = structuredClone(live[369])
  const e = key.events.find((e) => e.kind === 'detach')!
  key.events.push(e, { ...e, kind: 'landing' }, { ...e, part: 'P01', id: 'invalid' })
  expect(
    noticeAt([key], key, robots[0], 0, key.tick)!
      .filter((n) => n.reason === 'detached')
      .map((n) => n.event.part)
      .sort(),
  ).toEqual(ids)
  expect(analyzeStrike({ ...clip, frames: [key] }, 0, 'P01')?.lost).not.toBe(true)
})

it('reports power loss separately from mechanical failure and only reports a confirmed detachment', () => {
  const { live } = run([1, 1], 1)
  const rotor = live[0].robots[0].parts.find((p) => p.id === 'P15')!
  const worn = { ...rotor, hp: 0.02, function: 0.03, active: false }
  expect(mechanismStatus(worn, 10, 'ru')).toBeUndefined()
  expect(mechanismStatus(worn, 0, 'ru')).toBe('НЕТ ЭНЕРГИИ')
  expect(mechanismStatus({ ...worn, function: 0 }, 10, 'en')).toBe('FAILED')
  expect(mechanismStatus({ ...worn, function: 0, detached: true }, 0, 'ru')).toBe('ОТРЫВ')
})
