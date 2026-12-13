# OVERLOAD · передача проекта

Рабочая ветка `feature/overload` предназначена для PR в `Hrustyaa/O-V-E-R-L-O-A-D:main`. Порядок запуска, сеть и управление приведены в [README](README.md). Локальные `dist` и `release` исключены из Git. Команды `npm run build`, `npm run package` и `node scripts/slides.mjs` создают их заново.

## Границы модулей

- `src/shared.ts` описывает схемы. `src/catalog.ts` и `src/content.ts` содержат баланс и наборы данных. `src/sim` не зависит от DOM. Порядок событий описан в [PHYSICS_MODEL.md](PHYSICS_MODEL.md).
- `src/engine.ts` соединяет часы, ввод, камеру, звук и представление. `src/render` строит сцену из деталей. `src/App.tsx` отвечает за переходы, `src/ui` за экраны и `src/workshop` за гараж, транзакции и IndexedDB.
- `src/competition.ts` создаёт матчи и проводит турнир. `src/replay.ts` отвечает за накопление событий, выборку времени и архив. `src/protocol.ts`, `src/network.ts`, `src/prediction.ts` и `server/index.ts` образуют сетевой контур.
- После изменения каталога обновите перечень через `node --import tsx scripts/manifest.ts`. При обновлении сторонних пакетов запустите `node scripts/licenses.mjs`. При изменении формата сохранения добавьте миграцию в `src/workshop/profile.ts`. Меняя сетевую схему, обновляйте версию протокола и проверяйте восстановление соединения.
- Страницы `scripts/fixtures/render.html` и `scripts/fixtures/workshop.html` доступны при разработке через Vite для изолированной проверки. В production пользователь входит через корневую страницу.

## Основания решений

Из официального [Game Studio](https://github.com/openai/plugins/tree/main/plugins/game-studio) применены раздельные этапы замысла, сборки сцены, проверки управления и сравнения кадров. Из [Build Web Apps](https://github.com/openai/plugins/tree/main/plugins/build-web-apps) — проверка React-интерфейса в работающем браузере, разделение горячего цикла и UI, контроль переполнения. Исходные файлы получены из версии `31d70cc1dabdeb08f4e12e9b2209de4d262e7f96`. Для браузерных сценариев изучен [playwright-interactive](https://github.com/openai/skills/tree/main/skills/.curated/playwright-interactive) из openai/skills `49f948faa9258a0c61caceaf225e179651397431`. Сценарии сохранены в виде исполняемых скриптов Playwright.

Контракт графики сверялся с [WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer.html) и [BufferGeometry](https://threejs.org/docs/pages/BufferGeometry.html), физика с [руководством Rapier](https://rapier.rs/docs/user_guides/javascript/getting_started_js/), React с [useRef](https://react.dev/reference/react/useRef) и установленными типами пакетов. Context7 MCP и отдельный облачный runtime не были доступны. Проверки выполнялись локально. Использован встроенный ImageGen, [запросы и концепты](docs/concepts) сохранены. Для презентации выбран HTML, открывающийся без облачного сервиса.

## Следующая проверка

Приоритет — внешние плейтесты с живыми участниками, настоящим контроллером и разными компьютерами в сети с задержкой. Затем нужны длинные прогоны сложных пользовательских сборок на слабых видеокартах. [Матрица](REQUIREMENTS.md) указывает, какие выводы пока нельзя делать. Публичное размещение, подпись дистрибутива и конкурсная отправка не выполнялись.
