// Original CC0 mechanical loops and cues. Run from the repository root.
import { execFileSync } from 'node:child_process'
const folder = process.argv[2]
if (!folder) throw Error('Pass the source directory described in ASSET_LICENSES.md')
const rate = 24000,
  sin = (x) => Math.sin(2 * Math.PI * x)
let seed = 19731
const noise = () => (seed = (seed * 16807) % 2147483647) / 1073741824 - 1
function render(name, seconds, fn, loop = false) {
  const pcm = new Float32Array(rate * seconds)
  let peak = 0.01
  for (let i = 0; i < pcm.length; i++) {
    const t = i / rate
    pcm[i] = fn(t) * Math.min(1, t * (loop ? 100 : 3000), (seconds - t) * 100)
    peak = Math.max(peak, Math.abs(pcm[i]))
  }
  for (let i = 0; i < pcm.length; i++) pcm[i] *= 0.84 / peak
  execFileSync(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-y',
      '-f',
      'f32le',
      '-ar',
      String(rate),
      '-ac',
      '1',
      '-i',
      '-',
      'public/audio/' + name + '.wav',
    ],
    { input: pcm },
  )
}
for (const high of [false, true]) {
  const suffix = high ? 'High' : 'Low'
  let air = 0
  render(
    'motor' + suffix,
    2,
    (t) => {
      const f = high ? 93 : 48,
        p = f * t + 0.035 * sin(4 * t) + 0.024 * sin(7 * t)
      air += 0.14 * (noise() - air)
      return (
        Math.tanh(
          0.72 * sin(p) + 0.51 * sin(p * 2) + 0.23 * sin(3 * p) + 0.15 * sin(p * 6 + 0.13 * sin(p / 2)),
        ) +
        (0.18 + 0.13 * sin(p)) * air +
        0.085 * sin(p * 9)
      )
    },
    true,
  )
  render(
    'rotor' + suffix,
    2,
    (t) => {
      const f = high ? 42 : 23,
        p = f * t + 0.012 * sin(3 * t)
      air += 0.26 * (noise() - air)
      return (
        (0.66 + 0.23 * sin(p) + 0.1 * sin(2 * p)) *
          (air + 0.18 * sin(6 * p) + 0.11 * sin(13 * p) + 0.042 * sin(27 * p)) +
        0.16 * sin(3 * p)
      )
    },
    true,
  )
}
let prev = 0,
  band = 0
render(
  'scrape',
  2,
  (t) => {
    const n = noise()
    band = 0.86 * band + 0.14 * n
    const grit = n - prev
    prev = n
    return (
      (0.5 + 0.23 * sin(13 * t) + 0.19 * sin(41 * t) + 0.075 * sin(81 * t)) *
      (grit * 0.24 + band + 0.14 * sin(1380 * t + 1.9 * sin(11 * t)) + 0.08 * sin(2511 * t + 2 * sin(31 * t)))
    )
  },
  true,
)
render(
  'steam',
  2,
  (t) => {
    const n = noise()
    const hiss = n - prev
    prev = n
    return (0.72 + 0.12 * sin(2 * t) + 0.07 * sin(11 * t)) * (hiss + 0.08 * sin(3912 * t))
  },
  true,
)
render(
  'alarm',
  1,
  (t) => {
    const u = t % 0.5
    return Math.min(1, u * 130, Math.max(0, (0.24 - u) * 24)) * sin((t < 0.5 ? 875 : 690) * u)
  },
  true,
)
render('click', 0.09, (t) => (noise() * 0.75 + sin(960 * t - 1.9 * Math.exp(-122 * t))) * Math.exp(-67 * t))
render('count', 0.21, (t) => sin(520 * t) * Math.exp(-14 * t))
render(
  'start',
  0.55,
  (t) => (0.8 * sin(1040 * t) * Math.exp(-6 * t) + sin(45 * t - 2.5 * Math.exp(-72 * t))) * Math.exp(-5 * t),
)
for (const [name, notes] of Object.entries({
  win: [220, 330, 440, 554.37, 660, 880],
  loss: [220, 207.65, 164.81, 110],
  buy: [440, 660],
  open: [165, 220, 330],
  reward: [330, 440, 660, 990],
})) {
  render(name, notes.length * 0.118 + 0.77, (t) =>
    notes.reduce((sum, hz, i) => {
      const u = t - i * 0.118
      if (u < 0) return sum
      const p = hz * u
      return (
        sum +
        Math.min(1, u * 260) *
          Math.exp(-5 * u) *
          (sin(p + 0.16 * sin(p * 2)) + 0.28 * sin(p * 1.501) + 0.34 * sin(p * 0.5))
      )
    }, 0),
  )
}

// Inharmonic steel plate modes, a short contact transient and a secondary bounce.
function plate(f, decay, ring) {
  const modes = [1, 1.47, 2.38, 3.13, 4.16, 5.57, 7.28, 9.37, 12.09, 16.82, 21.7]
    .map((r, i) => ({
      hz: f * r * (1 + 0.046 * noise()),
      amp: (i === 0 ? 0.78 : 0.42 + 0.26 * noise()) / (1 + i * 0.18),
      d: decay * (1 + i * 0.18 + 0.28 * noise()),
    }))
    .filter((m) => m.hz < 9900)
  let body = 0
  return (t) => {
    if (t < 0) return 0
    body += 0.18 * (noise() - body)
    let x = 0
    for (const m of modes) x += m.amp * sin(m.hz * t) * Math.exp(-t * m.d)
    return Math.tanh(0.78 * x * ring + noise() * 1.8 * Math.exp(-220 * t) + body * 2 * Math.exp(-36 * t))
  }
}
// Trim leading room tone, resample and normalize before layering.
function recording(file, speed = 1) {
  const raw = execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-i',
    folder + '/' + file,
    '-af',
    'asetrate=' + Math.round(44100 * speed),
    '-ar',
    String(rate),
    '-ac',
    '1',
    '-f',
    'f32le',
    '-',
  ])
  const samples = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4)
  const peak = samples.reduce((max, x) => Math.max(max, Math.abs(x)), 0.001)
  const start = Math.max(0, samples.findIndex((x) => Math.abs(x) > 0.08 * peak) - 40)
  return (t) => (samples[start + Math.round(t * rate)] ?? 0) / peak
}
const heavy = 'impactMetal_heavy_001.ogg'
for (const [name, f, d, files] of [
  ['light', 704, 22, ['clink1_0.wav', 'clink2.wav', 'clink3.wav']],
  ['medium', 324, 11, ['bing1.wav', 'thud2.wav', 'thud3.wav']],
  ['heavy', 161, 6, [heavy, 'bong1.wav', heavy]],
]) {
  for (const [i, file] of files.entries()) {
    const base = f * [0.92, 1.13, 0.77][i]
    const a = plate(base, d, 1),
      b = plate(base * 1.34, d * 1.46, 0.8)
    const metal = recording(file, [1, 0.89, 0.76][i])
    render(name + (i + 1), 6 / d + 0.12, (t) => metal(t) + 0.36 * a(t) + 0.19 * b(t - 0.006 * (i + 1)))
  }
}
const clank = recording('clink2.wav', 0.68)
const shards = [0, 0.078, 0.23, 0.34, 0.51, 0.63, 0.71].map((at, i) => ({
  at,
  fn: plate(380 + noise() * 240, 10 + i * 2, 0.87),
}))
render(
  'debris',
  1.04,
  (t) => clank(t) + 0.65 * shards.reduce((sum, { at, fn }, i) => sum + fn(t - at) / (1 + i * 0.45), 0),
)
