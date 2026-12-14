import { gameState } from "./state.js";
import {
  initializeAudio,
  getMusicVolume,
  setMusicVolume
} from "./audio.js";

import { loadGameData } from "./data.js";

import {
  initializeGame,
  startGame,
  applyChoice,
  finishChoice
} from "./logic.js";

import {
  render,
  renderError,
  updateCardDrag,
  resetCardDrag
} from "./render.js";

const root = document.getElementById("app");

const EXIT_DURATION = 420;
const SWIPE_DISTANCE = 112;
const SWIPE_RATIO = 0.28;

let choiceTimer = null;
let entryTimer = null;
let pointer = null;
let audioSettingsOpen = false;

function draw() {
  render(root, {
    volume: getMusicVolume(),
    open: audioSettingsOpen
  });
}

function clearTimers() {
  window.clearTimeout(choiceTimer);
  window.clearTimeout(entryTimer);
}

function handleChoice(
  side,
  drag = {
    x: 0,
    y: 0,
    rotation: 0
  }
) {
  const result = applyChoice(side);

  if (!result) return;

  // Решение принято — любое незавершённое перетаскивание больше не нужно
  // (например, если нажали стрелку на клавиатуре, пока карточка была в руке).
  pointer = null;

  clearTimers();

  gameState.cardExitDirection = side;
  gameState.cardEntryDirection = null;
  gameState.cardDrag = drag;

  draw();

  choiceTimer = window.setTimeout(() => {

    finishChoice();

    gameState.cardExitDirection = null;

    gameState.cardDrag = {
      x: 0,
      y: 0,
      rotation: 0
    };

    if (gameState.screen === "game") {
      gameState.cardEntryDirection =
        side === "left" ? "right" : "left";
    } else {
      gameState.cardEntryDirection = null;
    }

    draw();

    entryTimer = window.setTimeout(() => {
      gameState.cardEntryDirection = null;
    }, 280);

  }, EXIT_DURATION);
}

function handleAction(action) {

  if (action === "start") {

    clearTimers();

    startGame();

    gameState.cardDrag = {
      x: 0,
      y: 0,
      rotation: 0
    };

    gameState.cardExitDirection = null;
    gameState.cardEntryDirection = null;

    draw();

  } else if (action === "left" || action === "right") {

    handleChoice(action);

  }
}

// Обработка кнопок.

root.addEventListener("click", event => {

  const settingsButton = event.target.closest?.("[data-audio-settings]");
  if (settingsButton) {
    audioSettingsOpen = !audioSettingsOpen;
    draw();
    return;
  }

  if (
    audioSettingsOpen &&
    !event.target.closest?.(".audio-controls")
  ) {
    audioSettingsOpen = false;
    draw();
    return;
  }

  const button = event.target.closest?.("[data-action]");

  if (
    button &&
    root.contains(button) &&
    !button.disabled
  ) {
    handleAction(button.dataset.action);
  }

});

root.addEventListener("input", event => {
  const slider = event.target.closest?.("[data-music-volume]");
  if (!slider) return;

  const value = setMusicVolume(Number(slider.value) / 100);
  const output = root.querySelector("[data-volume-value]");
  if (output) output.value = `${Math.round(value * 100)}%`;
});

// Предпросмотр изменений ресурсов при наведении.

function showPreview(side) {

  root.classList.remove(
    "preview-left",
    "preview-right"
  );

  if (side) {
    root.classList.add(`preview-${side}`);
  }

}

root.addEventListener("pointerover", event => {

  const button = event.target.closest?.(
    '[data-action="left"], [data-action="right"]'
  );

  if (button && !button.disabled) {
    showPreview(button.dataset.action);
  }

});

root.addEventListener("pointerout", event => {

  const from = event.target.closest?.(
    '[data-action="left"], [data-action="right"]'
  );

  const to = event.relatedTarget?.closest?.(
    '[data-action="left"], [data-action="right"]'
  );

  if (from && (!to || to !== from)) {
    showPreview(
      to && !to.disabled
        ? to.dataset.action
        : null
    );
  }

});

root.addEventListener("focusin", event => {

  const button = event.target.closest?.(
    '[data-action="left"], [data-action="right"]'
  );

  if (button && !button.disabled) {
    showPreview(button.dataset.action);
  }

});

root.addEventListener("focusout", event => {

  if (
    event.target.matches?.(
      '[data-action="left"], [data-action="right"]'
    )
  ) {
    showPreview(null);
  }

});

