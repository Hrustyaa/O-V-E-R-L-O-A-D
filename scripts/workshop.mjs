/** Play through a clean career, using visible controls only.
 * BASE_URL=http://127.0.0.1:5173 node scripts/workshop.mjs
 */
import { chromium } from 'playwright'
import { strict as assert } from 'node:assert'
import { join } from 'node:path'

const base = process.env.BASE_URL || 'http://127.0.0.1:4173/'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, locale: 'ru-RU' })
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
  })
  page.setDefaultTimeout(12000)
  const one = (selector) => page.locator(selector)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const shown = async (locator) => locator.waitFor({ state: 'visible' })
  const tab = (label) => one('.ovw-head nav button').filter({ hasText: label }).click()
  const money = async () => Number((await one('.ovw-credit').innerText()).replace(/\D/g, ''))
  const shot = async (name) => {
    await page.waitForTimeout(360)
    const limits = await one('.ovw-left, .ovw-right, .ovw-head, .ovw-foot, .ovw-tools').evaluateAll((els) =>
      els.map((el) => {
        const { x, y, right, bottom } = el.getBoundingClientRect()
        return {
          class: el.className,
          inside: x >= 0 && y >= 0 && right <= innerWidth + 0.1 && bottom <= innerHeight + 0.1,
          overflow: el.scrollWidth - el.clientWidth,
        }
      }),
    )
    const path = join(process.env.WORKSHOP_SHOTS || '/tmp', 'ovw-prod-' + name + '.jpg')
    await page.screenshot({ path, quality: 91, scale: 'css' })
    console.log('saved', path)
    for (const bound of limits) assert.ok(bound.inside && bound.overflow <= 1, JSON.stringify(bound))
    assert.equal(await one('vite-error-overlay').count(), 0)
  }
  const count = async () => parseInt(await one('.ovw-tools small').innerText())
  const enter = async () => {
    await one('.main-nav button').filter({ hasText: 'Гараж' }).click()
    await shown(one('.ovw-garage'))
  }
  await page.goto(base)
  await enter()
  assert.match(await page.title(), /overload/i)
  const credits = await money()
  assert.ok(credits > 0)
  await shot('garage')
  await tab('Конструктор')
  const original = await count()
  await page.getByPlaceholder('Поиск детали').fill('Лёгкий блок')
  await one('.ovw-list button').filter({ hasText: 'Лёгкий блок' }).click()
  await shown(button('Добавить'))
  await shot('editor')
  await button('−Y').click()
  await shown(one('.ovw-alert').filter({ hasText: 'Пересечение деталей' }).first())
  assert.ok(await button('Добавить').isDisabled())
  await button('+Y').click()
  await button('Добавить').click()
  await shown(page.getByTitle('Удалить'))
  assert.equal(await count(), original + 1)
  await page.keyboard.press('Control+z')
  assert.equal(await count(), original)
  await page.keyboard.press('Control+y')
  assert.equal(await count(), original + 1)
  await one('.ovw-inspector input[aria-label="Название"]').fill('CINDER')
  await page.getByTitle('Сохранить').click()
  await shown(one('.ovw-toast').filter({ hasText: 'Сохранено' }))
  await shot('assembly')
  await tab('Чертежи')
  await shown(one('.ovw-list button').filter({ hasText: 'CINDER' }))
  await shot('library')
  const chooser = page.waitForEvent('filechooser')
  await one('.ovw-blueprints button').filter({ hasText: 'Импорт' }).click()
  await (
    await chooser
  ).setFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{"version":99}') })
  await shown(one('.ovw-toast').filter({ hasText: 'Некорректный' }))
  await tab('Магазин')
  await page.getByPlaceholder('Поиск детали').fill('Лёгкий блок')
  await one('.ovw-list button').first().click()
  await page.getByPlaceholder('Поиск детали').clear()
  await shot('shop')
  const buy = one('.ovw-action').filter({ hasText: 'Купить' })
  const price = Number((await buy.innerText()).replace(/\D/g, ''))
  await buy.click()
  await shown(one('.ovw-toast').filter({ hasText: 'Покупка' }))
  assert.equal(await money(), credits - price)
  await tab('Контейнеры')
  await shot('crate')
  await one('.ovw-action').filter({ hasText: 'Открыть' }).click()
  await shown(one('.ovw-drop'))
  await shot('prize')
  assert.equal(await money(), credits - price)
  await button('Готово').click()
  await page.reload()
  await enter()
  await shown(one('.ovw-summary h1').filter({ hasText: 'CINDER' }))
  assert.equal(await money(), credits - price)
  await shot('reload')
  await tab('Контейнеры')
  assert.doesNotMatch(await one('.ovw-action').innerText(), /бесплатн/i)
  await tab('Конструктор')
  assert.equal(await count(), original + 1)
  await page.setViewportSize({ width: 1600, height: 900 })
  await shot('editor-wide')
  assert.deepEqual(errors, [])
  console.log('Workshop OK', { base, original, after: original + 1, credits, price })
} finally {
  await browser.close()
}
