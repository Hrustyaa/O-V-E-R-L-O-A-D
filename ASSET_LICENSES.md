# OVERLOAD · происхождение ресурсов

## Материалы проекта

| Ресурс | Происхождение и применение |
|---|---|
| [Фон меню](public/art/overload.webp) | Создан в этой сессии встроенным OpenAI ImageGen по оригинальному описанию. В игре служит иллюстрацией главного меню |
| [18 концептов](docs/concepts) | Отдельные изображения OpenAI ImageGen для художественного проектирования. [Тексты запросов](docs/concepts/prompts.json) содержат общий стиль и дополнения для экранов. Готовый UI отрисовывает React |
| Логотип, знак, значки PWA | Оригинальная векторная графика проекта в [public/art](public/art), растровые размеры 192 и 512 |
| Машины, детали, крепления, окружение, материалы | Оригинальные процедурные модели и текстуры в [src/render](src/render). Металл, маркировка и пол создаются кодом. Отражения используют RoomEnvironment из Three.js |
| Превью компонентов и арен | Рендеры собственных 3D-сцен. Атлас [modules.webp](src/workshop/modules.webp), вспомогательная [страница запекания](src/workshop/bake.html) и пять изображений arena1–arena5 в public/art |
| Эмблемы участников | Оригинальные SVG-фигуры компонента Emblem в [Common.tsx](src/ui/Common.tsx) |
| Звук и музыка | Локальные записи и оригинальный офлайн-синтез. См. раздел «Аудио» ниже |
| [Кадры](docs/shots) и [видео](docs/OVERLOAD.webm) | Захват игры из браузера. WebM не содержит звуковой дорожки |

Для материалов, созданных в проекте, отдельная публичная лицензия владельцем не выбрана. Происхождение изображений от генеративного инструмента указано отдельно. Заимствованных моделей, логотипов или звуков игр, перечисленных в качестве ориентиров, нет.

## Компоненты сторонних авторов

Полные тексты уведомлений об авторских правах и лицензий входят в [THIRD_PARTY_NOTICES.txt](public/THIRD_PARTY_NOTICES.txt) и копируются в веб-сборку. Обновление выполняется командой `node scripts/licenses.mjs` по установленным пакетам lock-файла.

| Ресурс | Авторы согласно пакетам | Условия |
|---|---|---|
| Three.js, примеры и постобработка | three.js authors | MIT |
| Rapier 3D Compat, WASM | Dimforge, участники Rapier | Apache-2.0 |
| React, React DOM, Scheduler | Meta Platforms, Inc. and affiliates | MIT |
| Lucide React | Lucide Icons and Contributors, для унаследованных иконок Feather — Cole Bemis | ISC и MIT согласно включённым уведомлениям |
| ws | Einar Otto Stangvik и участники проекта | MIT |
| Electron | OpenJS Foundation и участники Electron | MIT, дополнительные уведомления Chromium поставляются с дистрибутивом |
| Oswald | The Oswald Project Authors | SIL Open Font License 1.1 |
| Roboto Condensed | Google Inc. | SIL Open Font License 1.1 |
| IBM Plex Mono | IBM Corp. | SIL Open Font License 1.1 |
| Russo One | Jovanny Lemonad | SIL Open Font License 1.1 |

Шрифты поставляются локально через Fontsource. Зависимости инструментов сборки и тестирования перечислены в [package-lock.json](package-lock.json).

## Аудио

