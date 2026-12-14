import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const base = process.env.BASE_URL || 'http://127.0.0.1:4173/'
const dir = process.env.OVERLOAD_SHOTS || '/tmp/overload-qa'
await mkdir(dir, { recursive: true })
const errors = []
const page = await browser.newPage({ viewport: { width: 1672, height: 941 }, locale: 'ru-RU' })
page.on('pageerror', (e) => {
  console.log('pageerror', e)
  errors.push(e.message)
})
page.on('console', (m) => {
  if (['error', 'warning'].includes(m.type())) console.log(m.type(), m.text().slice(0, 220))
  if (m.type() === 'error') errors.push(m.text())
})
page.on('response', (r) => {
  if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
})
page.setDefaultTimeout(9000)
const one = (s) => page.locator(s)
const click = async (s) => {
  await page.getByRole('button', { name: s, exact: true }).first().click()
}
const shot = async (name) => {
  await page.waitForTimeout(275)
  await page.screenshot({ path: dir + '/' + name + '.jpg', quality: 93, scale: 'css' })
  const fit = await page.evaluate(() =>
    [
      ...document.querySelectorAll(
        '.main-nav,.vitals,.speed,.hints,.clock,.lab,.task,.replay,.resultBtns,.stack',
      ),
    ]
      .filter((n) => {
        const r = n.getBoundingClientRect()
        return r.x < 0 || r.y < 0 || r.right > innerWidth + 0.2 || r.bottom > innerHeight + 0.2
      })
      .map((n) => n.className),
  )
  console.log('captured', name, 'outside viewport', fit)
  assert.deepEqual(fit, [], 'Outside viewport on ' + name)
  assert.equal(await one('vite-error-overlay').count(), 0)
}
const press = (key) => page.keyboard.press(key)
const drive = async (ms) => {
  await page.keyboard.down('w')
  await page.keyboard.down('Space')
  await page.waitForTimeout(ms)
  await page.keyboard.up('w')
  await page.keyboard.up('Space')
}
const back = () => click('Назад')
async function go(mode) {
  await click('Режимы игры')
  await click(mode)
}
async function combat() {
  await one('.clock').waitFor()
  await page.waitForFunction(() => !document.querySelector('.countdown'))
}
try {
  await page.goto(base)
  await one('.main-nav').waitFor()
  await page.evaluate(() => document.fonts.ready)
  console.log(await page.title(), page.url(), browser.version())
  assert.match(await page.title(), /OVERLOAD/)
  await shot('menu')
  await page.setViewportSize({ width: 1280, height: 720 })
  await shot('minimum')
  assert.match(await one('.main-action small').innerText(), /Дуэль с ботом/)
  await click('Быстрый бой')
  await shot('count')
  await combat()
  await drive(1100)
  await shot('duel')
  await press('v')
  await shot('vision')
  await press('v')
  await press('x')
  await shot('xray')
  await press('x')
  await press('c')
  await shot('overhead')
  await press('Escape')
  await shot('paused')
  await click('Сдаться')
  await one('.results').waitFor()
  await shot('results')
  await click('Урон')
  await shot('damage')
  await one('button.inspect').last().click()
  await one('.insight').waitFor()
  await shot('module-after')
  await click('До удара')
  await shot('module-before')
  await click('После удара')
  await click('Вся машина')
  await click('Повтор')
  await shot('replay')
  await one('.replay input').press('Home')
  await click('0.25×')
  await shot('seek')
  await one('.replay .btn').first().click()
  const repair = page.getByRole('button', { name: /Ремонт/ })
  if (await repair.count()) await repair.first().click()
  await click('Меню')
  await click('Настройки')
  await shot('settings')
  await click('Управление')
  await shot('keys')
  await back()
  await go('Каждый за себя')
  await shot('arena')
  for (let i = 0; i < 5; i++) {
    await one('.locations button').nth(i).click()
    await click('Старт')
    await combat()
    await shot('arena-' + (i + 1))
    if (i === 0) {
      await drive(1350)
      await shot('ffa')
      await press('v')
      await shot('ffaVision')
    }
    await press('Escape')
    await click('Выйти')
    await go('Каждый за себя')
  }
  await back()
  await shot('modes')
  await click('Полигон')
  await one('section select').first().selectOption({ label: 'KITE' })
  await click('Старт')
  await combat()
  await page.keyboard.down('r')
  await page.waitForTimeout(990)
  await page.keyboard.up('r')
  await shot('flight')
  await press('Escape')
  await click('Один шаг')
  await click('Продолжить')
  await click('Завершить')
  await one('.results').waitFor()
  await click('Меню')
  await go('Турнир')
  await click('Новый турнир')
  await shot('cup')
  await page.reload()
  await one('.main-nav').waitFor()
  await go('Турнир')
  await click('Следующий раунд')
  await combat()
  await drive(1000)
  await press('Escape')
  await click('Сдаться')
  await one('.results .btn').first().waitFor()
  await click('Сетка')
  await shot('cup-result')
  await back()
  await click('Испытания')
  await shot('missions')
  await back()
  await back()
  await click('RU')
  await shot('english')
  await click('EN')
  await page.setViewportSize({ width: 390, height: 844 })
  await shot('phone')
  console.log('errors', errors)
  assert.deepEqual(errors, [])
} catch (e) {
  console.log((await page.locator('body').innerText()).slice(0, 1100))
  await shot('failure')
  throw e
} finally {
  await browser.close()
}
