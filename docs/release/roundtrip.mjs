// Only ephemeral Playwright profiles. No saves or export files from the host.
import { chromium } from 'playwright'
import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'

const browser = await chromium.launch({ channel: 'chrome' })
const p = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const cdp = await p.context().newCDPSession(p)
const errors = []
p.setDefaultTimeout(9500)
p.on('pageerror', (err) => errors.push(err.message))
p.on('response', (r) => {
  if (r.status() >= 400) errors.push(r.url())
})
const btn = (name) => p.getByRole('button', { name, exact: true }).first()
const click = (name) => btn(name).click()
const press = (key) => p.keyboard.press(key)
const tick = (n) => p.waitForFunction((t) => window.overloadStats?.tick >= t, n)
const transfer = async (side) => {
  const box = p.locator('.ovw-' + side)
  const act = (label) => box.getByRole('button', { name: label, exact: true }).click()
  const wait = p.waitForEvent('download')
  await act('Экспорт')
  const dl = await wait
  const data = await readFile(await dl.path())
  const obj = JSON.parse(data)
  assert.ok((obj.current || obj).parts.length > 0)
  if (side === 'left') await p.locator('#ovw-name').fill('TEMP')
  const file = p.waitForEvent('filechooser')
  await act('Импорт')
  const confirm = side === 'right' ? p.waitForEvent('dialog').then((d) => d.accept()) : undefined
  await (await file).setFiles({ name: dl.suggestedFilename(), mimeType: 'application/json', buffer: data })
  await confirm
  if (side === 'left')
    await p.waitForFunction((expected) => document.querySelector('#ovw-name').value === expected, obj.name)
  else await p.locator('.ovw-toast').filter({ hasText: 'Готово' }).waitFor()
  console.log('export/import', dl.suggestedFilename(), data.length)
}
try {
  await p.goto((process.env.BASE_URL || 'http://127.0.0.1:4173/') + '?metrics')
  await click('Гараж')
  await p.locator('.ovw-head nav button').filter({ hasText: 'Чертежи' }).click()
  await transfer('left')
  await transfer('right')
  await p.locator('.ovw[aria-busy="false"]').waitFor()
  await p.reload()
  await p.locator('.main-nav').evaluate((el) => {
    let node = el[Object.keys(el).find((k) => k.startsWith('__reactFiber'))]
    while (node && !node.memoizedProps?.game) node = node.return
    const game = node.memoizedProps.game
    window.observeInput = () => [...game.input.held]
  })
  await click('Быстрый бой')
  await p.locator('.vitals').waitFor()
  await tick(3)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 })
  await p.keyboard.down('w')
  await p.keyboard.down('ArrowUp')
  await p.keyboard.down('ArrowDown')
  await p.keyboard.down('ArrowLeft')
  await tick(23)
  assert.ok((await p.evaluate(() => window.observeInput())).includes('KeyW'))
  await p.evaluate(() => window.dispatchEvent(new Event('blur')))
  assert.deepEqual(await p.evaluate(() => window.observeInput()), [])
  for (const key of ['w', 'ArrowUp', 'ArrowDown', 'ArrowLeft']) await p.keyboard.up(key)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
  await press('Escape')
  await click('Продолжить')
  await p.keyboard.down('w')
  await p.keyboard.down('Space')
  await tick(164)
  await p.keyboard.up('w')
  await p.keyboard.up('Space')
  await press('Escape')
  await click('Сдаться')
  await p.locator('.results').waitFor()
  await p.locator('#root > .pause').waitFor({ state: 'hidden' })
  await click('Повтор')
  const slider = p.locator('.replay input')
  await slider.press('Home')
  await slider.press('v')
  await p.locator('.pv').waitFor()
  await slider.press('v')
  await slider.press('x')
  await slider.press('c')
  await slider.press('Escape')
  await tick(9)
  await click('Назад')
  await click('Реванш')
  const repair = p.locator('.pause button').filter({ hasText: 'Ремонт' }).first()
  await p.locator('.vitals').or(repair).first().waitFor()
  if (await repair.isVisible()) await repair.click()
  await p.locator('.vitals').waitFor()
  await p.keyboard.down('w')
  await p.waitForFunction(
    () => window.overloadStats.mode === 'play' && parseInt(document.querySelector('.speed').innerText) > 5,
  )
  await p.keyboard.up('w')
  await press('Escape')
  await click('Выйти')
  await p.locator('.main-nav').waitFor()
  assert.deepEqual(errors, [])
  console.log('PASS held keys, blur at 6x CPU slowdown, resume, timeline, rematch and drive', errors)
} catch (error) {
  console.error((await p.locator('body').innerText()).slice(0, 950), errors)
  throw error
} finally {
  await browser.close()
}
