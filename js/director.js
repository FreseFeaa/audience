// «Режиссёр»: выбирает, какая карточка будет следующей.
// Это единственное место, где решается, откуда берётся карточка.
//
// Приоритеты:
//   0. Мероприятие (бал и т. п.). Пока оно идёт, карточки берутся только из него: обычная колода,
//      отложенные карточки и «спусковые» события ждут и не теряются (см. startDueEvent).
//   1. Особые карточки (отложенные события, у которых пришёл срок, и карточки со «спусковым» условием).
//      Не больше MAX_SPECIAL_STREAK подряд — иначе они вытеснили бы обычную колоду.
//   2. Обычная колода.
// (Мероприятия и постоянные персонажи будут добавлены между ними на следующих этапах.)

import { gameState } from "./state.js";
import { shuffleDeck } from "./data.js";
import { checkConditions } from "./conditions.js";
import { applyConsequences } from "./consequences.js";

export const MAX_SPECIAL_STREAK = 2;

function isAvailable(card) {
  const { world, stats } = gameState;
  if (card.once && world.seen[card.id]) return false;
  return checkConditions(card.conditions, world, stats);
}

// ---------- обычная колода ----------

function deckPool() {
  return gameState.cards.filter(card => !(card.once && gameState.world.seen[card.id]));
}

export function resetDeck() {
  gameState.deck = shuffleDeck(deckPool(), null);
  gameState.deckIndex = 0;
}

// Берёт из остатка текущего цикла первую подходящую по условиям карточку
// и ставит её на текущую позицию; неподходящие остаются в колоде на потом.
function takeFromDeck(lastId) {
  const { deck } = gameState;

  for (let i = gameState.deckIndex; i < deck.length; i++) {
    const card = deck[i];
    if (card.id === lastId || !isAvailable(card)) continue;

    [deck[gameState.deckIndex], deck[i]] = [deck[i], deck[gameState.deckIndex]];
    gameState.deckIndex += 1;
    return card;
  }
  return null;
}

function drawFromDeck() {
  const lastId = gameState.currentCard?.id ?? null;

  for (let attempt = 0; attempt < 2; attempt++) {
    const card = takeFromDeck(lastId);
    if (card) return card;

    // В остатке цикла подходящих нет — начинаем новый цикл.
    gameState.deck = shuffleDeck(deckPool(), lastId);
    gameState.deckIndex = 0;
  }

  // Подстраховка (проверка данных гарантирует, что такие карточки есть).
  const safe = gameState.cards.filter(card => !card.conditions && !card.once);
  return safe[Math.floor(Math.random() * safe.length)];
}

// ---------- особые карточки ----------

function pickSpecial() {
  const { world, stats, cardsById, specialCards } = gameState;
  const nextIndex = world.turn + 1;
  const candidates = [];

  // Отложенные события. Срок наступил — проверяем условия самой карточки.
  // Условия не выполнены: событие снимается (цепочка остаётся незавершённой),
  // если только оно не запущено с wait: true.
  const kept = [];
  for (const item of world.pending) {
    // Мероприятия в очереди обрабатывает startDueEvent, здесь их не трогаем.
    if (item.event) {
      kept.push(item);
      continue;
    }
    const card = cardsById[item.card];

    if (item.due > nextIndex) {
      kept.push(item);
      continue;
    }
    if (card.once && world.seen[card.id]) continue;

    if (checkConditions(card.conditions, world, stats)) {
      kept.push(item);
      candidates.push({ card, item });
    } else if (item.wait) {
      kept.push(item);
    }
  }
  world.pending = kept;

  // Карточки со «спусковым» условием (trigger): появляются сами, как только условие выполнено.
  for (const card of specialCards) {
    if (!card.trigger || world.seen[card.id]) continue;
    if (world.pending.some(item => item.card === card.id)) continue;
    if (checkConditions(card.trigger, world, stats) && isAvailable(card)) {
      candidates.push({ card, item: null });
    }
  }

  if (!candidates.length) return null;

  // Сначала выше priority, затем отложенные раньше «спусковых»,
  // затем те, чей срок наступил раньше, затем в порядке запуска.
  candidates.sort((a, b) =>
    (b.card.priority ?? 0) - (a.card.priority ?? 0) ||
    (a.item ? 0 : 1) - (b.item ? 0 : 1) ||
    (a.item?.due ?? 0) - (b.item?.due ?? 0) ||
    (a.item?.seq ?? 0) - (b.item?.seq ?? 0)
  );

  const chosen = candidates[0];
  if (chosen.item) {
    world.pending = world.pending.filter(item => item !== chosen.item);
  }
  return chosen.card;
}

