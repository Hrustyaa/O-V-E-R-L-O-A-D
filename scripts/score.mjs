// Offline edits of the two credited recordings. No generated music or runtime FFmpeg.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const folder = process.argv[2]
if (!folder) throw Error('Pass the directory with the original MP3s listed in ASSET_LICENSES.md')
const { sources } = JSON.parse(readFileSync('public/audio-manifest.json'))
const loops = JSON.parse(readFileSync('src/audio-loops.json'))

function edit(name, start, overlap, eq) {
  const track = sources.find((s) => s.uses.includes(name))
  const file = join(folder, track.file)
  if (createHash('sha256').update(readFileSync(file)).digest('hex') !== track.sha256)
    throw Error('Check original MP3: ' + file)
  // Crossfade the continuation over the opening. Add real audio either side of the
  // loop so the decoder's delay and padding never occur at a playback boundary.
  const rate = 44100
  const pos = Math.round(start * rate)
  const n = Math.round(loops[name] * rate)
  const edge = Math.round(overlap * rate)
  const pad = Math.round(loops.padding * rate)
  const format = ['-f', 'f32le', '-ar', '44100', '-ac', '2']
  const audio = execFileSync(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-i',
      file,
      '-af',
      'aresample=44100,' + eq + ',atrim=start_sample=' + pos + ':end_sample=' + (pos + n + edge),
      ...format,
      '-',
    ],
    { maxBuffer: 64000000 },
  )
  if (audio.length !== (n + edge) * 8) throw Error('Wrong edit length ' + audio.length)
  // Equal-power crossfade of the recorded stereo channels, preserving sample alignment.
  const pcm = new Float32Array(audio.buffer, audio.byteOffset, audio.length / 4)
  for (let i = 0; i < edge; i++) {
    const a = i / (edge - 1)
    for (let ch = 0; ch < 2; ch++) {
      const k = 2 * i + ch
      pcm[k] = pcm[k] * Math.sqrt(a) + pcm[k + 2 * n] * Math.sqrt(1 - a)
    }
  }
  const input = Buffer.concat([
    audio.subarray((n - pad) * 8, n * 8),
    audio.subarray(0, n * 8),
    audio.subarray(0, pad * 8),
  ])
  execFileSync(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-y',
      ...format,
      '-i',
      '-',
      '-map_metadata',
      '-1',
      '-metadata',
      'artist=' + track.author,
      '-metadata',
      'title=' + track.work,
      '-metadata',
      'comment=' + track.credit + ' ' + track.url + ' ' + track.licenseURL + ' ' + track.changes,
      '-c:a',
      'libmp3lame',
      '-b:a',
      '128k',
      '-ar',
      '44100',
      '-ac',
      '2',
      'public/audio/' + name + '.mp3',
    ],
    { input },
  )
}

edit('ambient', 52, 6, 'highpass=f=32,equalizer=f=2650:t=q:w=0.9:g=-2,volume=-3dB')
// 32 bars at 100 BPM. The crossfade resolves just before the first downbeat.
edit('combat', 163.6, 1, 'highpass=f=38,equalizer=f=2900:t=q:w=0.85:g=-3.8,highshelf=f=5800:g=-2,volume=-5dB')
