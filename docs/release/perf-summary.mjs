// node docs/release/perf-summary.mjs release/finalqa/trace/{control,render,final}
import { readFile, writeFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
const round = (n) => Math.round(n * 1000) / 1000
const mean = (a) => a.reduce((a, b) => a + b, 0) / a.length
function values(a) {
  if (!a.length) return null
  const b = a.toSorted((x, y) => x - y)
  const pct = (f) => round(b[Math.ceil(b.length * f) - 1])
  return { n: a.length, mean: round(mean(b)), median: pct(0.5), p95: pct(0.95), p99: pct(0.99), max: pct(1) }
}
function summarize(rows) {
  const dt = rows
    .map((r) => round(r.dt))
    .filter((x) => x > 0)
    .sort((a, b) => a - b)
  const data = (k) => rows.map((r) => round(r[k] || 0))
  const peak = (k) => Math.max(...data(k))
  const impacts = rows.filter((r) => r.J > 0 || r.detached || r.wear)
  const first = (cb) => {
    const r = rows.find(cb)
    if (!r) return null
    const next = rows[rows.indexOf(r) + 1]
    return {
      tick: round(r.tick),
      cpu: round(r.cpu),
      draw: round(r.draw),
      nextRAF: round(next?.dt || 0),
      compile: r.compileN || 0,
      buffers: r.bufferN || 0,
    }
  }
  return {
    pacing: {
      fps: round(1000 / mean(dt)),
      frame: values(dt),
      low1: round(1000 / mean(dt.slice(-Math.ceil(0.01 * dt.length)))),
      over33_3: dt.filter((d) => d > 33.3).length,
      over50: dt.filter((d) => d > 50).length,
    },
    cpu: values(data('cpu')),
    stage: values(data('draw')),
    sound: values(data('sound')),
    impactFrames: {
      cpu: values(impacts.map((r) => r.cpu)),
      stage: values(impacts.map((r) => r.draw)),
      effects: values(impacts.map((r) => r.impact ?? 0)),
      eventWindow: values(impacts.map((r) => r.events ?? 0)),
      compile: impacts.reduce((n, r) => n + (r.compileN || 0), 0),
      buffers: impacts.reduce((n, r) => n + (r.bufferN || 0), 0),
    },
    first: {
      physicsMs: round(rows[0].step ?? 0),
      contact: first((r) => r.J > 0),
      heavy: first((r) => r.J >= 300),
      detach: first((r) => r.detached),
      vision: first((r) => r.vision),
      xray: first((r) => r.xray),
    },
    maxima: {
      calls: peak('calls'),
      particles: peak('particles'),
      geometries: peak('geo'),
      materials: peak('materials'),
      audioSources: peak('voices'),
      heapBytes: peak('heap'),
      programs: peak('programs'),
      debris: peak('debris'),
    },
    dualSpinningContacts: rows.filter((r) => r.dual).length,
    multiDetach: rows.filter((r) => r.detached > 1).length,
    wearOrCrush: rows.filter((r) => r.wear).length,
    slowFrames: rows.filter((r) => r.slow).length,
    positiveHeapDeltasBytes: rows.reduce(
      (n, r, i) => n + (i && rows[i - 1].label === r.label ? Math.max(0, r.heap - rows[i - 1].heap) : 0),
      0,
    ),
  }
}
function stressDetails(rows, after) {
  const rotor = (e) => ['vertical', 'horizontal', 'drum', 'saw'].includes(e.type) && Math.abs(e.rpm) >= 300
  const spans = [],
    contacts = [],
    separations = []
  let scraping = false
  for (const r of rows) {
    const events = r.details ?? []
    // Only count mirrored records from the same contact point on rotating components.
    const paired = events.filter(
      (e) =>
        e.kind === 'impact' &&
        rotor(e) &&
        events.some(
          (o) =>
            o.owner === e.other &&
            o.other === e.owner &&
            o.j === e.j &&
            rotor(o) &&
            o.p.every((v, k) => v === e.p[k]),
        ),
    )
    if (paired.length)
      contacts.push({ tick: r.tick, cpu: r.cpu, rpm: paired.map((e) => e.rpm), J: paired[0].j })
    const kg = events.filter((e) => e.kind === 'detach').map((e) => e.kg)
    if (kg.length > 1 || kg.some((x) => x > 10)) separations.push({ tick: r.tick, cpu: r.cpu, kg })
    if (r.scrape && !scraping) spans.push({ tick: r.tick, start: r.now, ms: 0, peakCpu: 0 })
    if (r.scrape) {
      const s = spans.at(-1)
      s.ms = r.now - s.start
      s.peakCpu = Math.max(r.cpu, s.peakCpu)
    }
    scraping = r.scrape
  }
  return {
    contacts,
    separations,
    longestScrape: spans.sort((a, b) => b.ms - a.ms)[0],
    peakWithOutputs: Math.max(...rows.map((r) => r.nodesWithOutputs)),
    after,
  }
}
for (const dir of process.argv.slice(2)) {
  const read = async (n) => JSON.parse(gunzipSync(await readFile(dir + '/' + n + '.json.gz')))
  const { browser, device, viewport, quality, build, seed, tasks, snapshots, rows, errors, stress, after } =
    await read('frames')
  const groups = Object.groupBy(rows, (r) => r.label)
  const active = (t) => Object.values(groups).some((g) => g[0].now <= t && t <= g.at(-1).now + 16.7)
  const report = {
    browser,
    device,
    viewport,
    quality,
    build,
    seed,
    errors,
    gameplay: summarize(rows.filter((r) => r.label !== 'kill')),
    includingKill: summarize(rows),
    groups: Object.fromEntries(
      Object.entries(groups).map(([k, group]) => [
        k,
        {
          ...summarize(group),
          gpu: snapshots[k].gpu,
          physics: k === 'kill' ? null : snapshots[k].step,
          roster: snapshots[k].roster,
        },
      ]),
    ),
    tasks: { active: tasks.filter(([t]) => active(t)), total: tasks.length },
  }
  if (stress) report.extendedFFA = stressDetails(groups.vision, after)
  try {
    const { traceEvents } = await read('chrome')
    const mark = traceEvents.find((e) => e.name.startsWith('duel:'))
    const offset = mark.ts / 1000 - mark.args.data.startTime
    const gc = traceEvents.filter(
      (e) => e.tid === mark.tid && ['MinorGC', 'MajorGC'].includes(e.name) && active(e.ts / 1000 - offset),
    )
    report.gc = values(gc.map((e) => e.dur / 1000))
    report.majorGC = gc.filter((e) => e.name === 'MajorGC').length
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
  }
  await writeFile(
    dir + '/summary.json',
    JSON.stringify(report, (_, v) => (typeof v === 'number' ? round(v) : v), 2) + '\n',
  )
  console.log(dir, report.gameplay.pacing, report.gameplay.impactFrames, report.tasks, report.gc)
}
