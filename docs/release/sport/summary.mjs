import fs from 'node:fs'
import { gunzipSync } from 'node:zlib'
for (const dir of process.argv.slice(2)) {
  const { rows, quality, device, build, errors, browser, viewport } = JSON.parse(
    gunzipSync(fs.readFileSync(dir + '/frames.json.gz')),
  )
  const stats = {}
  const round = (x) => Math.round(x * 100) / 100
  for (const name of [
    'menu',
    'garage',
    'editor',
    'duel',
    'kill',
    'ffa',
    'vision',
    'xray',
    'impact',
    'battle',
  ]) {
    const set = rows.filter(
      (r) =>
        r.dt > 0 &&
        (name === 'battle'
          ? ['ffa', 'vision', 'duel'].includes(r.label)
          : name === 'impact'
            ? r.J >= 300
            : name === 'vision'
              ? r.vision && !r.xray
              : name === 'xray'
                ? r.xray
                : r.label === name),
    )
    if (!set.length) continue
    const col = (k) => set.map((v) => v[k] || 0).sort((a, b) => a - b)
    const pct = (k, f = 0.95) => round(col(k)[Math.ceil(f * set.length) - 1])
    const fps = (a) => round((1000 * a.length) / a.reduce((a, b) => a + b))
    const t = col('dt')
    stats[name] = {
      frames: t.length,
      fps: fps(t),
      low1: fps(t.slice(-Math.ceil(t.length / 100))),
      p95: pct('dt'),
      p99: pct('dt', 0.99),
      max: pct('dt', 1),
      cpu: pct('cpu'),
      step: pct('step'),
      gpu: pct('gpu'),
      draw: pct('draw'),
      sound: pct('sound'),
      heapMiB: round(pct('heap', 1) / 1048576),
      ...Object.fromEntries(
        [
          'calls',
          'materials',
          'geo',
          'lights',
          'shadows',
          'bloom',
          'shadowRes',
          'particles',
          'programs',
          'debris',
          'pixels',
          'compileN',
          'bufferN',
        ].map((k) => [k, pct(k, 1)]),
      ),
    }
  }
  console.log(dir, device)
  console.table(
    Object.fromEntries(
      Object.entries(stats).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).slice(0, 12))]),
    ),
  )
  fs.writeFileSync(
    dir + '/summary.json',
    JSON.stringify({ quality, device, build, errors, browser, viewport, stats }, null, 2),
  )
}
