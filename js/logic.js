import { gameState, STAT_MAX, START_VALUE, STAT_META } from "./state.js";
import { createWorld } from "./world.js";
import { applyConsequences } from "./consequences.js";
import { resetDeck, pickNextCard } from "./director.js";
import { getBest, setBest } from "./storage.js";

const TOKEN_VALUES = {
  "small+": 1,
  "big+": 2,
  "small-": -1,
  "big-": -2
};

export function initializeGame(data) {
  gameState.cards = data.deck;
  gameState.specialCards = data.special;
  gameState.cardsById = data.cardsById;
  gameState.eventsById = data.eventsById;
  gameState.intro = data.intro ?? [];
  gameState.introById = data.introById ?? {};
  gameState.best = getBest();

  for (const warning of data.warnings ?? []) console.warn(`[данные] ${warning}`);
}

export function startGame() {
  gameState.stats = Object.fromEntries(Object.keys(STAT_META).map(key => [key, START_VALUE]));
  gameState.world = createWorld();
  gameState.currentCard = null;
  gameState.accepted = 0;
  gameState.isAnimating = false;
  gameState.pendingGameOver = false;
  gameState.introNext = null;
  gameState.lastEffects = null;
  gameState.gameOverReason = null;
  gameState.screen = "game";

  // Каждая партия начинается со вступления (если оно есть в data/intro.json).
  if (gameState.intro.length) {
    gameState.phase = "intro";
    gameState.currentCard = gameState.intro[0];
  } else {
    beginPlay();
  }
}

// Конец вступления: колода перемешивается и начинается обычная игра.
function beginPlay() {
  gameState.phase = "play";
  gameState.currentCard = null;
  resetDeck();
  gameState.currentCard = pickNextCard();
}

// Финальная карточка: не из колоды, поэтому не имеет последствий и не попадает в игровую статистику.
function makeFinalCard() {
  const epitaph = getEpitaph(gameState.gameOverReason);
  return {
    id: "__final__",
    speaker: epitaph.title,
    text: epitaph.text,
    left: { label: "Начать заново" },
    right: { label: "Начать заново" }
  };
}

export function applyChoice(side) {
  if (gameState.screen !== "game" || gameState.isAnimating || !gameState.currentCard) return null;
  const choice = gameState.currentCard[side];
  if (!choice) return null;

  // Вступление и финальная карточка не меняют ни ресурсы, ни мир, ни счётчики.
  if (gameState.phase !== "play") {
    gameState.introNext = gameState.phase === "intro" ? choice.next : null;
    gameState.isAnimating = true;
    gameState.lastEffects = {};
    return { changes: {}, choice };
  }

  const changes = {};
  for (const [stat, token] of Object.entries(choice.effects ?? {})) {
    const before = gameState.stats[stat];
    const delta = TOKEN_VALUES[token];
    const after = Math.max(0, Math.min(STAT_MAX, before + delta));
    gameState.stats[stat] = after;
    changes[stat] = { before, after, delta, token };
  }

  // Скрытые последствия: флаги, переменные, отношения, отложенные события.
  // world.turn считает каждую карточку, поэтому отсчёт «через N карточек» не сбивается
  // от того, какого рода карточки появляются между ними.
  gameState.world.turn += 1;
  applyConsequences(choice, gameState.world, gameState);

  gameState.accepted += 1;
  gameState.isAnimating = true;
  gameState.lastEffects = changes;

  const failed = Object.entries(gameState.stats)
    .filter(([, value]) => value === 0 || value === STAT_MAX)
    .map(([stat, value]) => ({ stat, value }));

  if (failed.length) {
    // При нескольких причинах выбираем ту, у которой итоговое значение выше.
    // Если значения равны (например, две шкалы достигли 0), выбираем случайную.
    const highestValue = Math.max(...failed.map(item => item.value));
    const candidates = failed.filter(item => item.value === highestValue);
    const reason = candidates[Math.floor(Math.random() * candidates.length)];
    gameState.gameOverReason = {
      stat: reason.stat,
      kind: reason.value === 0 ? "low" : "high"
    };
    gameState.best = Math.max(gameState.best, gameState.accepted);
    setBest(gameState.best);
    gameState.pendingGameOver = true;
  } else {
    gameState.pendingGameOver = false;
  }

  return { changes, choice };
}

export function finishChoice() {
  gameState.isAnimating = false;

  if (gameState.phase === "final") {
    startGame(); // новая партия: полный сброс и вступление
    return;
  }

  if (gameState.phase === "intro") {
    const next = gameState.introById[gameState.introNext];
    gameState.introNext = null;
    gameState.lastEffects = null;
    if (next) gameState.currentCard = next;
    else beginPlay();
    return;
  }

  if (gameState.pendingGameOver) {
    gameState.pendingGameOver = false;
    gameState.phase = "final";
    gameState.currentCard = makeFinalCard();
    gameState.lastEffects = null;
    return;
  }

  gameState.currentCard = pickNextCard();
  gameState.lastEffects = null;
}

// Эпитафии: для каждой шкалы две причины — «упала до 0» (low) и «выросла до 10» (high).
// ВРЕМЕННО: тексты для "high" — заглушки, окончательные подготовит другой участник проекта.
const EPITAPHS = {
  treasury: {
    low: {
      title: "Казна опустела",
      text: "Щедрость и обещания исчерпали сокровищницу. Приём просителей больше не мог продолжаться."
    },
    high: {
      title: "Казна переполнена",
      text: "Сундуки ломились от золота, а зависть и слухи о богатстве княгини дошли до самых дальних углов."
    }
  },
  influence: {
    low: {
      title: "Связи оборвались",
      text: "Двери, которые прежде открывались по одному слову, теперь закрылись перед княгиней."
    },
    high: {
      title: "Слишком велика власть",
      text: "Влияние княгини выросло настолько, что при дворе её стали опасаться больше, чем слушать."
    }
  },
  time: {
    low: {
      title: "Время истекло",
      text: "Дни аудиенций слились в один бесконечный приём. Наконец силы времени оказались сильнее."
    },
    high: {
      title: "Время остановилось",
      text: "Княгиня медлила так долго, что приём превратился в ожидание без конца."
    }
  },
  reputation: {
    low: {
      title: "Имя забыто",
      text: "Молва переменилась, и доброе имя княгини перестало быть опорой её власти."
    },
    high: {
      title: "Слава затмила княгиню",
      text: "Молва вознесла имя княгини так высоко, что за ним уже не было видно человека."
    }
  }
};

export function getEpitaph(reason) {
  return EPITAPHS[reason?.stat]?.[reason?.kind]
    ?? { title: "Аудиенция окончена", text: "Приём просителей завершён." };
}
