// Offline edits of CC0 recordings and CC BY-SA 3.0 game effects. See ASSET_LICENSES.md for sources.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
const folder = process.argv[2]
if (!folder) throw Error('Pass the source directory described in ASSET_LICENSES.md')
const { sources } = JSON.parse(readFileSync('public/audio-manifest.json'))
for (const { file, sha256 } of sources.filter(
  (s) => !s.uses.includes('ambient') && !s.uses.includes('combat'),
)) {
  if (
    createHash('sha256')
      .update(readFileSync(folder + '/' + file))
      .digest('hex') !== sha256
  )
    throw Error('Check source file: ' + file)
}
const rate = 24000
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
  const raw = execFileSync(
    'ffmpeg',
    [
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
    ],
    { maxBuffer: 8000000 },
  )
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
// Isolate a recorded attack, allowing the hardware to ring out naturally.
function take(file, speed, offset, duration, eq = 'highpass=f=65,lowpass=f=2350') {
  const raw = recording(file, speed, eq, false)
  const at = offset / speed
  let peak = 0.001
  for (let i = 0; i < duration * rate; i++) peak = Math.max(peak, Math.abs(raw(at + i / rate)))
  return (t) =>
    t < 0 || t >= duration ? 0 : (raw(at + t) / peak) * Math.min(1, t * 200, (duration - t) * 14)
}
const workshop = (name) => 'workshop/workshop - ' + name + '.wav'
const fan = 'fan_interval.wav'
const drill = workshop('drill long')
const chain = workshop('machine')
for (const [name, pitch, hum, seconds] of [
  ['motorLow', 0.66, 0.48, 3.6],
  ['motorHigh', 0.88, 0.32, 2.6],
]) {
  const bearing = wrap(recording(fan, pitch, 'highpass=f=55,lowpass=f=2100', false), 0.08, seconds, 0.23)
  const coil = wrap(
    recording('loop_generator_1.mp3', pitch * 1.4, 'highpass=f=33,lowpass=f=750', false),
    0.09,
    seconds,
    0.23,
  )
  const gears =
    name === 'motorHigh'
      ? wrap(recording(chain, 0.42, 'highpass=f=90,lowpass=f=1150', false), 1.25, seconds, 0.23)
      : null
  render(name, seconds, (t) => bearing(t) + hum * coil(t) + (gears ? 0.17 * gears(t) : 0), true)
}
for (const [name, speed, duration] of [
  ['rotorLow', 0.215, 3.1],
  ['rotorHigh', 0.31, 2.7],
]) {
  const spin = wrap(
    recording(drill, speed, 'highpass=f=52,lowpass=f=1450,equalizer=f=325:t=q:w=1.8:g=-5', false),
    3.1,
    duration,
    0.31,
  )
  const bearing =
    name === 'rotorLow'
      ? wrap(recording(fan, 0.71, 'highpass=f=45,lowpass=f=1050', false), 0.12, duration, 0.31)
      : wrap(recording(chain, 0.28, 'highpass=f=56,lowpass=f=1050', false), 2.5, duration, 0.31)
  render(name, duration, (t) => spin(t) * 0.62 + bearing(t) * 0.75, true, 0.72)
}
const rub = wrap(
  recording(workshop('dragging metal'), 0.85, 'highpass=f=95,lowpass=f=2100', false),
  1.71,
  1.58,
  0.26,
)
const grit = wrap(
  recording(workshop('quiet scrape'), 0.7, 'highpass=f=180,lowpass=f=1850', false),
  0.28,
  1.58,
  0.26,
)
render('scrape', 1.58, (t) => rub(t) * 0.82 + grit(t) * 0.72, true, 0.75)
const valve = recording(
  'steam hisses - Marker #2.wav',
  0.56,
  'highpass=f=280,lowpass=f=1750,lowpass=f=2550',
  false,
)
render('steam', 1.24, (t) => valve(t) * Math.min(1, t * 42, (1.24 - t) * 12), true, 0.62)
const clunk = recording('lightclunk1.wav', 0.93)
render('click', 0.115, clunk)

