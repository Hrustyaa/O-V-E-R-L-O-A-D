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
| Звук и музыка | Музыка Bogart VGM и MintoDog под CC BY 4.0 и CC0, записи механики под CC0, игровые звуки Stunt Rally под CC BY-SA 3.0. См. раздел «Аудио» ниже |
| [Кадры](docs/shots) и [видео](docs/OVERLOAD.webm) | Захват игры из браузера. WebM не содержит звуковой дорожки |

Для оригинальных материалов проекта отдельная публичная лицензия владельцем не выбрана. Происхождение изображений от генеративного инструмента указано отдельно. Из игровых звуков сторонних проектов используются лицензированные эффекты Stunt Rally. Условия их распространения приведены ниже.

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

В сборке 29 локальных аудиофайлов. В [манифесте](public/audio-manifest.json) для каждого исходника указаны автор, страница, прямая ссылка, лицензия, дата получения, SHA-256 и имена всех игровых файлов, где он использован. Для записей из архивов отдельно указаны хеши архива и извлечённого файла. Сетевые запросы к источникам во время игры не требуются.

### Музыка

- `ambient.mp3` — [Moonlight](https://opengameart.org/content/synthwave-to-drive-at-oceanside) исполнителя [Bogart VGM](https://www.facebook.com/BogartVGM/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Меню и гараж используют 32 такта с 20,8 с, петля 83,478261 с с перекрытием 0,3 с.
- `combat.mp3` — [Hot Roadway](https://opengameart.org/content/hot-roadway) исполнителя MintoDog, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Бой и повтор используют всю двухминутную петлю 160 BPM из версии OGG.

OVERLOAD подготовила обе записи к зацикливанию, скорректировала спектр и уровень, перекодировала в стерео MP3 128 кбит/с. Вне петли оставлено по 0,5 с звука с каждой стороны для компенсации задержки декодера. [Текст для itch.io](docs/release/ITCH_AUDIO_CREDITS.md) и [уведомления в сборке](public/THIRD_PARTY_NOTICES.txt) включают ссылки авторов и описание изменений.

### Столкновения и смятие

[Stunt Rally sounds](https://opengameart.org/content/stunt-rally-sounds) — Halleck, sagetyrtle и разработчики Stunt Rally, публикация Calinou. Оригинальный набор и десять адаптированных звуков OVERLOAD в следующей таблице распространяются под [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). Обработка включает выбор фрагментов, изменение скорости, фильтрацию, сведение, огибающие, зацикливание и преобразование в моно WAV 24 кГц. В [сценарии монтажа](scripts/foley.mjs) указаны точные параметры. Каждый удар занимает один голос.

| Файл в игре | Готовые звуки из каталога `sounds/crash/` в `stunt-rally-sounds.zip` |
|---|---|
| `light1.wav`, `light2.wav`, `light3.wav` | соответственно 01.wav, 02.wav, 03.wav |
| `medium1.wav` | 04.wav, 06.wav |
| `medium2.wav` | 05.wav, 07.wav |
| `medium3.wav` | 06.wav, 05.wav |
| `heavy1.wav` | 04.wav, 08.wav |
| `heavy2.wav` | 05.wav, 09.wav |
| `heavy3.wav` | 04.wav, 11.wav |
| `crush.wav` | scrap.wav, удары по каркасу |

В `sounds/crash/_crash.txt` авторы игры перечисляют первичные записи группой. Для 01–12 это удары Halleck [121668][h1], [121665][h2], [121664][h3], [121685][h4], [121621][h5], [121622][h6], [121655][h7]. Для scrap.wav указана [121669][h8]. В том же файле отмечена [40158][s1] от sagetyrtle под CC0. В манифесте для каждого использованного WAV проверены собственный SHA-256 и хеш ZIP. Лицензия набора взята со страницы Stunt Rally sounds.

[h1]: https://freesound.org/people/Halleck/sounds/121668/
[h2]: https://freesound.org/people/Halleck/sounds/121665/
[h3]: https://freesound.org/people/Halleck/sounds/121664/
[h4]: https://freesound.org/people/Halleck/sounds/121685/
[h5]: https://freesound.org/people/Halleck/sounds/121621/
[h6]: https://freesound.org/people/Halleck/sounds/121622/
[h7]: https://freesound.org/people/Halleck/sounds/121655/
[h8]: https://freesound.org/people/Halleck/sounds/121669/
[s1]: https://freesound.org/people/sagetyrtle/sounds/40158/

### Прочие эффекты

Все исходники в следующей таблице получены на условиях [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Для игры записи нарезаны, отфильтрованы и сведены в моно WAV 24 кГц. Изменены скорость воспроизведения и огибающие, петли сведены с перекрытием.

| Файлы в игре | Источники |
|---|---|
| Отрыв `debris.wav`, приземление `landing.wav`, кнопка `click.wav` | [Mechanical Sounds][mechanical] |
| Привод `motorLow.wav`, `motorHigh.wav` | [(defect) motor loop](https://opengameart.org/content/defect-motor-loop), qubodup. [Generator (loop)](https://opengameart.org/content/generator-loop), YCbCr. На высоких оборотах добавлена запись machine из [68 Workshop Sounds][workshop] |
| Вращение `rotorLow.wav`, `rotorHigh.wav` | [68 Workshop Sounds][workshop], на низких оборотах также fan_interval.wav от qubodup |
| Трение `scrape.wav`, перегрев `alarm.wav`, сброс давления `steam.wav` | [68 Workshop Sounds][workshop] и [Steam release sounds](https://opengameart.org/node/5243), bart |
| Отсчёт `count.wav`, старт `start.wav`, покупка и открытие `open.wav`, `buy.wav`, `reward.wav`, итоги `win.wav`, `loss.wav` | [68 Workshop Sounds][workshop], [Mechanical Sounds][mechanical], [Metal Impact Sounds][metal], [Impact Sounds][kenney] |

[metal]: https://opengameart.org/content/metal-impact-sounds
[mechanical]: https://opengameart.org/content/mechanical-sounds
[kenney]: https://kenney.nl/assets/impact-sounds
[workshop]: https://opengameart.org/content/68-workshop-sounds

В архивном сравнении c52a8b6 использованы прежние записи Freesound под CC0. Их перечень доступен в `git show c52a8b6:public/audio-manifest.json` и `prior-effects.json` в комплекте аудиопроб. Для записи Sheyvan указаны Joshua Rasch и Dominik Reinicke (запись) и Philipp Grzemba (монтаж). Материалы craigsmith — оцифрованные архивные шумы и фоли. Записи harrisonlace сделаны на пустом автомобильном кузове.

Metal Impact Sounds и Mechanical Sounds записал Brian MacIntosh (BMacZero). Автор Impact Sounds — Kenney, 68 Workshop Sounds и Steam release sounds — bart. Для impactMetal_heavy_001.ogg в манифесте указан адрес полученной копии и страница автора. В архивных сравнительных материалах прежних версий встречаются также записи [Scrapes](https://opengameart.org/content/scrapes) от AntumDeluge и bing1.wav из Metal Impact Sounds под CC0, а также собственные синтетические фрагменты прежней версии.

### Воспроизведение монтажа

Для пересведения нужны Node.js и FFmpeg с libmp3lame. Сложите исходники из манифеста в один каталог. Распакуйте workshop.7z с сохранением подкаталога workshop, steam_hisses.zip с сохранением имён и stunt-rally-sounds.zip с подкаталогом sounds/crash. Выполните `node scripts/foley.mjs <каталог>` и `node scripts/score.mjs <каталог>`. Каждый сценарий сверяет SHA-256 используемых оригиналов. Команда `node scripts/licenses.mjs` обновляет уведомления. Для сборки из Git достаточно готовых файлов в public.
