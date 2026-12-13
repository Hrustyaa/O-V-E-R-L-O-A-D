import { chromium } from 'playwright'

import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
const dir = 'release/polish/A5/'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const errors = []
try {
  for (const width of [1280, 960]) {
    const height = (width * 9) / 16
    await mkdir(dir, { recursive: true })
    const p = await browser.newPage({ viewport: { width, height }, serviceWorkers: 'block', locale: 'ru-RU' })
    p.setDefaultTimeout(8000)
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    const c = (name) => p.getByRole('button', { name, exact: true }).first().click()
    const tab = (t) => p.locator('.ovw-head nav button').filter({ hasText: t }).first().click()
    const num = async () => parseInt(await p.locator('.ovw-tools small').innerText())
    const shot = async (name) => {
      await p.waitForTimeout(310)
      const bad = await p.evaluate(() =>
        Array.from(
          document.querySelectorAll(
            '.ovw-left,.ovw-right,.ovw-head,.ovw-foot,.ovw-tools,.ovw-changes,.ovw-spec-scroll,.ovw-list,.ovw-quantity,.ovw-checkout',
          ),
        )
          .filter((e) => e.scrollWidth > e.clientWidth + 1)
          .map((e) => e.className + ': ' + e.scrollWidth + '/' + e.clientWidth),
      )
      console.log(width, name, bad)
      assert.deepEqual(bad, [])
      await p.screenshot({ path: dir + width + '-' + name + '.jpg', quality: 92 })
    }
    await p.goto('http://127.0.0.1:4173/')
    await c('Гараж')
    await p.locator('.ovw-ready').waitFor()
    await shot('garage')
    await tab('Конструктор')
    const find = async (name) => {
      await p.getByPlaceholder('Поиск детали').fill(name)
      await p.locator('.ovw-list button').first().click()
    }
    await find('Лёгкий блок')
    await shot('preview')
    const profile = async () =>
      JSON.stringify((await p.context().storageState({ indexedDB: true })).origins.map((x) => x.indexedDB))
    const before = await profile()
    await c('Испытать')
    await p.locator('.ovw-toast').filter({ hasText: 'Подтвердите' }).waitFor()
    assert.equal(await num(), 16)
    await c('−Y')
    await shot('invalid')
    assert.ok(await p.getByRole('button', { name: 'Добавить' }).isDisabled())
    await c('+Y')
    await tab('Конструктор')
    await c('Другое')
    await p.keyboard.press('r')
    await shot('alternate')
    assert.equal(await profile(), before)
    await c('Добавить')
    assert.equal(await num(), 16)
    await p.keyboard.press('Control+z')
    assert.equal(await num(), 15)
    await p.keyboard.press('Control+y')
    assert.equal(await num(), 16)
    await shot('installed')
    await tab('Гараж')
    await shot('after')
    await tab('Магазин')
    await find('Лёгкий блок')
    await shot('shop')
    await p.getByLabel('Сравнить').selectOption('beam')
    await shot('compare')
    for (const [name, id] of [
      ['Тяжёлая гусеница', 'long'],
      ['Тяжёлое колесо', 'big'],
      ['Распорка', 'brace'],
    ]) {
      await find(name)
      await shot(id)
    }
    await find('Лёгкий блок')
    await c('Примерить')
    await shot('try')
    await p.keyboard.press('Escape')
    assert.equal(await num(), 16)
    await tab('Склад')
    await shot('inventory')
    await find('Поперечная балка')
    await shot('beam')
    await tab('Чертежи')
    await shot('library')
    await tab('Гараж')
    await p.locator('.ovw-right .ovw-action').first().click()
    await p.locator('.ovw-ready').waitFor()
    await shot('stocked')
    await tab('Конструктор')
    await p.getByLabel('Детали', { exact: true }).selectOption({ index: 16 })
    await p.getByTitle('Удалить', { exact: true }).click()
    assert.equal(await num(), 15)
    await p.keyboard.press('Control+z')
    assert.equal(await num(), 16)
    await p.locator('.ovw[aria-busy="false"]').waitFor()
    await p.reload()
    await c('Гараж')
    await p.locator('.ovw-ready').waitFor()
    assert.match(await p.locator('.ovw-summary').innerText(), /16/)
    await p.keyboard.press('Escape')
    await c('RU')
    await c('Garage')
    await shot('en-garage')
    await tab('Shop')
    await p.getByPlaceholder('Search parts').fill('motor')
    await p.locator('.ovw-list button').first().click()
    await shot('en-shop')
    await c('Preview fit')
    await shot('en-ghost')
    await p.close()
  }
  assert.deepEqual(errors, [])
} finally {
  console.log(errors)
  await browser.close()
}
