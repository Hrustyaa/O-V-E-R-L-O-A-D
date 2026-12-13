// Offline edits of CC0 field recordings. See ASSET_LICENSES.md for sources.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
const folder = process.argv[2]
if (!folder) throw Error('Pass the source directory described in ASSET_LICENSES.md')
const { sources } = JSON.parse(readFileSync('public/audio-manifest.json'))
for (const { file, sha256 } of sources.filter((s) => s.license === 'CC0-1.0')) {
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

// Print each contact offline to a single voice. Use distinct recorded attacks
// and short cuts of real panel flex or metal crushing. All offsets are in
// seconds before the speed change, relative to the MP3s in audio-manifest.json.
const cut = (file, offset, speed, seconds, low, high) =>
  take(file, speed, offset, seconds, 'highpass=f=' + low + ',lowpass=f=' + high)
const touch1 = cut('424031_3314714-hq.mp3', 0, 0.93, 0.21, 46, 3150)
const touch2 = cut('445775_8292592-hq.mp3', 2.635, 1, 0.24, 50, 3200)
const touch3 = cut('387983_6221013-hq.mp3', 2.744, 0.94, 0.28, 50, 3050)
const bump1 = cut('396686_255403-hq.mp3', 2.536, 0.94, 0.24, 39, 3350)
const bump2 = cut('675472_2524442-hq.mp3', 9.686, 0.84, 0.34, 46, 2700)
const bump3 = cut('344592_6125852-hq.mp3', 0.72, 0.8, 0.4, 45, 2850)
const slam1 = cut('798843_9839964-hq.mp3', 17.637, 0.92, 0.56, 32, 3450)
const slam2 = cut('475221_3248005-hq.mp3', 0, 0.85, 0.48, 34, 3350)
const slam3 = cut('798843_9839964-hq.mp3', 4.9, 0.83, 0.59, 34, 3350)
const contact = cut('798843_9839964-hq.mp3', 7.91, 0.94, 0.31, 37, 1550)
const crease = cut('675466_2524442-hq.mp3', 0.133, 0.94, 0.22, 115, 2850)
const fold = cut('675475_2524442-hq.mp3', 0.133, 0.78, 0.32, 92, 3000)
const scrapeBody = cut('675475_2524442-hq.mp3', 6.896, 0.88, 0.25, 105, 2700)
const gate = cut('675906_2524442-hq.mp3', 0.071, 0.94, 0.45, 64, 3300)
const wreck = cut('487143_2524442-hq.mp3', 8.009, 0.9, 0.38, 83, 3300)
const buckle = cut('675460_2524442-hq.mp3', 2.373, 0.95, 0.42, 68, 3250)
render('light1', 0.21, (t) => touch1(t) + 0.34 * crease(t - 0.017), false, 0.7)
render('light2', 0.24, (t) => touch2(t) + 0.47 * scrapeBody(t - 0.008), false, 0.69)
render('light3', 0.28, (t) => touch3(t) + 0.26 * fold(t - 0.033), false, 0.68)
render('medium1', 0.32, (t) => bump1(t) + 0.6 * crease(t - 0.017), false, 0.69)
render('medium2', 0.36, (t) => 0.8 * bump2(t) + 0.87 * contact(t) + 0.58 * fold(t - 0.007), false, 0.71)
render('medium3', 0.4, (t) => 0.75 * bump3(t) + 0.8 * touch2(t) + 0.68 * scrapeBody(t - 0.028), false, 0.71)
render('heavy1', 0.56, (t) => slam1(t) + 0.97 * gate(t - 0.018) * Math.exp(-2.15 * t))
render('heavy2', 0.48, (t) => slam2(t) + 0.93 * wreck(t - 0.013) * Math.exp(-2.4 * t), false, 0.74)
render('heavy3', 0.59, (t) => slam3(t) + 0.96 * buckle(t - 0.025) * Math.exp(-2.1 * t))

const shear = recording('mechanical1.wav', 0.77, 'highpass=f=50,lowpass=f=2150,lowpass=f=3400', false)
render('debris', 0.34, (t) => shear(t + 0.419))
const clank = recording('clank1.wav', 0.64, 'highpass=f=74,lowpass=f=2200')
const rattle = recording('rattle1.wav', 0.66, 'highpass=f=88,lowpass=f=1900')
render('landing', 0.61, (t) => clank(t + 0.075) + 0.48 * rattle(t))
