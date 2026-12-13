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
await writeFile('public/THIRD_PARTY_NOTICES.txt', notices.join('\n\n') + '\n')
