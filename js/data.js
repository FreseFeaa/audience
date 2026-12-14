const INDEX_PATH = "./data/index.json";

const STATS = new Set(["treasury", "influence", "time", "reputation"]);
const TOKENS = new Set(["small+", "big+", "small-", "big-"]);

const CARD_KEYS = new Set([
  "id", "speaker", "portrait", "text", "left", "right",
  "conditions", "trigger", "once", "priority", "chain",
  "event" // служебное: игра сама записывает, к какому мероприятию относится карточка
]);
const EVENT_KEYS = new Set([
  "id", "title", "conditions", "priority", "cards", "count", "shuffle", "onFinish"
]);
const FINISH_KEYS = new Set(["setFlags", "clearFlags", "vars", "relations", "schedule"]);
const CHOICE_KEYS = new Set([
  "label", "effects", "setFlags", "clearFlags", "vars", "relations", "schedule"
]);
const CONDITION_KEYS = new Set([
  "flags", "notFlags", "vars", "relations", "resources", "minTurn"
]);

// ---------- загрузка ----------

async function fetchJson(path) {
  const response = await fetch(path);
  if (!response.ok) {
    throw new Error(`Не удалось загрузить ${path} (${response.status}).`);
  }
  return response.json();
}

// data/index.json перечисляет файлы колоды и цепочек: статический хостинг
// (GitHub Pages, Netlify) не умеет сам показывать содержимое папок.
export async function loadGameData() {
  const index = await fetchJson(INDEX_PATH);
  const deck = await fetchJson(index.deck);
  const chainFiles = await Promise.all((index.chains ?? []).map(fetchJson));
  const eventFiles = await Promise.all((index.events ?? []).map(fetchJson));
  const intro = index.intro ? await fetchJson(index.intro) : [];
  return buildGameData(deck, chainFiles.flat(), eventFiles.flat(), intro);
}

// Проверяет данные и собирает всё, что нужно игре. Не зависит от браузера (удобно для тестов).
export function buildGameData(deck, special = [], events = [], intro = []) {
  validateGameData(deck, special, events);
  validateIntro(intro, deck, special, events);

  const cardsById = {};
  const eventsById = {};
  for (const card of [...deck, ...special]) cardsById[card.id] = card;
  for (const event of events) {
    eventsById[event.id] = event;
    // Карточка помнит, к какому мероприятию относится: по этому полю render рисует подпись.
    for (const card of event.cards) {
      card.event = event.id;
      cardsById[card.id] = card;
    }
  }

  const introById = Object.fromEntries(intro.map(card => [card.id, card]));

  return { deck, special, events, intro, introById, cardsById, eventsById, warnings: lintGameData(deck, special, events) };
}

// ---------- проверка данных ----------

