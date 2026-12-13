// Production preview at 4173. Each test uses a fresh incognito context. No profile imports.
import { chromium } from 'playwright'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const phase = process.argv[2] || 'A1'
const dir = 'release/polish/' + phase + '/'
await mkdir(dir, { recursive: true })
const headless = process.env.HEADED !== '1'
const browser = await chromium.launch({ channel: 'chrome', headless })
const errors = [],
  observations = []
const log = (k, v) => {
  observations.push({ k, v })
  console.log(k, JSON.stringify(v))
}
const fresh = async (width = 1280) => {
  const p = await browser.newPage({
    viewport: { width, height: (width * 9) / 16 },
    serviceWorkers: 'block',
    locale: 'ru-RU',
  })
  p.setDefaultTimeout(14000)
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  p.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url())
  })
  await p.goto('http://127.0.0.1:4173/?metrics')
  await p.locator('.main-nav').waitFor()
  await p.evaluate(() => document.fonts.ready)
  return p
}
const click = (p, name) => p.getByRole('button', { name, exact: true }).first().click()
const shot = async (p, name, delay = 165) => {
  if (delay) await p.waitForTimeout(delay)
  await p.screenshot({ path: dir + name + '.jpg', quality: 92 })
}
const stats = (p) => p.evaluate(() => window.overloadStats)
const until = (p, n) =>
  p.waitForFunction((t) => window.overloadStats.tick >= t || window.overloadStats.mode === 'finish', n)