// Switch, wrench, latch and falling metal replace tonal UI and warning beeps.
const knock = take(workshop('dull hammering'), 0.87, 0.22, 0.36)
const second = take(workshop('dull hammering'), 0.93, 0.636, 0.35)
const thud = take(workshop('thuds'), 0.81, 0.58, 0.35)
const latch = take('mechanical1.wav', 0.72, 0.32, 0.37)
const ratchet = take(workshop('ratchet2'), 0.32, 0.1, 0.52, 'highpass=f=480,lowpass=f=2450,lowpass=f=1950')
const plate = take(workshop('metal clatter'), 0.69, 0.412, 1.25, 'highpass=f=92,lowpass=f=2050')
const lock = recording('clank1.wav', 0.5, 'highpass=f=80,lowpass=f=1650')
const chainFall = recording('rattle1.wav', 0.55, 'highpass=f=120,lowpass=f=1750')
const strike = recording('thud2.wav', 0.61, 'highpass=f=65,lowpass=f=1800')
const low = recording('impactMetal_heavy_001.ogg', 0.62, 'highpass=f=39,lowpass=f=1300')
render('alarm', 1.95, (t) => knock(t) + 0.8 * second(t - 0.23), true, 0.72)
render('count', 0.29, (t) => knock(t) + 0.49 * clunk(t), false, 0.64)
render('start', 0.74, (t) => second(t) + 0.83 * strike(t) + 1.15 * low(t))
render('buy', 0.44, (t) => thud(t) + 0.67 * clunk(t) + 0.31 * ratchet(t - 0.009) + 0.6 * latch(t - 0.092))
render('open', 0.98, (t) => 0.52 * ratchet(t) + latch(t - 0.12) + 0.6 * plate(t - 0.34))
render(
  'reward',
  0.96,
  (t) => latch(t) + 0.33 * ratchet(t - 0.03) + 0.55 * plate(t - 0.21) + 0.4 * chainFall(t - 0.32),
)
render(
  'win',
  1.29,
  (t) =>
    knock(t) + second(t - 0.14) + 0.53 * chainFall(t - 0.32) + 0.82 * plate(t - 0.28) + 1.25 * low(t - 0.28),
)
render('loss', 1.15, (t) => knock(t) + lock(t) + 1.05 * low(t) + 0.43 * plate(t - 0.34))

// Stunt Rally game sounds. One baked voice per contact, separate cuts for
// first contact and the short secondary collapse. See sounds/crash/_crash.txt.
// These WAV adaptations remain CC BY-SA 3.0 (public/audio-manifest.json).
const crash = (n, speed, duration, lo = 38, hi = 3500) =>
  take(
    'sounds/crash/' + String(n).padStart(2, '0') + '.wav',
    speed,
    n === 8 ? 0.018 : n === 1 ? 0.02 : 0,
    duration,
    'highpass=f=' + lo + ',lowpass=f=' + hi,
  )

render('light1', 0.27, crash(1, 0.92, 0.27), false, 0.78)
render('light2', 0.27, crash(2, 0.89, 0.27), false, 0.7)
render('light3', 0.29, crash(3, 0.88, 0.29), false, 0.74)
const body = crash(4, 0.77, 0.36, 39, 1750)
const brace = crash(5, 0.73, 0.43, 39, 2100)
const flex = crash(6, 0.82, 0.4, 43, 2200)
const peel = crash(7, 0.82, 0.42, 40, 2800)
const snap = crash(8, 0.8, 0.62, 36, 3400)
const split = crash(9, 0.73, 0.64, 35, 2900)
const tumble = crash(11, 0.78, 0.68, 36, 2900)
render('medium1', 0.38, (t) => body(t) + 0.22 * flex(t - 0.017), false, 0.7)
render('medium2', 0.41, (t) => brace(t) + 0.2 * peel(t - 0.012), false, 0.7)
render('medium3', 0.42, (t) => 0.56 * flex(t) + 0.82 * brace(t - 0.023), false, 0.68)
render('heavy1', 0.62, (t) => 0.92 * body(t) + snap(t - 0.014), false, 0.82)
render('heavy2', 0.64, (t) => 0.78 * brace(t) + split(t - 0.018), false, 0.82)
render('heavy3', 0.68, (t) => 0.95 * body(t) + tumble(t - 0.011), false, 0.8)

// The game ships a roll-cage crunch separately from its tonal screech.
// Only the former plays during sustained deformation.
const cage = recording('sounds/crash/scrap.wav', 0.78, 'highpass=f=54,lowpass=f=2450', false)
render('crush', 1.7, wrap(cage, 0.24, 1.7, 0.22), true, 0.73)

const shear = recording('mechanical1.wav', 0.77, 'highpass=f=50,lowpass=f=2150,lowpass=f=3400', false)
render('debris', 0.34, (t) => shear(t + 0.419))
const clank = recording('clank1.wav', 0.64, 'highpass=f=74,lowpass=f=2200')
const rattle = recording('rattle1.wav', 0.66, 'highpass=f=88,lowpass=f=1900')
render('landing', 0.61, (t) => clank(t + 0.075) + 0.48 * rattle(t))
