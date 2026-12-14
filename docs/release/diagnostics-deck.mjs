// Bake actual lab measurements and in-game captures into a single offline presentation.
import { readFileSync, writeFileSync } from 'node:fs'
const dir = 'release/diagnostics/'
const files = JSON.parse(readFileSync(dir + 'measurements.json', 'utf8'))
const get = (name) => files.find((f) => f.name === name)
const photo = (name) => 'data:image/jpeg;base64,' + readFileSync(dir + name + '.jpg').toString('base64')
const f = (n, d = 1) => n.toFixed(d).replace('.', ',')
const pct = (n) => f(n * 100) + '%'
const kg = (r) => r.mass.join(' → ') + ' кг'
const sections = []
function slide(tag, title, note, columns) {
  sections.push(`<section hidden><div class="eyebrow">${tag}</div><h1>${title}</h1>
 <div class="compare">${columns
   .map(
     ([image, label, metrics]) => `<figure>
 <figcaption>${label}</figcaption>
 <button class="zoom" title="Нажмите, чтобы увеличить"><img src="${photo(image)}" alt="${label}"></button>
 <p>${metrics}</p></figure>`,
   )
   .join('')}</div><aside>${note}</aside></section>`)
}
const turn = ['mass-center-turn', 'mass-offset-turn'].map(get)
const shield = ['shield-panel', 'shield-armor'].map(get)
const load = (l, ids) =>
  l.wheelLoads.filter(([id]) => ids.includes(id)).reduce((v, [, force]) => v + force, 0)