// ============================================
// ФИЗИЧЕСКОЕ ПЕРЕТАСКИВАНИЕ КАРТОЧКИ
// ============================================

root.addEventListener("pointerdown", event => {

  const card = event.target.closest?.("[data-card]");

  if (
    !card ||
    gameState.screen !== "game" ||
    gameState.isAnimating
  ) {
    return;
  }

  if (
    event.pointerType === "mouse" &&
    event.button !== 0
  ) {
    return;
  }

  // Второй палец или параллельное касание не должны перехватывать карточку.
  if (!event.isPrimary || pointer) return;

  pointer = {
    id: event.pointerId,

    startX: event.clientX,
    startY: event.clientY,

    x: 0,
    y: 0,

    width: card.getBoundingClientRect().width,

    target: card
  };

  try {
    card.setPointerCapture(event.pointerId);
  } catch (_) {}


  event.preventDefault();

});

// Долгое нажатие на карточку не должно открывать системное меню браузера.
root.addEventListener("contextmenu", event => {
  if (event.target.closest?.("[data-card]")) event.preventDefault();
});

// Движение карточки вслед за курсором или пальцем.

root.addEventListener("pointermove", event => {

  if (
    !pointer ||
    event.pointerId !== pointer.id
  ) {
    return;
  }

  const dx = event.clientX - pointer.startX;
  const dy = event.clientY - pointer.startY;

  pointer.x = dx;

  // Небольшое вертикальное смещение.
  pointer.y = Math.max(
    -24,
    Math.min(24, dy * 0.22)
  );

  // Наклон зависит от горизонтального смещения.
  const rotation = Math.max(
    -14,
    Math.min(14, dx * 0.075)
  );

  // Порог фиксации решения.
  const threshold = Math.max(
    SWIPE_DISTANCE,
    pointer.width * SWIPE_RATIO
  );

  const side =
    dx < 0 ? "left" :
    dx > 0 ? "right" :
    null;

  const ready = Math.abs(dx) >= threshold;

  updateCardDrag(
    root,
    dx,
    pointer.y,
    rotation,
    side,
    ready
  );

  event.preventDefault();

});

// Отпускание карточки.

function finishPointer(event, cancelled = false) {

  if (
    !pointer ||
    (event && event.pointerId !== pointer.id)
  ) {
    return;
  }

  const current = pointer;

  pointer = null;

  const threshold = Math.max(
    SWIPE_DISTANCE,
    current.width * SWIPE_RATIO
  );

  const shouldCommit =
    !cancelled &&
    Math.abs(current.x) >= threshold;

  if (shouldCommit) {

    const side =
      current.x < 0 ? "left" : "right";

    const rotation = Math.max(
      -14,
      Math.min(14, current.x * 0.075)
    );

    handleChoice(side, {
      x: current.x,
      y: current.y,
      rotation
    });

  } else {

    // Если порог не пройден —
    // карточка возвращается на место.

    resetCardDrag(root);

    showPreview(null);

  }

}

root.addEventListener("pointerup", event => {
  finishPointer(event, false);
});

root.addEventListener("pointercancel", event => {
  finishPointer(event, true);
});

root.addEventListener("lostpointercapture", event => {

  if (
    pointer &&
    event.pointerId === pointer.id
  ) {
    finishPointer(event, true);
  }

});

// ============================================
// УПРАВЛЕНИЕ С КЛАВИАТУРЫ
// ============================================

document.addEventListener("keydown", event => {

  if (event.key === "Escape" && audioSettingsOpen) {
    audioSettingsOpen = false;
    draw();
    return;
  }

  if (
    event.target.matches?.("input, textarea, select") ||
    gameState.screen !== "game" ||
    gameState.isAnimating ||
    event.repeat
  ) {
    return;
  }

  if (event.key === "ArrowLeft") {

    event.preventDefault();

    handleChoice("left");

  } else if (event.key === "ArrowRight") {

    event.preventDefault();

    handleChoice("right");

  }

});

// ============================================
// ЗАПУСК
// ============================================

async function boot() {

  initializeAudio();

  try {

    const data = await loadGameData();

    initializeGame(data);

    gameState.cardDrag = {
      x: 0,
      y: 0,
      rotation: 0
    };

    draw();

  } catch (error) {

    renderError(
      root,
      error.message || String(error)
    );

  }

}

boot();