function fail(message) {
  throw new Error(message);
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function checkKeys(object, allowed, where) {
  for (const key of Object.keys(object)) {
    if (key.startsWith("_")) continue; // служебные заметки авторов, например "_note"
    if (!allowed.has(key)) fail(`${where}: неизвестное поле "${key}".`);
  }
}

function checkStringList(list, where) {
  if (!Array.isArray(list) || list.some(item => typeof item !== "string" || !item)) {
    fail(`${where}: ожидается список непустых строк.`);
  }
}

function checkRanges(ranges, where) {
  if (!isObject(ranges)) fail(`${where}: ожидается объект.`);
  for (const [name, range] of Object.entries(ranges)) {
    if (!isObject(range) || Object.keys(range).some(key => key !== "min" && key !== "max")) {
      fail(`${where}.${name}: ожидается { "min": число, "max": число }.`);
    }
    for (const bound of Object.values(range)) {
      if (typeof bound !== "number") fail(`${where}.${name}: границы должны быть числами.`);
    }
  }
}

function checkConditions(conditions, where) {
  if (!isObject(conditions)) fail(`${where}: ожидается объект.`);
  checkKeys(conditions, CONDITION_KEYS, where);

  if (conditions.flags) checkStringList(conditions.flags, `${where}.flags`);
  if (conditions.notFlags) checkStringList(conditions.notFlags, `${where}.notFlags`);
  if (conditions.vars) checkRanges(conditions.vars, `${where}.vars`);
  if (conditions.relations) checkRanges(conditions.relations, `${where}.relations`);
  if (conditions.resources) {
    checkRanges(conditions.resources, `${where}.resources`);
    for (const stat of Object.keys(conditions.resources)) {
      if (!STATS.has(stat)) fail(`${where}.resources: неизвестная шкала "${stat}".`);
    }
  }
  if (conditions.minTurn !== undefined && typeof conditions.minTurn !== "number") {
    fail(`${where}.minTurn: ожидается число.`);
  }
}

function checkIntegerMap(map, where) {
  if (!isObject(map)) fail(`${where}: ожидается объект.`);
  for (const [name, delta] of Object.entries(map)) {
    if (!Number.isInteger(delta) || delta === 0) {
      fail(`${where}.${name}: ожидается целое число, не равное нулю.`);
    }
  }
}

function checkSchedule(schedule, where, refs) {
  if (!Array.isArray(schedule)) fail(`${where}.schedule: ожидается список.`);
  for (const entry of schedule) {
    if (!isObject(entry)) fail(`${where}.schedule: элемент должен быть объектом.`);
    checkKeys(entry, new Set(["card", "event", "after", "wait"]), `${where}.schedule`);
    if ((entry.card === undefined) === (entry.event === undefined)) {
      fail(`${where}.schedule: нужно указать ровно одно из полей card или event.`);
    }
    if (entry.card !== undefined && !refs.cardIds.has(entry.card)) {
      fail(`${where}.schedule: карточки "${entry.card}" нет среди карточек цепочек (data/chains).`);
    }
    if (entry.event !== undefined && !refs.eventIds.has(entry.event)) {
      fail(`${where}.schedule: мероприятия "${entry.event}" нет в data/events.`);
    }
    if (entry.after !== undefined && (!Number.isInteger(entry.after) || entry.after < 0)) {
      fail(`${where}.schedule: after должен быть целым числом от 0.`);
    }
  }
}

// Скрытые последствия, общие для ответа и для завершения мероприятия.
function checkConsequences(block, where, refs) {
  if (block.setFlags) checkStringList(block.setFlags, `${where}.setFlags`);
  if (block.clearFlags) checkStringList(block.clearFlags, `${where}.clearFlags`);
  if (block.vars) checkIntegerMap(block.vars, `${where}.vars`);
  if (block.relations) checkIntegerMap(block.relations, `${where}.relations`);
  if (block.schedule !== undefined) checkSchedule(block.schedule, where, refs);
}

function checkChoice(choice, where, refs) {
  if (!isObject(choice) || typeof choice.label !== "string" || !choice.label) {
    fail(`${where}: у варианта должен быть label.`);
  }
  checkKeys(choice, CHOICE_KEYS, where);

  for (const [stat, token] of Object.entries(choice.effects ?? {})) {
    if (!STATS.has(stat)) fail(`${where}: неизвестная шкала "${stat}".`);
    if (!TOKENS.has(token)) fail(`${where}: неизвестный токен "${token}".`);
  }

  checkConsequences(choice, where, refs);
}

function checkCard(card, isSpecial, refs) {
  if (!isObject(card)) fail("Карточка должна быть объектом.");
  const where = `Карточка ${card.id}`;

  if (typeof card.id !== "string" || !card.id) fail("У карточки пустой id.");
  checkKeys(card, CARD_KEYS, where);
  if (!card.speaker || !card.text) fail(`${where}: нет speaker или text.`);

  checkChoice(card.left, `${where}, left`, refs);
  checkChoice(card.right, `${where}, right`, refs);

  if (card.conditions) checkConditions(card.conditions, `${where}.conditions`);
  if (card.once !== undefined && typeof card.once !== "boolean") fail(`${where}: once — true или false.`);
  if (card.priority !== undefined && typeof card.priority !== "number") fail(`${where}: priority — число.`);

  if (card.trigger) {
    if (!isSpecial) fail(`${where}: trigger допустим только у карточек цепочек (data/chains).`);
    if (!card.once) fail(`${where}: у карточки с trigger должно быть once: true, иначе она будет появляться каждый ход.`);
    checkConditions(card.trigger, `${where}.trigger`);
  }
}

function checkEvent(event, refs) {
  if (!isObject(event)) fail("Мероприятие должно быть объектом.");
  const where = `Мероприятие ${event.id}`;

  if (typeof event.id !== "string" || !event.id) fail("У мероприятия пустой id.");
  checkKeys(event, EVENT_KEYS, where);
  if (typeof event.title !== "string" || !event.title) fail(`${where}: нет title (подпись на карточках).`);
  if (!Array.isArray(event.cards) || !event.cards.length) fail(`${where}: cards — непустой список карточек.`);

  if (event.conditions) checkConditions(event.conditions, `${where}.conditions`);
  if (event.priority !== undefined && typeof event.priority !== "number") fail(`${where}: priority — число.`);
  if (event.shuffle !== undefined && typeof event.shuffle !== "boolean") fail(`${where}: shuffle — true или false.`);
  if (event.count !== undefined && (!Number.isInteger(event.count) || event.count < 1 || event.count > event.cards.length)) {
    fail(`${where}: count — целое число от 1 до числа карточек (${event.cards.length}).`);
  }
  if (event.onFinish) {
    if (!isObject(event.onFinish)) fail(`${where}.onFinish: ожидается объект.`);
    checkKeys(event.onFinish, FINISH_KEYS, `${where}.onFinish`);
    checkConsequences(event.onFinish, `${where}.onFinish`, refs);
  }
}

export function validateGameData(deck, special, events = []) {
  if (!Array.isArray(deck) || !Array.isArray(special) || !Array.isArray(events)) {
    fail("Колода, цепочки и мероприятия должны быть списками.");
  }

  const refs = {
    cardIds: new Set(special.map(card => card?.id)),
    eventIds: new Set(events.map(event => event?.id))
  };
  const ids = new Set();

  function register(card, isSpecial) {
    checkCard(card, isSpecial, refs);
    if (ids.has(card.id)) fail(`Повторяющийся id карточки: ${card.id}`);
    ids.add(card.id);
  }

  for (const card of deck) register(card, false);
  for (const card of special) register(card, true);

  const eventIds = new Set();
  for (const event of events) {
    checkEvent(event, refs);
    if (eventIds.has(event.id)) fail(`Повторяющийся id мероприятия: ${event.id}`);
    eventIds.add(event.id);
    for (const card of event.cards) {
      if (card?.trigger) fail(`Карточка ${card.id}: trigger не допускается у карточек мероприятия.`);
      register(card, false);
    }
  }

  // Подстраховка колоды: всегда должны быть карточки, которые можно показать в любой момент.
  const alwaysAvailable = deck.filter(card => !card.conditions && !card.once);
  if (alwaysAvailable.length < 2) {
    fail("В обычной колоде должно быть не менее двух карточек без conditions и без once.");
  }
}

// Вступление (data/intro.json): отдельные карточки, которые не входят в игровую колоду.
// У варианта вместо последствий только next — id следующей карточки вступления или "start".
export function validateIntro(intro, deck = [], special = [], events = []) {
  if (!Array.isArray(intro)) fail("Вступление должно быть списком карточек.");

  const gameIds = new Set([...deck, ...special, ...events.flatMap(event => event.cards)].map(card => card.id));
  const ids = new Set(intro.map(card => card?.id));

  for (const card of intro) {
    if (!isObject(card) || typeof card.id !== "string" || !card.id) fail("Карточка вступления: пустой id.");
    const where = `Вступление ${card.id}`;
    checkKeys(card, new Set(["id", "speaker", "portrait", "text", "left", "right"]), where);
    if (gameIds.has(card.id)) fail(`${where}: id совпадает с игровой карточкой.`);
    if (!card.speaker || !card.text) fail(`${where}: нет speaker или text.`);

    for (const side of ["left", "right"]) {
      const choice = card[side];
      if (!isObject(choice) || typeof choice.label !== "string" || !choice.label) {
        fail(`${where}, ${side}: у варианта должен быть label.`);
      }
      checkKeys(choice, new Set(["label", "next"]), `${where}, ${side}`);
      if (choice.next !== "start" && !ids.has(choice.next)) {
        fail(`${where}, ${side}: next должен быть "start" или id карточки вступления.`);
      }
    }
  }
  if (new Set(intro.map(card => card.id)).size !== intro.length) fail("Повторяющийся id в data/intro.json.");
}

// Не ошибки, а подозрения на опечатки: выводятся в консоль браузера.
// (Флаг, который только устанавливается, но не проверяется, — не опечатка: он может
// понадобиться позже. Опечатку в имени флага ловит предупреждение «проверяется, но не устанавливается».)
export function lintGameData(deck, special, events = []) {
  const warnings = [];
  const all = [...deck, ...special, ...events.flatMap(event => event.cards)];
  const setFlags = new Set();
  const readFlags = new Set();
  const scheduled = new Set();

  for (const card of all) {
    for (const choice of [card.left, card.right]) {
      choice.setFlags?.forEach(flag => setFlags.add(flag));
      choice.schedule?.forEach(entry => scheduled.add(entry.card ?? entry.event));
    }
    for (const block of [card.conditions, card.trigger]) {
      block?.flags?.forEach(flag => readFlags.add(flag));
      block?.notFlags?.forEach(flag => readFlags.add(flag));
    }
  }

  // Условия и последствия мероприятий — тоже источники флагов и запусков.
  for (const event of events) {
    event.onFinish?.setFlags?.forEach(flag => setFlags.add(flag));
    event.onFinish?.schedule?.forEach(entry => scheduled.add(entry.card ?? entry.event));
    event.conditions?.flags?.forEach(flag => readFlags.add(flag));
    event.conditions?.notFlags?.forEach(flag => readFlags.add(flag));
  }

  for (const flag of readFlags) {
    if (!setFlags.has(flag)) warnings.push(`Флаг "${flag}" проверяется, но нигде не устанавливается.`);
  }
  for (const card of special) {
    if (!scheduled.has(card.id) && !card.trigger) {
      warnings.push(`Карточка цепочки "${card.id}" нигде не запускается (нет schedule и trigger).`);
    }
  }
  for (const event of events) {
    if (!scheduled.has(event.id)) {
      warnings.push(`Мероприятие "${event.id}" нигде не запускается (нет schedule с event).`);
    }
  }
  return warnings;
}

// ---------- перемешивание ----------

export function shuffleDeck(cards, previousCardId = null) {
  const deck = [...cards];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }

  if (deck.length > 1 && previousCardId && deck[0].id === previousCardId) {
    const swapIndex = 1 + Math.floor(Math.random() * (deck.length - 1));
    [deck[0], deck[swapIndex]] = [deck[swapIndex], deck[0]];
  }
  return deck;
}
