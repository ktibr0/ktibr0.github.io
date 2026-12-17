# Приёмка этапа 5

Первый выпуск `7758f00`: [Pages workflow](https://github.com/ktibr0/ktibr0.github.io/actions/runs/50150812991) успешен. Публичные файлы 32/32, оба каталога в обоих движках с установкой 69/69, переходы ArcoMage 4/4, повтор Судоку/FreeCell 8/8. Перед замерами PaperGames дождались локализации.

После исправления раннего клика полный return.cjs прошёл 64/64 в Chromium/WebKit на 360×800 и 1024×768. В return.cjs сценарий cryptographer-loading проверяет задержанную загрузку app.js — 4/4. В tests/cryptographer/acceptance.cjs отдельно проверены недоступность уровней при ошибке CSV и повтор загрузки, итог браузерной приёмки 32/32. Правила — 13/13. Результат 60/60 ниже относится к первому выпуску.

Запускать из корня репозитория после синхронизации каталогов.

```text
pwsh -File tools/sync-catalog.ps1
node tests/stage5/catalog.cjs
node tests/stage5/migration.cjs
node tests/stage5/return.cjs
node tests/papergames/static.cjs
node tests/papergames/acceptance.cjs
node tests/games/acceptance.cjs
node tests/arcomage/static.cjs
node tests/arcomage/acceptance.cjs
node tests/arcomage/navigation.cjs
node tests/cryptographer/rules.cjs
node tests/cryptographer/acceptance.cjs
node tests/sumplete/rules.cjs
```

Нужны Node, Playwright и Chromium/WebKit. PLAYWRIGHT_MODULE_ROOT указывает каталог node_modules. PLAYWRIGHT_CHROMIUM_EXECUTABLE и PLAYWRIGHT_WEBKIT_EXECUTABLE позволяют задать установленные движки. Для return.cjs доступны BASE_URL, TEST_FILTER и TEST_ENGINES. Публичный BASE_URL использовать только после фактического deploy.

Локальные результаты 17.12.2026: каталоги 20/20, возвраты и правила 52/52, экраны победы/поражения Криптографа 8/8, итого return.cjs 60/60. Видимость карточек по размерам 1024×768, 1180×820, 1024×600, 412×915, 360×800 — 12, 12, 9, 6, 5. Генератор каталогов идемпотентен 15/15. Снимки просмотрены.

Миграция проверена в обоих движках с реально остановленным origin и старым сохранением Sudoku. Основная навигация WebKit прошла с открытым старым судоку и кешем 20261217-v3. Один cache.keys вместо 69 cache.match устранил Context is stopped при проверке статуса кеша.

Регрессии: PaperGames static PASS и 26/26 без пропусков, games acceptance 42/42, обе реальные посадки в RSVP. ArcoMage static PASS, повторная приёмка 18/18 после таймаута WebKit и navigation 6/6. Криптограф 13 правил и 32 браузерных проверки, Sumplete 10 правил. Правки ArcoMage выполнены через адаптер, dist не менялся.

Материалы каталога — _work/stage5-checks, возвратов — _work/stage5-return с каталогом времени запуска. Остальные журналы сохраняются в каталогах соответствующих наборов тестов. Исходный эскиз и исторические замеры сохранены в docs/STAGE-5.md.

Это локальная приёмка. Публикацию проверяют по workflow для точного HEAD и тестам на открытом сайте. Headless WebKit не заменяет физический iPad, физические iPad и Android не проверены. Утилиты crapper, dryer и mutator не найдены в PATH и не запускались. Jelly Battle, ZIP и общий Ruffle исключены из изменений.
