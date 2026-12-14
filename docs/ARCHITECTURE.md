# ARCHITECTURE.md

## Архитектурная модель

Проект — небольшое клиентское приложение без фреймворка. `gameState` в `js/state.js` — единое изменяемое состояние партии. Игровые данные загружаются из JSON, после чего логика работает с объектами в памяти. DOM строит `render.js`; обработчики ввода и тайминги анимаций сосредоточены в `main.js`.

```mermaid
flowchart TD
  HTML[index.html] --> MAIN[js/main.js]
  HTML --> PWA[js/pwa.js]
  PWA --> SW[sw.js]
  MAIN --> DATA[js/data.js]
  MAIN --> LOGIC[js/logic.js]
  MAIN --> VIEW[js/render.js]
  MAIN --> AUDIO[js/audio.js]
  LOGIC --> STATE[js/state.js]
  STATE --> WORLD[js/world.js]
  LOGIC --> DIR[js/director.js]
  LOGIC --> CONS[js/consequences.js]
  LOGIC --> STORE[js/storage.js]
  DIR --> COND[js/conditions.js]
  DIR --> CONS
  DIR --> DATA
  VIEW --> EFFECT[js/effects.js]
  DATA --> JSON[data/index.json и JSON-файлы]
  SW --> JSON
  VIEW --> CSS[style.css]
```

## Поток запуска и партии

1. `index.html` содержит `#app` и подключает `js/main.js` как ES module. Отдельно подключает `js/pwa.js`.
2. `main.js:boot()` вызывает `loadGameData()`. При успехе — `initializeGame(data)`, первичный `draw()`; при ошибке — `renderError()`.
3. `startGame()` создаёт новые шкалы и `world`; запускает intro либо `beginPlay()`.
4. `applyChoice()` применяет эффекты и скрытые последствия. `main.js` показывает карточку с анимацией выхода, ждёт `EXIT_DURATION` (420 мс), затем вызывает `finishChoice()`.
5. `finishChoice()` переводит вступление, финал или обычную игру дальше. Для обычной игры вызывается `pickNextCard()`.

## Файлы приложения

