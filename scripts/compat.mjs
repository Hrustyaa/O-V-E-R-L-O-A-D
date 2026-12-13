import { firefox, webkit, chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
const dir = process.env.OVERLOAD_SHOTS || '/tmp/overload-qa'
await mkdir(dir, { recursive: true })
const base = process.env.BASE_URL || 'http://127.0.0.1:4173/'
for (const engine of [chromium, firefox, webkit]) {
  let browser
  try {
    browser = await engine.launch(engine === chromium ? { channel: 'chrome' } : {})
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 140))
    })
    await page.goto(base)
    page.setDefaultTimeout(9000)
    console.log(
      engine.name(),
      browser.version(),
      await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2')),
    )
    await page.locator('.main-action').waitFor()
    if (engine === chromium) {
      await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
      await page.waitForFunction(() => !!navigator.serviceWorker.controller)
      console.log(
        await page.evaluate(async () => [
          navigator.serviceWorker.controller?.scriptURL,
          await caches.keys(),
          (await (await caches.open((await caches.keys())[0])).keys()).length,
        ]),
      )
      page.on('requestfailed', (r) => console.log('failed', r.url(), r.failure()))
      await page.context().setOffline(true)
      await page.reload()
      await page.locator('.main-action').waitFor()
      console.log('Offline cached boot OK')
    }
    await page.locator('.main-action').click()
    await page.locator('.speed').waitFor()
    await page.keyboard.down('w')
    await page.waitForTimeout(2400)
    await page.keyboard.up('w')
    console.log(await page.locator('.speed').innerText())
    assert.ok(parseInt(await page.locator('.speed').innerText()) > 0)
    assert.deepEqual(errors, [])
    await page.screenshot({ path: dir + '/' + engine.name() + '.jpg' })
  } catch (e) {
    console.error(e.message)
    process.exitCode = 1
  } finally {
    await browser?.close()
  }
}
