import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const b = await chromium.launch({ channel: 'chrome' })
const p = await b.newPage({ viewport: { width: 1280, height: 720 } })
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
try {
  await p.context().setOffline(true)
  await p.goto(pathToFileURL('release/OVERLOAD-presentation.html').href)
  await p.evaluate(() => document.fonts.ready)
  for (let i = 0; i < 9; i++) {
    const active = p.locator('article.active')
    await active.waitFor()
    await p.evaluate(() => document.fonts.ready)
    assert.equal(await active.evaluate((n) => Array.from(n.parentElement.children).indexOf(n)), i)
    assert.ok(
      await active.evaluate((n) =>
        Array.from(n.querySelectorAll('img')).every((img) => img.naturalWidth > 0),
      ),
    )
    await p.screenshot({ path: '/tmp/overload-qa/slide' + (i + 1) + '.jpg' })
    await p.keyboard.press('ArrowRight')
  }
  await p.keyboard.press('Home')
  assert.equal(await p.locator('article:first-child.active').count(), 1)
  console.log('9 slides offline', errors)
  await p.goto(pathToFileURL('docs/OVERLOAD.webm').href)
  const length = await p.locator('video').evaluate(async (v) => {
    v.muted = true
    await v.play()
    v.currentTime = 3
    await new Promise((ok) => (v.onseeked = ok))
    return [v.duration, v.videoWidth, v.videoHeight]
  })
  console.log('WebM', length)
  assert.ok(length[1] === 1280 && length[2] === 720)
  assert.deepEqual(errors, [])
} finally {
  await b.close()
}
