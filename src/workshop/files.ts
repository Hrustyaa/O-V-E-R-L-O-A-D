import { check } from './check'

export function download(filename: string, payload: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export async function readFile(file: File, limit = 512 * 1024) {
  check(file.size <= limit)
  return JSON.parse(await file.text()) as unknown
}