const hold = async (p, keys, t) => {
  for (const k of keys) await p.keyboard.down(k)
  await until(p, t)
  for (const k of keys) await p.keyboard.up(k)
}
const duel = async (p) => {
  await click(p, 'Быстрый бой')
  await p.locator('.vitals').waitFor()
}
const leave = async (p) => {
  if ((await stats(p)).mode === 'play') {
    await p.keyboard.press('Escape')
    await click(p, 'Сдаться')
  }
  await p.locator('.results').waitFor()
}
const speed = async (p) => parseInt(await p.locator('.speed').innerText())
async function A1() {
  for (const maneuver of [false, true]) {
    const p = await fresh()
    await duel(p)
    if (!maneuver) {
      await hold(p, ['w', 'Space'], 74)
      await shot(p, 'strike', 0)
      await until(p, 98)
      const first = await stats(p)
      assert.ok(first.impulse > 0 && first.mode === 'play')
      log('first', first)
      await hold(p, ['s', 'a'], 142)
      await hold(p, ['d', 'w', 'Space'], 216)
      await shot(p, 'continued')
    } else {
      await hold(p, ['w', 'd'], 32)
      const before = await speed(p)
      await hold(p, ['b'], 54)
      const after = await speed(p)
      log('braking-kmh', { before, after })
      assert.ok(before > after)
      await p.keyboard.press('c')
      await hold(p, ['w'], 83)
      await shot(p, 'evade')
      log('evade', await stats(p))
      await p.keyboard.press('c')
      await p.keyboard.press('c')
    }
    await leave(p)
    await p.close()
  }
}
const mode = async (p, name) => {
  await p.locator('.pv-tabs button').filter({ hasText: name }).click()
  await p.waitForTimeout(80)
}
const details = async (p) => p.locator('.pv button').filter({ hasText: 'Подробнее' }).click()
async function A2() {
  for (const width of [1280, 960]) {
    const p = await fresh(width)
    await duel(p)
    await hold(p, ['w', 'Space'], 74)
    await p.keyboard.press('v')
    const panel = p.locator('.pv')
    await panel.waitFor()
    assert.equal(await panel.getAttribute('data-mode'), 'balance')
    await shot(p, 'balance' + width)
    await mode(p, 'Силы')
    await shot(p, 'forces' + width)
    await details(p)
    const toggle = panel.locator('button.layer').first()
    await toggle.click()
    assert.equal(await toggle.getAttribute('aria-pressed'), 'false')
    await toggle.click()
    await shot(p, 'details' + width)
    await mode(p, 'Повреждения')
    await p.keyboard.press('x')
    if (!(await panel.locator('select').isVisible())) await details(p)
    await panel.locator('select').first().selectOption('P15')
    await shot(p, 'damage' + width)
    log('damage' + width, (await panel.innerText()).slice(-310))
    assert.ok(await panel.evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight))
    await p.keyboard.press('x')
    await p.keyboard.press('v')
    await leave(p)
    await click(p, 'Повтор')
    await p.locator('.replay input').press('Home')
    await p.keyboard.press('v')
    await panel.waitFor()
    assert.equal(await panel.getAttribute('data-mode'), 'damage')
    await shot(p, 'rewind' + width)
    await p.close()
  }
  const p = await fresh()
  await click(p, 'Режимы игры')
  await click(p, 'Полигон')
  await p.locator('section select').first().selectOption({ label: 'KITE' })
  await click(p, 'Старт')
  await p.locator('.vitals').waitFor()
  await hold(p, ['r'], 56)
  await p.keyboard.press('v')
  await shot(p, 'flight')
  log('flight', await p.locator('.pv').innerText())
  await p.close()
  const ice = await fresh(960)
  await click(ice, 'Режимы игры')
  await click(ice, 'Дуэль')
  await ice.locator('.locations button').nth(1).click()
  await click(ice, 'Старт')
  await ice.locator('.vitals').waitFor()
  await hold(ice, ['w', 'd'], 42)
  await ice.keyboard.press('v')
  await shot(ice, 'ice')
  log('ice', await ice.locator('.minilogo').innerText())
  await ice.close()
}
async function profile() {
  const p = await fresh()
  await click(p, 'Режимы игры')
  await click(p, 'Полигон')
  await click(p, 'Старт')
  await p.locator('.vitals').waitFor()
  await until(p, 65)
  for (const active of [false, true, false]) {
    if (active !== !!(await p.locator('.pv').count())) await p.keyboard.press('v')
    await p.waitForTimeout(300)
    const a = await stats(p)
    await p.waitForTimeout(2300)
    const b = await stats(p)
    const mean = ({ n, mean }, end) => (end.n * end.mean - n * mean) / (end.n - n)
    const frameMs = mean(a.frame, b.frame)
    assert.ok(b.tick > a.tick && frameMs > 0)
    log('profile', {
      active,
      fps: 1000 / frameMs,
      frameMs,
      stepMs: mean(a.step, b.step),
      frames: b.frame.n - a.frame.n,
      renderer: b.renderer,
    })
  }
  await p.close()
}
async function A3() {
  for (const quality of [0, 1]) {
    const p = await fresh(quality ? 1280 : 960)
    await click(p, 'Настройки')
    await p.locator('.row select').last().selectOption(String(quality))
    if (!quality) {
      await p.locator('.row input[type=range]').first().press('Home')
      for (const box of await p.locator('.row input[type=checkbox]').all()) await box.uncheck()
    }
    await click(p, 'Назад')
    await duel(p)
    await shot(p, 'count' + quality, 420)
    await hold(p, ['w', 'Space'], 72)
    await shot(p, 'hit' + quality, 0)
    await until(p, 94)
    await shot(p, 'notice' + quality, 0)
    log('duel' + quality, await stats(p))
    await leave(p)
    await click(p, 'Повтор')
    await p.locator('.replay input').press('End')
    await p.locator('.replay input').press('Home')
    await p.waitForTimeout(200)
    assert.equal((await stats(p)).tick, 0)
    assert.equal(await p.locator('.combat-hit').count(), 0)
    await p.locator('[aria-label="Play / pause"]').click()
    await until(p, 72)
    await click(p, 'Назад')
    await click(p, 'Меню')
    for (let i = 0; i < 3; i++) {
      await click(p, 'Режимы игры')
      await click(p, 'Каждый за себя')
      await click(p, 'Старт')
      await p.locator('.vitals').waitFor()
      await hold(p, ['w', 'Space'], 102)
      assert.equal(await p.locator('.roster button').count(), 4)
      if (i === 1) await shot(p, 'ffa' + quality)
      log('round' + quality + '-' + i, await stats(p))
      await p.keyboard.press('Escape')
      await click(p, 'Гараж')
      await p.locator('.ovw-garage').waitFor()
      await p.waitForTimeout(200)
      const snapshot = await stats(p)
      log('garage' + quality + '-' + i, snapshot.renderer)
      assert.equal(await p.locator('#scene').count(), 1)
      await p.keyboard.press('Escape')
    }
    await p.close()
  }
}
async function A4() {
  for (const width of [960, 1280]) {
    const p = await fresh(width)
    await duel(p)
    await hold(p, ['w', 'Space'], 143)
    await leave(p)
    await p.locator('#root > .pause').waitFor({ state: 'hidden' })
    await shot(p, 'result' + width, 380)
    const summary = await p.locator('.results .stack').innerText()
    const persisted = async () =>
      JSON.stringify((await p.context().storageState({ indexedDB: true })).origins.map((o) => o.indexedDB))
    const state = await persisted()
    await click(p, 'Урон')
    await p.locator('button.inspect').first().click()
    await shot(p, 'after' + width, 330)
    await click(p, 'До удара')
    await shot(p, 'before' + width)
    await click(p, 'После удара')
    await click(p, 'Вся машина')
    await click(p, 'Kill Cam')
    await p.locator('.strike-focus').waitFor()
    assert.equal(await p.locator('.replay .lit').innerText(), '0.25×')
    await p.locator('.strike-focus footer button').nth(1).click()
    await shot(p, 'kill' + width, 340)
    log('kill' + width, await p.locator('.strike-focus').innerText())
    await p.locator('.strike-focus footer button').first().click()
    await p.locator('.strike-focus footer button').last().click()
    await p.locator('.replay input').press('End')
    await p.locator('.replay input').press('Home')
    await click(p, 'Назад')
    assert.equal(await p.locator('.results .stack').innerText(), summary)
    assert.equal(await persisted(), state)
    if (width === 1280) {
      await click(p, 'Гараж')
      await p.locator('.ovw').waitFor()
      await shot(p, 'garage', 500)
    } else {
      await click(p, 'Реванш')
      const repair = p.locator('#root>.pause .hot').first()
      if (await repair.count()) await repair.click()
      await p.locator('.vitals').waitFor()
      await until(p, 5)
    }
    await p.close()
  }
}
async function A5() {
  const p = await fresh(1280)
  await duel(p)
  await hold(p, ['w', 'Space'], 116)
  await leave(p)
  await click(p, 'Урон')
  await p.locator('button.inspect').first().click()
  await click(p, 'Гараж')
  const text = await p.locator('.ovw-review').innerText()
  assert.match(text, /P15/)
  await shot(p, 'handoff', 500)
  const money = async () => Number((await p.locator('.ovw-credit').innerText()).replace(/\D/g, ''))
  const before = await money()
  const repair = p.locator('.ovw-right .ovw-action').first()
  const price = Number((await repair.innerText()).replace(/\D/g, ''))
  await repair.click()
  await p.locator('.ovw-ready').waitFor()
  assert.equal(await money(), before - price)
  await p.locator('.ovw-head nav button').filter({ hasText: 'Конструктор' }).click()
  await p.getByPlaceholder('Поиск детали').fill('Лёгкий блок')
  await p.locator('.ovw-list button').first().click()
  await click(p, 'Добавить')
  await p.locator('.ovw[aria-busy="false"]').waitFor()
  await click(p, 'Испытать')
  await p.locator('.lab').waitFor()
  await until(p, 20)
  await p.keyboard.press('Escape')
  await click(p, 'Гараж')
  await p.locator('.ovw-right .ovw-action').first().click()
  await p.locator('.ovw-ready').waitFor()
  assert.equal(await money(), before - price - 60)
  log('service', { before, price, parts: 16, after: await money() })
  await click(p, 'В бой')
  await click(p, 'Дуэль')
  await click(p, 'Старт')
  await p.locator('.vitals').waitFor()
  await shot(p, 'return', 600)
  await until(p, 8)
  await p.close()
}
async function A6() {
  const measurements = JSON.parse(await readFile('docs/polish/lab/measurements.json', 'utf8'))
  for (const pair of [
    ['mass-center', 'mass-offset'],
    ['shield-panel', 'shield-armor'],
  ]) {
    const p = await fresh()
    await click(p, 'Гараж')
    for (const id of pair) {
      const file = 'docs/polish/lab/' + id + '.json'
      const { name } = JSON.parse(await readFile(file, 'utf8'))
      const expected = measurements.find((m) => m.name === name)
      await p.locator('.ovw-head nav button').filter({ hasText: 'Чертежи' }).click()
      await p.locator('input[type=file]').first().setInputFiles(file)
      await p.waitForFunction((n) => document.querySelector('#ovw-name')?.value === n, name)
      await p.locator('.ovw-right .ovw-action').first().click()
      await p.locator('.ovw[aria-busy="false"]').waitFor()
      await click(p, 'Испытать')
      await p.locator('.lab').waitFor()
      await p.keyboard.press('v')
      await p.keyboard.press('Escape')
      await p.locator('.pause.partial').waitFor()
      const step = async (to) => {
        const start = (await stats(p)).tick
        assert.ok(start < to)
        for (let n = start; n < to; n++) await p.keyboard.press('Period')
        assert.equal((await stats(p)).tick, to)
      }
      await step(120)
      await p.keyboard.down('w')
      await step(180)
      await shot(p, id + '-180')
      await step(192)
      await p.keyboard.up('w')
      await shot(p, id + '-192')
      await p.keyboard.press('Escape')
      await shot(p, id, 40)
      if (id === pair[1]) assert.ok((await p.locator('.lab-runs').innerText()).includes('Δ'))
      const saved = p.waitForEvent('download')
      await click(p, 'CSV')
      const output = dir + id + '.csv'
      await (await saved).saveAs(output)
      const csv = (await readFile(output, 'utf8')).trim().split('\n')
      for (const tick of [180, 192]) {
        const row = csv.find((v) => v.startsWith((tick / 60).toFixed(3) + ','))
        log(id + '-' + tick, row)
        assert.equal(row, expected['csvAt' + tick].map((x) => x.toFixed(3)).join(','))
      }
      await p.keyboard.press('Escape')
      await click(p, 'Гараж')
    }
    await p.close()
  }
}
async function outcomes() {
  await Promise.all(
    ['ROLLBACK', 'KITE'].map(async (opponent, index) => {
      const p = await fresh(index ? 1280 : 960)
      await click(p, 'Режимы игры')
      await click(p, 'Дуэль')
      await p.getByLabel('Раунд').selectOption('30')
      await p.getByLabel('Боты').selectOption(index ? '0' : '2')
      await p.getByLabel('Соперник').selectOption({ label: opponent })
      await click(p, 'Старт')
      await p.locator('.vitals').waitFor()
      if (index) {
        await p.keyboard.down('Space')
        await p.keyboard.down('w')
        for (let i = 0; i < 12; i++) {
          await p.waitForTimeout(1480)
          if ((await stats(p)).mode === 'finish') break
          const [a, b] = i % 2 === 0 ? ['w', 's'] : ['s', 'w']
          await p.keyboard.up(a)
          await p.keyboard.down(b)
        }
      }
      await p.locator('.results').waitFor({ timeout: 47000 })
      await p.locator('#root>.pause').waitFor({ state: 'hidden' })
      await shot(p, opponent, 450)
      const result = await p.locator('.results .stack').innerText()
      log(opponent, { result, stats: await stats(p) })
      assert.doesNotMatch(result, /Сдача/i)
      await click(p, 'Kill Cam')
      await p.locator('.replay').waitFor()
      await shot(p, 'replay-' + opponent, 1870)
      await click(p, 'Назад')
      assert.equal(await p.locator('.results .stack').innerText(), result)
      await p.close()
    }),
  )
}
async function jury() {
  const p = await fresh(),
    select = async (page) => {
      await click(page, 'Гараж')
      await page.locator('.ovw-head nav button').filter({ hasText: 'Чертежи' }).click()
    }
  await select(p)
  const names = []
  for (const id of ['shield-armor', 'shield-panel', 'mass-offset', 'mass-center']) {
    const file = 'docs/polish/lab/' + id + '.json'
    const { name } = JSON.parse(await readFile(file, 'utf8'))
    names.push(name)
    await p.locator('input[type=file]').first().setInputFiles(file)
    await p.waitForFunction((n) => document.querySelector('#ovw-name')?.value === n, name)
    await click(p, 'Сохранить')
    await p.locator('.ovw-list button').filter({ hasText: name }).first().waitFor()
  }
  const download = p.waitForEvent('download')
  await p.locator('.ovw-right button').filter({ hasText: 'Экспорт' }).click()
  const file = dir + 'fresh-demo.json'
  await (await download).saveAs(file)
  const data = JSON.parse(await readFile(file, 'utf8'))
  assert.equal(data.transactions.length, 0)
  assert.equal(data.matches, 0)
  await p.close()
  const q = await fresh()
  await select(q)
  q.once('dialog', (dialog) => dialog.accept())
  await q.locator('input[type=file]').last().setInputFiles(file)
  for (const name of names) await q.locator('.ovw-list button').filter({ hasText: name }).first().waitFor()
  await shot(q, 'jury')
  await q.locator('.ovw-list button').filter({ hasText: names[3] }).first().click()
  await click(q, 'Выбрать')
  await q.locator('.ovw[aria-busy="false"]').waitFor()
  await click(q, 'Испытать')
  await q.locator('.lab').waitFor()
  await until(q, 60)
  assert.equal((await stats(q)).roster[0], names[3])
  log('jury', { names, credits: data.credits, matches: data.matches })
  await q.close()
}
try {
  const run = { A1, A2, profile, A3, A4, A5, A6, outcomes, jury }[phase]
  assert.ok(run)
  await run()
  assert.deepEqual(errors, [])
} catch (e) {
  for (const context of browser.contexts())
    for (const p of context.pages()) {
      await shot(p, 'failure', 0).catch(() => {})
      console.error((await p.locator('body').innerText()).slice(-750))
    }
  throw e
} finally {
  await writeFile(
    dir + 'metrics.json',
    JSON.stringify({ browser: browser.version(), headless, observations, errors }, null, 2) + '\n',
  )
  await browser.close()
}
