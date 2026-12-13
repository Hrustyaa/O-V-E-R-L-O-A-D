import { packager } from '@electron/packager'
import { cp, writeFile, mkdir, mkdtemp, readFile } from 'node:fs/promises'
import { join } from 'node:path'
await mkdir('release', { recursive: true })
const dir = await mkdtemp('release/input-')
await cp('dist', join(dir, 'dist'), { recursive: true })
await cp('desktop', join(dir, 'desktop'), { recursive: true })
const { version } = JSON.parse(await readFile('package.json', 'utf8'))
await writeFile(
  join(dir, 'package.json'),
  JSON.stringify({ version, name: 'overload', main: 'desktop/main.cjs' }),
)
const paths = await packager({
  dir,
  name: 'OVERLOAD',
  out: 'release',
  appBundleId: 'game.overload.circuit',
  asar: true,
  overwrite: true,
  prune: false,
  electronVersion: JSON.parse(await readFile('node_modules/electron/package.json', 'utf8')).version,
})
console.log(paths)
