import { readdir, writeFile, readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { relative, join, sep } from 'node:path'

const files = (await readdir('dist', { recursive: true, withFileTypes: true }))
  .filter((d) => d.isFile())
  .map((d) => './' + relative('dist', join(d.parentPath, d.name)).split(sep).join('/'))
  .filter((path) => path !== './sw.js')
  .sort()
const worker = await readFile(new URL('./service-worker.js', import.meta.url), 'utf8')
const hash = (bytes) => createHash('sha256').update(bytes).digest('base64')
const integrity = {}
const marker = /<meta name="overload-build" content="[a-f0-9]+">\n?/
const html = (await readFile('dist/index.html', 'utf8')).replace(marker, '')
for (const path of files) {
  const bytes = path === './index.html' ? html : await readFile('dist/' + path)
  integrity[path] = 'sha256-' + hash(bytes)
}
// Hash the unmarked entry point to keep repeated runs deterministic. Include the
// worker itself so a change in caching policy gets a separate atomic snapshot.
const version = createHash('sha256')
  .update(worker)
  .update(JSON.stringify(integrity))
  .digest('hex')
  .slice(0, 16)
const entry = html.replace('</head>', '<meta name="overload-build" content="' + version + '">\n</head>')
integrity['./index.html'] = 'sha256-' + hash(entry)
await writeFile('dist/index.html', entry)
await writeFile(
  'dist/sw.js',
  `const version = '${version}'\nconst integrity = ${JSON.stringify(integrity)}\n${worker}`,
)
