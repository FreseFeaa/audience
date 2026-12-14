import { createWorld } from "./world.js";

export const STAT_MAX = 10;
export const START_VALUE = 5;

export const STAT_META = {
  treasury: { label: "Казна", icon: "treasury" },
  influence: { label: "Влияние", icon: "influence" },
  time: { label: "Время", icon: "time" },
  reputation: { label: "Репутация", icon: "reputation" }
};

export const gameState = {
  screen: "title",
  // Что показывается на экране «game»: "intro" — вступление, "play" — обычная игра,
  // "final" — финальная карточка после поражения.
  phase: "play",
  stats: {
    treasury: START_VALUE,
    influence: START_VALUE,
    time: START_VALUE,
    reputation: START_VALUE
  },
  cards: [],          // обычная колода (data/cards.json)
  specialCards: [],   // карточки цепочек (data/chains/*.json)
  cardsById: {},
  eventsById: {},
  intro: [],          // карточки вступления (data/intro.json)
  introById: {},
  introNext: null,    // куда ведёт выбранный ответ вступления     // мероприятия (data/events/*.json)
  world: createWorld(),
  deck: [],
  deckIndex: 0,
  currentCard: null,
  accepted: 0,
  best: 0,
  isAnimating: false,
  pendingGameOver: false,
  lastEffects: null,
  // { stat, kind }, где kind — "low" (дошло до 0) или "high" (дошло до 10)
  gameOverReason: null,
  // Состояние движения карточки (используется только render.js)
  cardDrag: { x: 0, y: 0, rotation: 0 },
  cardExitDirection: null,
  cardEntryDirection: null
};