const name = (i) => (i ? 'Груз P16 сдвинут вправо на 0,50 м' : 'Груз P16 по центру')
const armor = (i) => (i ? 'Броня P15 · 17 кг' : 'Панель P15 · 4 кг')
const sample = (r, t) => r.loads.find((l) => l.tick === t)
slide(
  '01  /  Распределение массы     ·     Тик 120',
  'Одинаковая масса, разная нагрузка на колёса',
  'Обе машины весят 134 кг. Жёлтая линия соединяет центр масс с его проекцией на опорную плоскость. Зелёный контур соединяет нагруженные опоры. Изменилось положение груза массой 21 кг.',
  turn.map((r, i) => {
    const a = sample(r, 120)
    return [
      r.name + '-support',
      name(i),
      `ЦМ по X ${f(a.comProjection[0], 3)} м · Запас ${f(a.margin, 3)} м<br>Слева ${f(load(a, ['P06', 'P07']), 0)} Н · Справа ${f(load(a, ['P10', 'P11']), 0)} Н`,
    ]
  }),
)
slide(
  '01  /  Распределение массы     ·     Тик 180',
  'Как изменился поворот при одинаковом управлении?',
  'После двух секунд покоя обе машины разгонялись секунду. Последние 25 тиков удерживали поворот вправо. У обеих разгрузилось колесо P10. Статический запас в движении не вычисляется.',
  turn.map((r, i) => {
    const a = sample(r, 180)
    return [
      r.name + '-vision',
      name(i),
      `Смещение по X ${f(a.p[0] - sample(r, 120).p[0], 3)} м · ${f(Math.hypot(...a.v), 2)} м/с<br>Скорость поворота ${f(Math.abs(a.w[1]), 2)} рад/с · Опор ${a.wheelLoads.length}/4`,
    ]
  }),
)
slide(
  '01  /  Распределение массы     ·     Тик 336',
  'Устойчивость после столкновения',
  'Отдельный заезд против ROLLBACK. Обеим сторонам задан одинаковый разгон с ускорителем. Показан угол между вертикалью корпуса и мировой вертикалью. Результат зависит и от последующих контактов, статический запас не гарантирует устойчивости.',
  ['mass-center-tilt', 'mass-offset-tilt']
    .map(get)
    .map((r, i) => [
      r.name + '-vision',
      name(i),
      `Максимальный наклон ${f(r.tilt)}° · Тик ${r.tiltTick}<br>${r.tilt > 90 ? 'Переворот зафиксирован' : 'Переворота не было'}`,
    ]),
)
slide(
  '02  /  Защита и крепления     ·     Тик 198',
  'Как броня пережила первый удар?',
  'Одинаковые команды против RIPTIDE 07. На кадрах виден результат после повторного контакта. Ниже показан первый удар на тике 166. Замена панели изменила массу и центр масс. Импульсы измерены отдельно на P15 каждой машины.',
  shield.map((r, i) => {
    const a = sample(r, 166)
    const impact = a.hits.find(([, k]) => k === 'impact')[2]
    return [
      r.name + '-vision',
      armor(i),
      `Первый удар ${f(impact)} Н·с · Оболочка ${pct(a.hp)}<br>Крепления ${a.links.map(([, n]) => pct(n)).join(' и ')}`,
    ]
  }),
)
slide(
  '02  /  Защита и крепления     ·     Тик 360',
  'После серии контактов',
  'Лёгкая панель отделилась на тике 197. Событие отрыва повторяет импульс контакта, повторно его не складываем. «Функция» показывает сохранённый коэффициент работоспособности детали. Цвет показывает состояние, глубина вмятины взята из записи.',
  shield.map((r, i) => [
    r.name,
    armor(i),
    `Масса ${kg(r)} · Функция ${pct(r.part.function)}<br>Крепления ${r.part.links.map(([, n]) => pct(n)).join(' и ')}`,
  ]),
)
const cases = {
  light: 'Небольшое повреждение колеса',
  severe: 'Сильное смятие переднего клина',
  link: 'Повреждение связи при целой оболочке',
  weapon: 'Отказ и отделение выдвижного тарана',
  wheel: 'Отрыв колеса',
  multiple: 'Потеря нескольких деталей',
  critical: 'Разрушение ядра',
}
for (const [key, title] of Object.entries(cases)) {
  const r = get(key)
  slide(
    '03  /  Диагностика     ·     ' + r.robots[r.player] + '     ·     Тик ' + r.end,
    title,
    'Слева показана вся сборка. Справа — отдельная деталь на стенде. Обе пары сравнивают состояние в начале и в конце заезда. В сводке ключевого эпизода приведены ближайшие записанные состояния вокруг события.',
    [
      [key + '-assembly', 'Вся машина', `Масса ${kg(r)} · Отделилось деталей ${r.lost.length}`],
      [key, r.part.id, `Оболочка ${pct(r.part.hp)} · Макс. вмятина ${f(1000 * r.part.maxDent)} мм`],
    ],
  )
}
writeFileSync(
  dir + 'OVERLOAD-A6.html',
  `<!doctype html><html lang="ru"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>OVERLOAD • Инженерные испытания</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#0a1119;color:#f5f9ff;font:clamp(14px,1.25vw,32px)/1.35 Arial,sans-serif}main{max-width:180vh;margin:auto;padding:3vh 3vw}
header,nav,footer{display:flex;align-items:center;gap:1em}header,footer{justify-content:space-between;color:#a3bacf;font:600 .92em monospace}
header b{color:white;font:italic 900 1.5em Arial;letter-spacing:-.03em}
button{font:inherit;color:inherit;cursor:pointer;background:none;border:1px solid #3a4a5b;padding:.5em .9em}button:hover,button:focus-visible,button.on{border-color:#ff6c2c;color:white;background:#9b370e}
.eyebrow{margin:3vh 0 .3em;text-transform:uppercase;letter-spacing:.05em;color:#8ce8ff;font:600 .97em monospace;white-space:pre-wrap}
h1{margin:0 0 1.5vh;line-height:1.15;font-size:2em}figure{margin:0;background:#131e2a;border-top:2px solid #ff6c2c}figure:first-child{border-color:#8ce8ff}
figcaption{font-weight:700;padding:.52em .8em}p{margin:0;padding:.55em .8em;color:#eaf2fa;font:1em/1.35 monospace}.compare{display:grid;grid-template-columns:1fr 1fr;gap:1vw}.zoom{display:block;border:none;padding:0;cursor:zoom-in;width:100%}img{display:block;width:100%}
aside{color:#bed2e5;margin:1.8vh 0 2vh;max-width:95%}dialog{background:#0a1119;cursor:zoom-out;padding:0;border:0;width:95vw}dialog::backdrop{background:#000b}dialog img{height:92vh;object-fit:contain}
@media(max-width:740px){.compare{grid-template-columns:1fr}nav{gap:.3em}header,footer{flex-wrap:wrap}}
</style>
<main>
<header><b>OVERLOAD</b><nav><button data-to="0">01 · Баланс</button><button data-to="3">02 · Защита</button><button data-to="5">03 · Диагностика</button></nav></header>
${sections.join('')}
<footer><div>← → Листать · Нажмите на кадр для увеличения</div><nav><button id="prev">← Назад</button><span id="number"></span><button id="next">Далее →</button></nav></footer>
</main><dialog><img alt="Увеличенный кадр"></dialog>
<script>
const slides=[...document.querySelectorAll('section')],dialog=document.querySelector('dialog')
let i=0
function show(n){
 i=(n+slides.length)%slides.length
 slides.forEach((s,j)=>s.hidden=i!==j)
 document.querySelector('#number').textContent=(i+1)+' / '+slides.length
 document.querySelectorAll('[data-to]').forEach(b=>b.classList.toggle('on',Number(b.dataset.to)===(i<3?0:i<5?3:5)))
}
document.querySelectorAll('[data-to]').forEach(b=>b.onclick=()=>show(Number(b.dataset.to)))
document.querySelectorAll('.zoom').forEach(b=>b.onclick=()=>{dialog.querySelector('img').src=b.querySelector('img').src;dialog.showModal()})
dialog.onclick=()=>dialog.close()
document.querySelector('#next').onclick=()=>show(i+1)
document.querySelector('#prev').onclick=()=>show(i-1)
onkeydown=e=>{if(dialog.open)return;if(e.key==='ArrowRight')show(i+1);if(e.key==='ArrowLeft')show(i-1);if(e.key==='Home')show(0)}
show(0)
</script></html>`,
)
