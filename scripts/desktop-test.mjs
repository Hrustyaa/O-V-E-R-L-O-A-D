import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
const path = process.argv[2]
const app = await electron.launch(path ? { executablePath: path } : { args: ['.'] })
try {
  const win = await app.firstWindow(),
    errors = []
  win.on('pageerror', (e) => errors.push(e.message))
  await win.locator('.main-nav').waitFor({ timeout: 12000 })
  console.log(
    await win.evaluate(() => ({
      width: innerWidth,
      height: innerHeight,
      platform: window.overloadDesktop?.platform,
      node: typeof require,
      ready: document.title,
    })),
  )
  await win.getByRole('button', { name: 'Быстрый бой' }).click()
  await win.locator('.vitals').waitFor()
  await win.keyboard.down('w')
  await win.waitForTimeout(2500)
  await win.keyboard.up('w')
  console.log(await win.locator('.speed').innerText())
  await win.screenshot({ path: '/tmp/overload-qa/desktop.jpg', quality: 90 })
  assert.deepEqual(errors, [])
} finally {
  await app.close()
}
