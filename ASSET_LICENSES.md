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
| Звук и музыка | Собственный процедурный синтез [Web Audio](src/audio.ts). Сторонних аудиозаписей нет |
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
