// Inspect all live catalogue selections at the smallest supported contest viewport.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
const dir = process.env.OVERLOAD_SHOTS || 'release/finalqa/catalog'
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
const p = await browser.newPage({ viewport: { width: 960, height: 540 }, serviceWorkers: 'block' })
const errors = [],
  parts = [],
  tasks = []
p.setDefaultTimeout(6000)
p.on('pageerror', (e) => errors.push(e.message))
p.on('response', (r) => {
  if (r.status() >= 400) errors.push(r.url())
})
const click = (name) => p.getByRole('button', { name, exact: true }).first().click()
try {
  await p.goto((process.env.BASE_URL || 'http://127.0.0.1:4173/') + '?metrics')
  await click('Магазин')
  const entries = p.locator('.ovw-list button')
  await entries.first().waitFor()
  assert.equal(await entries.count(), 50)
  for (let i = 0; i < 50; i++) {
    const row = entries.nth(i)
    await row.click()
    assert.equal(await row.getAttribute('aria-pressed'), 'true')
    const expected = await row
      .locator('span')
      .nth(1)
      .evaluate((s) => s.firstChild.textContent)
    const name = await p.locator('.ovw-spec-scroll h2').textContent()
    assert.equal(name, expected)
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))))
    const stats = await p.evaluate(() => window.overloadStats.renderer)
    assert.ok(stats.triangles > 0)
    parts.push({ name, ...stats })
    await p.screenshot({ path: dir + '/part-' + i + '.jpg', quality: 70 })
  }
  assert.equal(new Set(parts.map((r) => r.name)).size, 50)
  await p.keyboard.press('Escape')
  await click('Режимы игры')
  await click('Испытания')
  const challenges = p.locator('.trial-link')
  await challenges.first().waitFor()
  assert.equal(await challenges.count(), 18)
  for (let i = 0; i < 18; i++) {
    await challenges.nth(i).click()
    const goal = await p.locator('.trial-goal').textContent()
    assert.ok(goal.length > 2)
    tasks.push(goal)
    await p.locator('.trial-help').click()
    assert.equal(await p.locator('.trial-help').getAttribute('aria-expanded'), 'true')
    await p.locator('.trial-help').click()
    await p.screenshot({ path: dir + '/trial-' + (i + 1) + '.jpg', quality: 70 })
  }
  assert.equal(new Set(tasks).size, 18)
  console.log(parts.length, 'unique components', tasks.length, 'unique trials')
  assert.deepEqual(errors, [])
} catch (e) {
  await p.screenshot({ path: dir + '/failure.jpg' })
  throw e
} finally {
  await writeFile(dir + '/catalog.json', JSON.stringify({ parts, tasks, errors }, null, 2))
  await browser.close()
}
