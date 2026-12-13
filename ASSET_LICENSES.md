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
| Звук и музыка | Записи механики под CC0 и музыка Scott Buckley под CC BY 4.0. См. раздел «Аудио» ниже |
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

В сборке 28 локальных файлов. В [манифесте](public/audio-manifest.json) для каждого исходника указаны автор, страница, прямая ссылка, лицензия, дата получения, SHA-256 и имена всех игровых файлов, где он использован. Для записей из архивов отдельно указаны хеши архива и извлечённого файла. Сетевые запросы к источникам во время игры не требуются.

### Музыка

- `ambient.mp3` — [Machina](https://www.scottbuckley.com.au/library/machina/) by Scott Buckley — released under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [www.scottbuckley.com.au](https://www.scottbuckley.com.au/). Меню и гараж используют монтаж с 52 с, длина петли 124 с, перекрытие 6 с.
- `combat.mp3` — [Resonance](https://www.scottbuckley.com.au/library/resonance/) (Alt Mix – No End Melody) by Scott Buckley — released under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [www.scottbuckley.com.au](https://www.scottbuckley.com.au/). Бой и повтор используют монтаж с 163,6 с, длина петли 76,8 с, перекрытие 1 с.

Изменения OVERLOAD включают выбор фрагментов, перекрёстное затухание, эквализацию, регулировку уровня и повторное кодирование MP3. У каждой петли по 0,5 с запаса с двух сторон. При декодировании сглаживаются 30 мс стыка. Атрибуция указана в справочнике игры, метаданных MP3 и [уведомлениях](public/THIRD_PARTY_NOTICES.txt). [Текст для itch.io](docs/release/ITCH_AUDIO_CREDITS.md) следует разместить в описании игры. Для роликов на YouTube автор [просит указать авторство в описании видео](https://www.scottbuckley.com.au/library/using-this-music/).

### Звуковые эффекты

Все перечисленные исходники эффектов получены на условиях [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Файлы извлечены, нарезаны, отфильтрованы и сведены в моно WAV 24 кГц. Изменены скорость воспроизведения и огибающие. Непрерывные записи сведены с перекрытием.

Столкновения собраны из 13 отдельных записей Freesound под CC0. Использованы локальные копии HQ MP3. Указанные в манифесте хеши относятся к скачанным MP3, а не к исходным WAV на сайте. В [сценарии монтажа](scripts/foley.mjs) отмечены скорость, начало и длина каждого фрагмента. Сэмплы сведены заранее, на одно столкновение воспроизводится один WAV. Синтезированные слои не добавлены.

| Файлы в игре | Источники |
|---|---|
| Касание `light1.wav` | [mandymatz №424031](https://freesound.org/people/mandymatz/sounds/424031/), [craigsmith №675466](https://freesound.org/people/craigsmith/sounds/675466/) |
| Касание `light2.wav` | [DDT197 №445775](https://freesound.org/people/DDT197/sounds/445775/), [craigsmith №675475](https://freesound.org/people/craigsmith/sounds/675475/) |
| Касание `light3.wav` | [DCPoke №387983](https://freesound.org/people/DCPoke/sounds/387983/), [craigsmith №675475](https://freesound.org/people/craigsmith/sounds/675475/) |
| Средний удар `medium1.wav` | [dbspin №396686](https://freesound.org/people/dbspin/sounds/396686/), [craigsmith №675466](https://freesound.org/people/craigsmith/sounds/675466/) |
| Средний удар `medium2.wav` | [craigsmith №675472](https://freesound.org/people/craigsmith/sounds/675472/), [craigsmith №675475](https://freesound.org/people/craigsmith/sounds/675475/), [harrisonlace №798843](https://freesound.org/people/harrisonlace/sounds/798843/) |
| Средний удар `medium3.wav` | [kmyers1316 №344592](https://freesound.org/people/kmyers1316/sounds/344592/), [DDT197 №445775](https://freesound.org/people/DDT197/sounds/445775/), [craigsmith №675475](https://freesound.org/people/craigsmith/sounds/675475/) |
| Сильный удар `heavy1.wav` | [craigsmith №675906](https://freesound.org/people/craigsmith/sounds/675906/), [harrisonlace №798843](https://freesound.org/people/harrisonlace/sounds/798843/) |
| Сильный удар `heavy2.wav` | [Sheyvan №475221](https://freesound.org/people/Sheyvan/sounds/475221/), [craigsmith №487143](https://freesound.org/people/craigsmith/sounds/487143/) |
| Сильный удар `heavy3.wav` | [craigsmith №675460](https://freesound.org/people/craigsmith/sounds/675460/), [harrisonlace №798843](https://freesound.org/people/harrisonlace/sounds/798843/) |
| Отрыв `debris.wav`, приземление `landing.wav`, кнопка `click.wav` | [Mechanical Sounds][mechanical] |
| Привод `motorLow.wav`, `motorHigh.wav` | [(defect) motor loop](https://opengameart.org/content/defect-motor-loop), qubodup. [Generator (loop)](https://opengameart.org/content/generator-loop), YCbCr. На высоких оборотах добавлена запись machine из [68 Workshop Sounds][workshop] |
| Вращение `rotorLow.wav`, `rotorHigh.wav` | [68 Workshop Sounds][workshop], на низких оборотах также fan_interval.wav от qubodup |
| Трение `scrape.wav`, перегрев `alarm.wav`, сброс давления `steam.wav` | [68 Workshop Sounds][workshop] и [Steam release sounds](https://opengameart.org/node/5243), bart |
| Отсчёт `count.wav`, старт `start.wav`, покупка и открытие `open.wav`, `buy.wav`, `reward.wav`, итоги `win.wav`, `loss.wav` | [68 Workshop Sounds][workshop], [Mechanical Sounds][mechanical], [Metal Impact Sounds][metal], [Impact Sounds][kenney] |

[metal]: https://opengameart.org/content/metal-impact-sounds
[mechanical]: https://opengameart.org/content/mechanical-sounds
[kenney]: https://kenney.nl/assets/impact-sounds
[workshop]: https://opengameart.org/content/68-workshop-sounds

Для записи Sheyvan указаны Joshua Rasch и Dominik Reinicke (запись) и Philipp Grzemba (монтаж). Материалы craigsmith — оцифрованные архивные шумы и фоли. Записи harrisonlace сделаны на пустом автомобильном кузове.

Metal Impact Sounds и Mechanical Sounds записал Brian MacIntosh (BMacZero). Автор Impact Sounds — Kenney, 68 Workshop Sounds и Steam release sounds — bart. Для impactMetal_heavy_001.ogg в манифесте указан адрес полученной копии и страница автора. В архивных сравнительных материалах прежних версий встречаются также записи [Scrapes](https://opengameart.org/content/scrapes) от AntumDeluge и bing1.wav из Metal Impact Sounds под CC0, а также собственные синтетические фрагменты прежней версии.

### Воспроизведение монтажа

Для пересведения нужны Node.js и FFmpeg с libmp3lame. Сложите исходники из манифеста в один каталог. Распакуйте workshop.7z с сохранением подкаталога workshop и steam_hisses.zip с сохранением имён. Выполните `node scripts/foley.mjs <каталог>` и `node scripts/score.mjs <каталог>`. Каждый сценарий сверяет SHA-256 используемых оригиналов. Команда `node scripts/licenses.mjs` обновляет уведомления. Для сборки из Git достаточно готовых файлов в public.
