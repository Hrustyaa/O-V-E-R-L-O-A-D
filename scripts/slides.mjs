import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { resolve, extname } from 'node:path'
const html = await readFile('docs/presentation.html', 'utf8')
const files = new Set([...html.matchAll(/(?:src=|url\()['"]([^'"]+)['"]/g)].map((match) => match[1]))
let output = html
for (const file of files) {
  const type = { '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.jpg': 'image/jpeg' }[extname(file)]
  const asset = await readFile(resolve('docs', file))
  output = output.replaceAll(file, 'data:' + type + ';base64,' + asset.toString('base64'))
}
await mkdir('release', { recursive: true })
await writeFile('release/OVERLOAD-presentation.html', output)
console.log('Standalone deck', files.size, 'assets')
