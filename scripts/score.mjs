// Original OVERLOAD score. Run from repo root with Node and FFmpeg (libmp3lame).
import { execFileSync } from 'node:child_process'
const rate = 32000,
  sin = (x) => Math.sin(2 * Math.PI * x)
let seed = 348
const noise = () => (seed = (seed * 16807) % 2147483647) / 1073741824 - 1
function score(name, beat, bars, arrange) {
  const length = rate * beat * 4 * bars,
    pcm = new Float32Array(length * 2)
  // Wrap note releases and stereo reflections onto the first bar.
  function note(at, duration, pan, sample) {
    const start = Math.round(at * beat * rate)
    for (let i = 0; i < duration * rate; i++) {
      const t = i / rate,
        x = sample(t) * Math.min(1, (duration - t) * 40)
      const j = ((start + i) % length) * 2
      pcm[j] += x * Math.sqrt(1 - pan)
      pcm[j + 1] += x * Math.sqrt(1 + pan)
    }
  }
  for (let bar = 0; bar < bars; bar++) arrange(note, bar * 4, bar)
  for (let i = 0; i < pcm.length; i++)
    pcm[i] =
      (name === 'combat' ? 0.62 : 0.83) * Math.tanh(pcm[i]) * Math.min(1, i / 128, (pcm.length - i) / 128)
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
      '2',
      '-i',
      '-',
      '-c:a',
      'libmp3lame',
      '-b:a',
      '128k',
      'public/audio/' + name + '.mp3',
    ],
    { input: pcm },
  )
}
function bell(note, at, f, level) {
  for (let i = 0; i < 5; i++)
    note(
      at + i * 0.75,
      2.7,
      i % 2 ? -0.64 : 0.58,
      (t) =>
        level *
        0.46 ** i *
        Math.min(1, t * 120) *
        Math.exp(-2 * t) *
        sin(f * t + 0.36 * Math.exp(-6 * t) * sin(f * 2.71 * t)),
    )
}
score('ambient', 1, 12, (note, b, bar) => {
  const f = [55, 55, 55, 55, 43.654, 43.654, 43.654, 43.654, 49, 49, 51.913, 49][bar]
  for (const side of [-1, 1]) {
    note(b, 8, 0.58 * side, (t) => {
      const phase = (f + 0.09 * side) * t + 0.08 * sin(t * 0.25)
      return (
        sin(t / 16) ** 2 *
        (0.092 * sin(phase) +
          0.041 * sin(phase * 3) +
          0.024 * sin(phase * 4) +
          0.019 * sin(phase * 9 + 0.15 * sin(t * 0.43)))
      )
    })
    let rumble = 0
    note(b + 1, 6, side * 0.7, (t) => {
      rumble += 0.023 * (noise() - rumble)
      return 0.18 * rumble * sin(t / 12) ** 2
    })
  }
  if (bar % 3 !== 2) bell(note, b + 1.5, [330, 440, 220, 493.88, 349.23, 261.63][bar % 6], 0.072)
  note(b, 2, 0, (t) => 0.16 * sin(49 * t - 0.7 * Math.exp(-36 * t)) * Math.exp(-4 * t) * Math.min(1, t * 80))
})
score('combat', 0.5, 16, (note, b, bar) => {
  const f = [55, 55, 58.27, 49, 55, 55, 43.654, 49][bar % 8]
  const pattern = bar % 4 === 3 ? [0, 0.75, 1.5, 2, 2.5, 3, 3.25, 3.5] : [0, 0.5, 0.75, 1.5, 2, 2.75, 3.5]
  for (const pos of pattern) {
    const root = pos === 3.5 ? f * 1.5 : f
    for (const side of [-1, 1])
      note(b + pos, 0.23, 0.53 * side, (t) => {
        const p = root * t * (1 + side * 0.003) + 0.047 * (1 - Math.exp(-55 * t))
        const chord = sin(p * 2) + 0.69 * sin(p * 3) + 0.38 * sin(p * 4) + 0.14 * noise() * Math.exp(-90 * t)
        return (
          0.145 * Math.tanh(3 * chord) * Math.min(1, t * 500) * Math.exp(-(pos % 1 === 0.75 ? 26 : 10) * t)
        )
      })
    note(b + pos, 0.24, 0, (t) => 0.31 * sin(root * t) * Math.min(1, t * 250) * Math.exp(-8 * t))
  }
  for (const pos of [0, 1.5, 2, bar % 2 ? 3.5 : 2.75])
    note(
      b + pos,
      0.38,
      0,
      (t) => 0.84 * sin(47 * t - 1.22 * Math.exp(-112 * t)) * Math.exp(-11 * t) * Math.min(1, t * 1200),
    )
  for (const pos of [1, 3])
    note(
      b + pos,
      0.29,
      -0.1,
      (t) =>
        0.24 * noise() * Math.min(1, t * 450) * Math.exp(-19 * t) +
        0.38 * Math.min(1, t * 850) * sin(176 * t - 0.35 * Math.exp(-90 * t)) * Math.exp(-25 * t),
    )
  let last = 0
  for (let j = 0; j < 16; j++)
    note(b + j / 4, j % 4 === 2 ? 0.19 : 0.059, j % 2 ? 0.48 : -0.34, (t) => {
      const n = noise(),
        x = n - last
      last = n
      return (j % 4 === 2 ? 0.072 : 0.031) * Math.min(1, t * 600) * x * Math.exp(-(j % 4 === 2 ? 22 : 72) * t)
    })
  if (bar >= 4 && bar < 14) bell(note, b + 0.5, f * [8, 12, 9, 6][bar % 4], 0.145)
  if (bar % 4 === 0) note(b, 1.9, 0.32, (t) => 0.19 * noise() * Math.exp(-3 * t))
})