Файлы [public/audio](public/audio) поставляются локально на условиях [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Дата получения и сверки перечисленных исходных файлов — 13 декабря 2026 года. [Манифест, входящий в веб-сборку](public/audio-manifest.json) связывает каждую запись с автором, страницей лицензии, URL файла, SHA-256 и именами игровых сэмплов. Ссылки нужны только для проверки происхождения и повторного сведения.

| Назначение и файл игры | Источник и автор | Обработка | Лицензия |
|---|---|---|---|
| Лёгкие касания `light1.wav`, `light2.wav`, `light3.wav` | [Metal Impact Sounds][metal], Brian MacIntosh (BMacZero), clink1_0.wav, clink2.wav, clink3.wav | Укорочены хвосты, снижена высота, срез выше 2350 Гц | CC0 |
| Средние удары `medium1.wav`, `medium2.wav`, `medium3.wav` | [Mechanical Sounds][mechanical] lightclunk1.wav, [Metal Impact Sounds][metal] thud2.wav и thud3.wav, Brian MacIntosh. Низкий слой [Impact Sounds][kenney], Kenney, impactMetal_heavy_001.ogg | Три скорости, срез верхов, подмешан низ исходного удара | CC0 |
| Тяжёлые удары `heavy1.wav`, `heavy2.wav`, `heavy3.wav` | [Impact Sounds][kenney], Kenney, impactMetal_heavy_001.ogg. [Metal Impact Sounds][metal], Brian MacIntosh, thud2.wav, bong1.wav, thud3.wav | Замедление, удаление инфранизких частот, короткий корпусный резонанс из bong1.wav | CC0 |
| Обрыв крепления `debris.wav`, падение `landing.wav`, кнопка `click.wav` | [Mechanical Sounds][mechanical], Brian MacIntosh. Соответственно mechanical1.wav, clank1.wav с rattle1.wav, lightclunk1.wav | Выбор фрагментов, снижение высоты, эквализация, затухание. Падение воспроизводится только при событии landing | CC0 |
| Привод `motorLow.wav`, `motorHigh.wav`, вращение `rotorLow.wav`, `rotorHigh.wav` | [(defect) motor loop](https://opengameart.org/content/defect-motor-loop), qubodup, fan_interval.wav. Для привода добавлен [Generator (loop)](https://opengameart.org/content/generator-loop), YCbCr, loop_generator_1.mp3 | Перезапись на четырёх скоростях, обработка полосы частот, перекрёстное затухание 230 мс | CC0 |
| Трение `scrape.wav` и сброс давления `steam.wav` | [Scrapes](https://opengameart.org/content/scrapes), AntumDeluge, scrapes.zip, scrape-1.wav с scrape-4.wav и отдельно scrape-6.wav | Шум трения по бетонному блоку, изменены скорость и частотная полоса. Для пара взят высокочастотный фрагмент. Петли с перекрытием 100 и 120 мс | CC0 |
| Предупреждение `alarm.wav`, отсчёт `count.wav`, старт `start.wav`, гараж `open.wav`, `reward.wav`, `buy.wav`, итоги `win.wav`, `loss.wav` | OVERLOAD, [офлайн-синтез](scripts/foley.mjs) | Изменены атаки и гармоники, краткие импульсы предупреждений | CC0 |
| Меню `ambient.mp3` и бой `combat.mp3` | OVERLOAD, [оригинальные композиции](scripts/score.mjs) | Меню сохранено. В бою смягчены перкуссия и верхние частоты, добавлен запас по уровню | CC0 |

[metal]: https://opengameart.org/content/metal-impact-sounds
[mechanical]: https://opengameart.org/content/mechanical-sounds
[kenney]: https://kenney.nl/assets/impact-sounds

Для повторного сведения нужны Node.js и FFmpeg с libmp3lame. Соберите 16 указанных в манифесте исходников в одном каталоге, извлеките WAV из scrapes.zip. Для Kenney сохранена исходная [копия](https://github.com/euuuuuuan/moonshard-warden-public/blob/main/src/assets/kenney-impact/impactMetal_heavy_001.ogg) с SHA-256 `83554049f81f4db9209379e103c30bfa63f65c42189a03f300b045c2c82e23ae`. Выполните `node scripts/foley.mjs <каталог>` для проверки контрольных сумм и рендера WAV 24 кГц моно. Команда `node scripts/score.mjs` рендерит MP3 32 кГц стерео. Игра не требует FFmpeg или внешней сети. В предыдущей версии 78d16ea использовался также bing1.wav из [Metal Impact Sounds][metal], Brian MacIntosh, CC0.
