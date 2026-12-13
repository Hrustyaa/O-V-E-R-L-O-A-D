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

Файлы в [public/audio](public/audio) распространяются на условиях [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Треки и оригинальные синтезированные слои созданы для OVERLOAD. Записи обрезаны, нормализованы, сведены с синтезированными резонансами металла и преобразованы в моно WAV 24 кГц.

| Файл | Источник | Автор | Лицензия |
|---|---|---|---|
| `light1.wav`, `light2.wav`, `light3.wav` | [Metal Impact Sounds][metal] — clink1_0.wav, clink2.wav, clink3.wav соответственно | Brian MacIntosh (BMacZero), OVERLOAD | CC0 |
| `medium1.wav`, `medium2.wav`, `medium3.wav` | [Metal Impact Sounds][metal] — bing1.wav, thud2.wav, thud3.wav соответственно | Brian MacIntosh (BMacZero), OVERLOAD | CC0 |
| `heavy1.wav`, `heavy3.wav` | [Impact Sounds][kenney] — impactMetal_heavy_001.ogg, разные скорости и резонансы | Kenney, OVERLOAD | CC0 |
| `heavy2.wav` | [Metal Impact Sounds][metal] — bong1.wav | Brian MacIntosh (BMacZero), OVERLOAD | CC0 |
| `debris.wav` | [Metal Impact Sounds][metal] — clink2.wav и синтез серии отскоков | Brian MacIntosh (BMacZero), OVERLOAD | CC0 |
| `motorLow.wav`, `motorHigh.wav`, `rotorLow.wav`, `rotorHigh.wav` | [Офлайн-синтез][foley] | OVERLOAD | CC0 |
| `steam.wav`, `alarm.wav`, `scrape.wav` | [Офлайн-синтез][foley] | OVERLOAD | CC0 |
| `click.wav`, `count.wav`, `start.wav`, `open.wav`, `reward.wav`, `buy.wav` | [Офлайн-синтез][foley] | OVERLOAD | CC0 |
| `win.wav`, `loss.wav` | [Офлайн-синтез][foley] | OVERLOAD | CC0 |
| `ambient.mp3`, `combat.mp3` | [Оригинальные композиции и офлайн-синтез](scripts/score.mjs) | OVERLOAD | CC0 |

[metal]: https://opengameart.org/content/metal-impact-sounds
[kenney]: https://kenney.nl/assets/impact-sounds
[foley]: scripts/foley.mjs

Для повторной генерации нужны Node.js и FFmpeg с libmp3lame. Поместите семь WAV с OpenGameArt и один OGG Kenney из таблицы в один каталог. Для OGG использована [копия](https://github.com/euuuuuuan/moonshard-warden-public/blob/main/src/assets/kenney-impact/impactMetal_heavy_001.ogg) с SHA-256 `83554049f81f4db9209379e103c30bfa63f65c42189a03f300b045c2c82e23ae`. Из корня проекта выполните `node scripts/foley.mjs <каталог>` и `node scripts/score.mjs`. В игре исходники и FFmpeg не требуются.