// ---------- мероприятия ----------
//
// Мероприятие запускается из той же очереди world.pending, что и отложенные карточки
// (schedule: [{ event: "ball", after: 2 }]), поэтому задержка считается по world.turn,
// а не таймером браузера. Когда срок пришёл, создаётся world.activeEvent со списком
// карточек (queue), и пока он не пуст, pickNextCard() берёт карточки только оттуда.

function startDueEvent() {
  const { world, stats, eventsById } = gameState;
  const nextIndex = world.turn + 1;
  const candidates = [];
  const kept = [];

  for (const item of world.pending) {
    if (!item.event || item.due > nextIndex) {
      kept.push(item);
      continue;
    }
    const event = eventsById[item.event];
    if (world.eventsDone[event.id]) continue;

    if (checkConditions(event.conditions, world, stats)) {
      candidates.push({ event, item });
      kept.push(item);
    } else if (item.wait) {
      kept.push(item);
    }
    // Условия не выполнены и wait нет — мероприятие отменяется (как и у обычных событий).
  }
  world.pending = kept;

  if (!candidates.length) return;

  candidates.sort((a, b) =>
    (b.event.priority ?? 0) - (a.event.priority ?? 0) ||
    a.item.due - b.item.due ||
    a.item.seq - b.item.seq
  );

  const { event, item } = candidates[0];
  world.pending = world.pending.filter(entry => entry !== item);
  world.eventsDone[event.id] = true;

  const ids = event.cards.map(card => card.id);
  world.activeEvent = {
    id: event.id,
    queue: event.shuffle ? shuffleDeck(event.cards, null).map(card => card.id) : ids,
    shown: 0,
    limit: event.count ?? ids.length
  };
}

// Следующая карточка идущего мероприятия или null, если оно закончилось.
// Карточки, у которых не выполнены conditions, пропускаются навсегда (в этом прохождении).
function pickEventCard() {
  const { world, stats, cardsById } = gameState;
  const active = world.activeEvent;

  while (active.queue.length && active.shown < active.limit) {
    const card = cardsById[active.queue.shift()];
    if (checkConditions(card.conditions, world, stats)) {
      active.shown += 1;
      return card;
    }
  }
  return null;
}

// Конец мероприятия: применяем onFinish (флаги, переменные, отношения, отложенные события).
// Всё, что стояло в очереди во время мероприятия, остаётся и продолжает работать.
function finishEvent() {
  const { world } = gameState;
  const event = gameState.eventsById[world.activeEvent.id];
  world.activeEvent = null;
  world.specialStreak = 0;

  if (event.onFinish) applyConsequences(event.onFinish, world, gameState);
}

// ---------- главный выбор ----------

export function pickNextCard() {
  const { world } = gameState;

  if (!world.activeEvent) startDueEvent();

  if (world.activeEvent) {
    const eventCard = pickEventCard();
    if (eventCard) {
      // Карточки мероприятия не считаются «особыми подряд»: у мероприятия свой режим.
      world.specialStreak = 0;
      return eventCard;
    }
    finishEvent();
  }

  let card = null;
  if (world.specialStreak < MAX_SPECIAL_STREAK) {
    card = pickSpecial();
  }

  if (card) {
    world.specialStreak += 1;
  } else {
    card = drawFromDeck();
    world.specialStreak = 0;
  }

  if (card.once) world.seen[card.id] = true;
  return card;
}
