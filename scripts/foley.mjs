// Offline CC0 recordings and original OVERLOAD cues. See ASSET_LICENSES.md for sources.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
const folder = process.argv[2]
if (!folder) throw Error('Pass the source directory described in ASSET_LICENSES.md')
const { sources } = JSON.parse(readFileSync('public/audio-manifest.json'))
for (const { file, sha256 } of sources) {
  if (
    createHash('sha256')
      .update(readFileSync(folder + '/' + file))
      .digest('hex') !== sha256
  )
    throw Error('Check source file: ' + file)
}
const rate = 24000,
  sin = (x) => Math.sin(2 * Math.PI * x)
function render(name, seconds, fn, loop = false, peakLimit = 0.82) {
  const pcm = new Float32Array(rate * seconds)
  let peak = 0.01
  for (let i = 0; i < pcm.length; i++) {
    const t = i / rate
    pcm[i] = fn(t) * (loop ? 1 : Math.min(1, t * 550, (seconds - t) * 40))
    peak = Math.max(peak, Math.abs(pcm[i]))
  }
  for (let i = 0; i < pcm.length; i++) pcm[i] *= peakLimit / peak
  if (loop) {
    // Rotate within the smooth overlap to put the wrap point on a shallow slope.
    let best = 1
    for (let i = 2; i < 0.01 * rate; i++)
      if (Math.abs(pcm[i] - pcm[i - 1]) < Math.abs(pcm[best] - pcm[best - 1])) best = i
    const prefix = pcm.slice(0, best)
    pcm.copyWithin(0, best)
    pcm.set(prefix, pcm.length - best)
  }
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

// FFmpeg first normalizes the source rate. Cut room tone only on one-shots.
function recording(file, speed = 1, eq = 'highpass=f=40,lowpass=f=3600', trim = true) {
  const raw = execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-i',
    folder + '/' + file,
    '-af',
    'aresample=48000,asetrate=' + Math.round(48000 * speed) + ',aresample=' + rate + ',' + eq,
    '-ac',
    '1',
    '-f',
    'f32le',
    '-',
  ])
  const data = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4)
  const peak = data.reduce((max, x) => Math.max(max, Math.abs(x)), 0.001)
  const start = trim ? Math.max(0, data.findIndex((x) => Math.abs(x) > 0.09 * peak) - 48) : 0
  return (t) => (data[start + Math.round(t * rate)] ?? 0) / peak
}

// Cross-fade the end onto the beginning, so loops have continuous motion through the seam.
function wrap(sample, start, seconds, fade) {
  return (t) => {
    const f = (Math.min(1, t / fade) * Math.PI) / 2
    return sample(start + t) * Math.sin(f) + sample(start + t + seconds) * Math.cos(f)
  }
}
const fan = 'fan_interval.wav',
  generator = 'loop_generator_1.mp3'
for (const [name, pitch, hum, seconds] of [
  ['motorLow', 0.66, 0.48, 3.6],
  ['motorHigh', 0.99, 0.24, 2.6],
  ['rotorLow', 0.8, 0, 3.1],
  ['rotorHigh', 1.25, 0, 2],
]) {
  const bearing = wrap(recording(fan, pitch, 'highpass=f=55,lowpass=f=2100', false), 0.08, seconds, 0.23)
  const coil = wrap(
    recording(generator, pitch * 1.4, 'highpass=f=33,lowpass=f=750', false),
    0.09,
    seconds,
    0.23,
  )
  render(name, seconds, (t) => bearing(t) + hum * coil(t), true)
}
const rub = wrap(recording('scrape-1.wav', 0.68, 'highpass=f=145,lowpass=f=2400', false), 0.27, 0.92, 0.1)
const grit = wrap(recording('scrape-4.wav', 0.94, 'highpass=f=300,lowpass=f=1900', false), 0.12, 0.92, 0.1)
render('scrape', 0.92, (t) => rub(t) + 0.4 * grit(t), true)
const valve = wrap(recording('scrape-6.wav', 0.75, 'highpass=f=580,lowpass=f=2350', false), 0.1, 1.06, 0.12)
render('steam', 1.06, valve, true)
const clunk = recording('lightclunk1.wav', 0.93)
render('click', 0.115, clunk)
const pulse = (u, hz) => Math.min(1, u * 76) * Math.exp(-15 * u) * (sin(hz * u) + 0.25 * sin((hz / 2) * u))
render('alarm', 1.8, (t) => pulse(t % 0.9, t < 0.9 ? 490 : 367), true, 0.61)
render('count', 0.28, (t) => pulse(t, 366), false, 0.69)
render(
  'start',
  0.55,
  (t) =>
    pulse(t, 550) * 0.52 + sin(65 * t - 0.55 * Math.exp(-28 * t)) * Math.min(1, t * 110) * Math.exp(-8 * t),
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
        Math.min(1, u * 128) *
          Math.exp(-5 * u) *
          (sin(p + 0.075 * sin(p * 2)) + 0.28 * sin(p * 1.501) + 0.34 * sin(p * 0.5))
      )
    }, 0),
  )
}

// A single rendered hit per impulse. No resonant oscillators or scripted rebounds.
for (const [index, file] of ['clink1_0.wav', 'clink2.wav', 'clink3.wav'].entries()) {
  const light = recording(file, [0.82, 0.69, 0.72][index], 'highpass=f=80,lowpass=f=2350')
  render('light' + (index + 1), 0.24, (t) => light(t) * Math.exp(-5 * t))
}
const body = recording('impactMetal_heavy_001.ogg', 0.86, 'highpass=f=35,lowpass=f=1500')
for (const [index, file] of ['lightclunk1.wav', 'thud2.wav', 'thud3.wav'].entries()) {
  const mid = recording(file, [0.62, 0.83, 0.75][index])
  render('medium' + (index + 1), 0.48, (t) => mid(t) + 0.54 * body(t))
}
for (const [index, file] of ['thud2.wav', 'bong1.wav', 'thud3.wav'].entries()) {
  const crunch = recording(file, [0.56, 0.55, 0.49][index], 'highpass=f=40,lowpass=f=3000')
  const bass = recording(
    'impactMetal_heavy_001.ogg',
    [0.61, 0.57, 0.69][index],
    'highpass=f=32,lowpass=f=1800',
  )
  const shell = recording('bong1.wav', [0.38, 0.49, 0.45][index])
  render(
    'heavy' + (index + 1),
    0.95,
    (t) => bass(t) + Math.exp(-5 * t) * (0.57 * crunch(t) + 0.36 * shell(t)),
  )
}
const shear = recording('mechanical1.wav', 0.77, 'highpass=f=50,lowpass=f=2150,lowpass=f=3400', false)
render('debris', 0.34, (t) => shear(t + 0.419))
const clank = recording('clank1.wav', 0.7)
const rattle = recording('rattle1.wav', 0.77)
render('landing', 0.61, (t) => clank(t + 0.075) + 0.48 * rattle(t))
