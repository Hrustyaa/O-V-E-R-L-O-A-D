// Offline edits of the two credited recordings. No generated music or runtime FFmpeg.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const folder = process.argv[2]
if (!folder) throw Error('Pass the directory with the original recordings listed in ASSET_LICENSES.md')
const { sources } = JSON.parse(readFileSync('public/audio-manifest.json'))
const loops = JSON.parse(readFileSync('src/audio-loops.json'))

function edit(name, start, overlap, eq) {
  const track = sources.find((s) => s.uses.includes(name))
  const file = join(folder, track.file)
  if (createHash('sha256').update(readFileSync(file)).digest('hex') !== track.sha256)
    throw Error('Check original recording: ' + file)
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

// 32 bars at 92 BPM. Resolve the overlap at the head of the next phrase.
edit('ambient', 20.8, 0.3, 'highpass=f=31,highshelf=f=6400:g=-1.7,volume=-7.6dB')
// Native seamless 80-bar OGG at 160 BPM. Preserve the artist's wrap exactly.
edit('combat', 0, 0, 'highpass=f=36,equalizer=f=2750:t=q:w=0.95:g=-1.8,highshelf=f=6200:g=-2.5,volume=-8.8dB')