| Файл | Ответственность и данные | Связи / что беречь |
|---|---|---|
| `index.html` | HTML-точка входа, `#app`, viewport/safe-area метаданные, manifest, favicon, CSS и два module script. | Имена `#app`, относительные пути и порядок/наличие подключений нужны `main.js` и PWA. |
| `style.css` | Вся визуальная система: экраны, карточка, ресурсы, состояния перетаскивания, анимации, адаптивность, safe-area, `dvh`, мобильные правила. | Селекторы `.screen`, `.game-screen`, `.petition-card`, `.resources`, `.choices`, `.preview-*`, `.dragging`, `.card-*`, CSS-переменные движения и resource clip связаны с `render.js`/`main.js`. Изменения могут затронуть мобильную геометрию. |
| `js/audio.js` | Единственный экземпляр фоновой аудиосистемы: список треков, случайная очередь без повторов в цикле, пауза между треками, обработка недоступных файлов и сохранение громкости (`paskevich-audio-settings-v1`). | Инициализируется из `main.js`; не зависит от `render()` и не меняет `gameState`. Использует относительные пути `./audio/music/*.mp3` и одноразовый экземпляр `Audio`. Не создавать повторные экземпляры при отрисовке. |
| `js/main.js` | Центральный контроллер браузера: делегирование кликов, pointer events, keyboard, preview, таймеры анимации, boot. | Импортирует состояние, загрузчик, логику и render. Пороги `SWIPE_DISTANCE=112`, `SWIPE_RATIO=0.28`, `EXIT_DURATION=420`; `pointer` и `isAnimating` защищают от повторного ввода. |
| `js/state.js` | Экспортирует `gameState`, `STAT_MAX=10`, `START_VALUE=5`, `STAT_META`. Держит каталоги данных, текущую карточку, фазу, шкалы и состояние анимации. | Глобальная точка состояния для `main`, `logic`, `director`, `render`. Не переименовывать поля без синхронного изменения всех потребителей. |
| `js/world.js` | `createWorld()` возвращает скрытое состояние: `turn`, `flags`, `vars`, `relations`, `pending`, `nextSeq`, `seen`, `specialStreak`, `activeEvent`, `eventsDone`. | Структура читается/меняется `logic`, `consequences`, `director`, `conditions`. В `pending` хранятся ID и номера ходов, не объектные ссылки. |
| `js/data.js` | `loadGameData()` загружает индекс и JSON; `buildGameData()` валидирует и строит `cardsById`, `eventsById`, `introById`; `lintGameData()` предупреждает о подозрительных связях; `shuffleDeck()` — Fisher–Yates. | Центральный контракт JSON: наборы `*_KEYS`, `validateGameData`, `validateIntro`. Новое поле должно быть согласованно разрешено и обработано. При сборке добавляет карточкам мероприятия `event`. Поле карточки `chain` разрешено схемой, но в игровой логике не используется. |
| `js/conditions.js` | Чистая `checkConditions(conditions, world, stats)`: flags/notFlags, vars, relations, resources, minTurn. | Ничего не мутирует. Условия используются директором и привязаны к текущему `world.turn` и шкалам. |
| `js/consequences.js` | `applyConsequences()` изменяет флаги, vars, отношения (ограничение ±5) и ставит карточки/мероприятия в очередь через `scheduleCard()`. | Контракт полей выбора и `world.pending`; target ищется в каталогах `cardsById`/`eventsById`. Дубли и уже пройденные once/event блокируются. |
| `js/director.js` | `pickNextCard()` выбирает мероприятие, особую карточку или обычную. Содержит `resetDeck`, очереди, `startDueEvent`, `pickEventCard`, `finishEvent`; `MAX_SPECIAL_STREAK=2`. | Центральный алгоритм порядка выдачи карточек. Зависит от состояния, условий, последствий, shuffle. Любое изменение влияет на ход партии. |
| `js/logic.js` | `initializeGame`, `startGame`, `applyChoice`, `finishChoice`, `getEpitaph`; ресурсные токены, проверка поражения и рекорда. | Центральная игровая логика. Порядок: ресурсы → `world.turn` → скрытые последствия → счётчик → проверка game over. Не менять порядок без анализа зависимостей. |
| `js/render.js` | Чистая генерация HTML-разметки экранов и `render(root)`; прямые визуальные обновления drag; экранирование текста. | Ожидает точные поля `gameState`/карточек. Использует `STAT_META`, `ICONS`, `getEffectPresentation`; DOM-разметка связана с делегированными селекторами в `main.js` и CSS. |
| `js/effects.js` | `getEffectPresentation(change)` превращает дельту ресурса в направление, символ и интенсивность. | Визуальный помощник `render.js`, не меняет игровые данные. |
| `js/storage.js` | `getBest()`/`setBest()` читают и пишут `localStorage` под `paskevich-best-v1`; ошибки хранилища проглатываются. | Только рекорд; не сохраняет состояние партии. Не менять ключ без миграции/осознанного сброса. |
| `js/version.js` | Единственный источник `APP_VERSION="0.7.2"`. | `render.js` показывает версию; `sw.js` извлекает её регулярным выражением. Сохранять формат объявления `APP_VERSION = "..."`. |
| `js/pwa.js` | На `load` регистрирует `./sw.js` со scope `./`, если Service Worker поддерживается. | Не связан с игровыми правилами. Не превращать путь в абсолютный. |
| `sw.js` | Precache, версионирование кеша, удаление старых кешей, network-first и offline fallback. | Список `CORE_FILES`, `PORTRAITS` (WebP-портреты), парсинг `data/index.json` и версия должны соответствовать реальным путям/файлам. |
| `manifest.webmanifest` | Имя, описание, язык, стартовый URL/scope, portrait/standalone и иконки. | Все `src`, `start_url`, `scope` относительные; соответствуют `index.html` и `img/icons`. |
| `.nojekyll` | Пустой маркер для GitHub Pages, отключает Jekyll-обработку. | Должен оставаться в корне публикации. |
| `README.md` | Пользовательская/проектная инструкция, формат данных, запуск и публикация. | Полезен как дополнительный справочник, но фактическое поведение при споре проверять по коду. |

## Данные и статические ресурсы

- `data/index.json` — единственная точка обнаружения наборов данных: `deck`, `chains[]`, `events[]`, необязательный `intro`.
- `data/cards.json` — обычная колода (в архиве 14 карточек).
- `data/intro.json` — вступление (4 карточки).
- `data/chains/*.json` — особые карточки (в архиве: manufactory 4, peasants 2, ball 3).
- `data/events/ball.json` — мероприятие `ball`, содержащее собственные карточки.
- `img/portraits/` — 21 оптимизированный WebP-портрет дизайнера и сохранённые прежние SVG; путь конкретного изображения задаётся полем `portrait` карточки. Service Worker кеширует WebP из списка `PORTRAITS` в `sw.js`.
- `img/icons/` — PNG/SVG-иконки PWA и favicon.

Загрузчик загружает все перечисленные JSON через `fetch`. Не добавлять файлы только в каталог: прописывать путь в `data/index.json`. Карточки мероприятий включаются в `cardsById`; их `event` назначается кодом `buildGameData()`.

## Границы ответственности

- **Ввод/анимация:** `main.js`.
- **Правила/переходы:** `logic.js`, `director.js`, `conditions.js`, `consequences.js`, `world.js`.
- **Представление:** `render.js`, `effects.js`, `style.css`.
- **Содержание:** `data/**/*.json`.
- **Загрузка и контроль контрактов:** `data.js`.
- **Хранение рекорда:** `storage.js`.
- **Установка/офлайн:** `index.html`, `manifest.webmanifest`, `pwa.js`, `sw.js`, иконки.

Центральные файлы с широким радиусом влияния: `state.js`, `data.js`, `logic.js`, `director.js`, `main.js`. Для визуальных задач центральны `render.js` и `style.css`; для музыки — `audio.js` и настройки в `main.js`/`render.js`; для изменений контента — `data.js` и соответствующие JSON.
