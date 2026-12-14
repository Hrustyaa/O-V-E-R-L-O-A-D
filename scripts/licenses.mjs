import { readFile, writeFile } from 'node:fs/promises'
const pkg = JSON.parse(await readFile('package.json', 'utf8'))
const notices = []
for (const dependency of [...Object.keys(pkg.dependencies), 'scheduler', 'electron']) {
  const root = 'node_modules/' + dependency
  const { version, license } = JSON.parse(await readFile(root + '/package.json', 'utf8'))
  const terms = await readFile(root + '/LICENSE', 'utf8')
  notices.push(
    dependency +
      ' ' +
      version +
      ' (' +
      license +
      ')\n' +
      terms
        .trimEnd()
        .split('\n')
        .map((s) => s.trimEnd())
        .join('\n'),
  )
}
const { sources, crashCredits } = JSON.parse(await readFile('public/audio-manifest.json', 'utf8'))
const isMusic = (s) => s.uses.includes('ambient') || s.uses.includes('combat')
const music = sources.filter(isMusic)
const credits = music.map((s) => [s.credit, s.work + ' — ' + s.url, s.changes, s.licenseURL].join('\n'))
const impacts = sources.filter((s) => s.license === 'CC-BY-SA-3.0')
const rally = impacts[0]
const adaptations = [...new Set(impacts.flatMap((s) => s.uses))].sort().map((name) => name + '.wav')
const effects = new Set(
  sources
    .filter((s) => !isMusic(s) && s.license === 'CC0-1.0')
    .map((s) => s.work + ' — ' + s.author + ' — ' + s.url),
)
const audio = [
  'OVERLOAD • MUSIC',
  ...credits,
  [
    'STUNT RALLY • COLLISION SOUND EFFECTS',
    rally.credit,
    rally.url,
    rally.changes,
    adaptations.join(', '),
    rally.licenseURL,
    ...crashCredits,
  ].join('\n'),
  'SOUND EFFECTS • CC0 1.0\nhttps://creativecommons.org/publicdomain/zero/1.0/\n' + [...effects].join('\n'),
  'For individual source files and checksums see audio-manifest.json.',
].join('\n\n')
await writeFile('public/THIRD_PARTY_NOTICES.txt', [audio, ...notices].join('\n\n') + '\n')
