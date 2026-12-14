import { gameState, STAT_MAX, STAT_META } from "./state.js";
import { APP_VERSION } from "./version.js";
import { getEffectPresentation } from "./effects.js";

const ICONS = {
  treasury: {
    outline: '<path d="M5 8h14v11H5z"/><path d="M4 8 6 4h12l2 4z"/><path d="M9 12h6v3H9z"/>',
    fill: '<path d="M5 8h14v11H5z"/><path d="M4 8 6 4h12l2 4z"/><path d="M9 12h6v3H9z"/>'
  },
  influence: {
    outline: '<circle cx="8" cy="7" r="3"/><circle cx="16" cy="7" r="3"/><path d="M2.8 19c.4-3.5 2.1-5.3 5.2-5.3s4.8 1.8 5.2 5.3z"/><path d="M10.8 19c.4-3.5 2.1-5.3 5.2-5.3s4.8 1.8 5.2 5.3z"/>',
    fill: '<circle cx="8" cy="7" r="3"/><circle cx="16" cy="7" r="3"/><path d="M2.8 19c.4-3.5 2.1-5.3 5.2-5.3s4.8 1.8 5.2 5.3z"/><path d="M10.8 19c.4-3.5 2.1-5.3 5.2-5.3s4.8 1.8 5.2 5.3z"/>'
  },
  time: {
    outline: '<circle cx="12" cy="12" r="9"/><path d="M12 5.8v6.5l4.1 2.4"/>',
    fill: '<circle cx="12" cy="12" r="9"/><path d="M12 5.8v6.5l4.1 2.4" fill="none" stroke="var(--night)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'
  },
  reputation: {
    outline: '<path d="m12 2.2 2.9 6 6.6 1-4.8 4.7 1.1 6.6-5.8-3.1-5.8 3.1 1.1-6.6-4.8-4.7 6.6-1z"/>',
    fill: '<path d="m12 2.2 2.9 6 6.6 1-4.8 4.7 1.1 6.6-5.8-3.1-5.8 3.1 1.1-6.6-4.8-4.7 6.6-1z"/>'
  }
};

// Границы силуэта каждой иконки внутри viewBox 24×24 (вместе с обводкой заливки).
// Уровень ресурса считается по высоте самого силуэта, а не всей рамки иконки —
// иначе при значениях 1–2 заливка оказывается ниже силуэта и её не видно.
const ICON_BOUNDS = {
  treasury: { top: 3.5, bottom: 19.5 },
  influence: { top: 3.5, bottom: 19.5 },
  time: { top: 2.5, bottom: 21.5 },
  reputation: { top: 1.7, bottom: 21 }
};

// Возвращает верхнюю границу обрезки (в % от рамки иконки) для уровня 0–10.
function clipTop(stat, level) {
  const { top, bottom } = ICON_BOUNDS[stat];
  const topPercent = (top / 24) * 100;
  const bottomPercent = (bottom / 24) * 100;
  const ratio = level / STAT_MAX;
  return `${(topPercent + (bottomPercent - topPercent) * (1 - ratio)).toFixed(2)}%`;
}

function iconSvg(name, mode) {
  const isFill = mode === "fill";

  return `
    <svg
      class="resource-svg ${isFill ? "resource-svg-fill" : "resource-svg-outline"}"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      ${ICONS[name][mode]}
    </svg>`;
}

function markerMarkup(side, token) {
  if (!token) return "";

  const size = token.startsWith("big") ? "large" : "small";

  return `
    <span
      class="effect-marker marker-${side} ${size}"
      aria-hidden="true"
    ></span>`;
}

function resourceMarkup(stat, value, change, leftToken, rightToken) {
  const meta = STAT_META[stat];
  const presentation = getEffectPresentation(change);

  const classes = ["resource"];

  if (presentation) {
    classes.push(
    "resource-animating",
    `changed-${presentation.direction}`,
    `flash-${presentation.direction}`
  );
  }

  const clip = clipTop(meta.icon, value);

  const from = change
    ? clipTop(meta.icon, change.before)
    : clip;

  const to = change
    ? clipTop(meta.icon, change.after)
    : clip;

  const changeColor =
    presentation?.direction === "positive"
      ? "var(--green)"
      : "var(--red)";

  const flash = presentation
    ? `${presentation.symbol}${presentation.intensity === "big" ? presentation.symbol : ""}`
    : "";

  return `
    <div
      class="${classes.join(" ")}"
      style="
        --clip:${clip};
        --clip-from:${from};
        --clip-to:${to};
        --change-color:${changeColor};
      "
      data-preview-left="${leftToken ? (leftToken.startsWith("big") ? "large" : "small") : ""}"
      data-preview-right="${rightToken ? (rightToken.startsWith("big") ? "large" : "small") : ""}"
    >

      <div class="resource-icon">

        <span class="icon-base">
          ${iconSvg(meta.icon, "outline")}
        </span>

        <span class="icon-fill">
          ${iconSvg(meta.icon, "fill")}
        </span>

        ${markerMarkup("left", leftToken)}
        ${markerMarkup("right", rightToken)}

      </div>

      <span class="resource-flash">${flash}</span>

      <span class="resource-label">${meta.label}</span>

    </div>`;
}

function versionMarkup() {
  return `<div class="app-version">PASKEVICH GAME · v${escapeHtml(APP_VERSION)}</div>`;
}

function settingsMarkup(settings = {}) {
  const volume = Math.round((settings.volume ?? 0.7) * 100);
  const open = Boolean(settings.open);
  return `
    <div class="audio-controls">
      <button
        class="audio-settings-button"
        type="button"
        data-audio-settings
        aria-label="Настройки музыки"
        aria-expanded="${open}"
        aria-controls="audio-settings-panel"
      >&#9881;</button>
      ${open ? `
        <section class="audio-settings-panel" id="audio-settings-panel" aria-label="Настройки">
          <label for="music-volume">Громкость музыки</label>
          <div class="audio-volume-row">
            <input id="music-volume" type="range" min="0" max="100" step="1" value="${volume}" data-music-volume>
            <output for="music-volume" data-volume-value>${volume}%</output>
          </div>
        </section>` : ""}
    </div>`;
}

function titleMarkup(settings) {
  return `
    <section class="screen title-screen">
      ${settingsMarkup(settings)}

      <div class="eyebrow">
        История одной аудиенции
      </div>

      <div class="title-ornament"></div>

      <h1>Ирина<br>Паскевич</h1>

      <div class="subtitle">
        Княгиня. Покровительница. Судья.
      </div>

      <p class="title-copy">
        Просители ждут за дверью.
        Каждое решение имеет цену.
        Сможете ли вы удержать равновесие?
      </p>

      <button class="primary-btn" data-action="start">
        Начать аудиенцию
      </button>

      <p class="small-note">
        ОДНО РЕШЕНИЕ ЗА ДРУГИМ
      </p>

      ${versionMarkup()}

    </section>`;
}

function gameMarkup(settings) {
  const card = gameState.currentCard;

  const resources = Object.keys(STAT_META)
    .map(stat => resourceMarkup(
      stat,
      gameState.stats[stat],
      gameState.lastEffects?.[stat],
      card.left.effects?.[stat],
      card.right.effects?.[stat]
    ))
    .join("");

  // Карточки мероприятия: подпись вместо «Перед вами» и лёгкий оттенок рамки.
  const eventInfo = card.event ? gameState.eventsById[card.event] : null;

  // Вступление и финальная карточка рисуются на тех же карточках, но с другой подписью.
  const isIntro = gameState.phase === "intro";
  const isFinal = gameState.phase === "final";

  const counter = isIntro ? "Вступление" : isFinal ? "Итоги" : `Проситель № ${gameState.accepted + 1}`;
  const kicker = isFinal ? "Конец правления" : isIntro ? "Вступление" : eventInfo ? eventInfo.title : "Перед вами";
  const hint = isFinal ? "ПОТЯНИТЕ КАРТОЧКУ, ЧТОБЫ НАЧАТЬ НОВУЮ ПАРТИЮ"
    : "ПОТЯНИТЕ КАРТОЧКУ ВЛЕВО ИЛИ ВПРАВО";
  const bottom = isFinal ? "Свайпните, чтобы начать новую партию" : "Аудиенция княгини";

  const record = isFinal ? `
          <p class="final-record">
            Принято решений: ${gameState.accepted}<br>
            Лучший результат: ${gameState.best}
          </p>` : "";

  const portrait = isFinal
    ? `<div class="portrait-placeholder final-mark">✦</div>`
    : card.portrait
    ? `
      <img
        class="portrait"
        src="${escapeAttribute(card.portrait)}"
        alt="Портрет: ${escapeAttribute(card.speaker)}"
        loading="eager"
        decoding="async"
        fetchpriority="high"
        draggable="false"
      >
    `
    : `
      <div class="portrait-placeholder">
        ${escapeHtml((card.speaker || "?").trim().charAt(0))}
      </div>
    `;

  const drag = gameState.cardDrag ?? {
    x: 0,
    y: 0,
    rotation: 0
  };

  const cardStyle = `
    --drag-x:${drag.x}px;
    --drag-y:${drag.y}px;
    --drag-rotation:${drag.rotation}deg
  `;

  const cardMotionClass = gameState.cardExitDirection
    ? `card-exit-${gameState.cardExitDirection}`
    : gameState.cardEntryDirection
      ? `card-enter-${gameState.cardEntryDirection}`
      : "";

  return `
    <section class="screen game-screen">
      ${settingsMarkup(settings)}

      <header class="game-top">

        <div class="game-brand">
          Аудиенция
        </div>

        <div class="counter">
          ${counter}
        </div>

      </header>

      <div class="resources" aria-label="Состояние княгини">
        ${resources}
      </div>

      <div class="card-frame${eventInfo ? " event-frame" : ""}${isFinal ? " final-frame" : ""}">

        <article
          class="petition-card ${cardMotionClass}"
          data-card
          style="${cardStyle}"
        >

          <div class="portrait-wrap">
            ${portrait}
          </div>

          <div class="card-kicker${eventInfo && !isIntro && !isFinal ? " card-kicker-event" : ""}">
            ${escapeHtml(kicker)}
          </div>

          <h2 class="speaker">
            ${escapeHtml(card.speaker)}
          </h2>

          <p class="petition-text">
            ${escapeHtml(card.text)}
          </p>
          ${record}

          <div class="card-bottom">
            ${bottom}
          </div>

        </article>

      </div>

      <div class="choices">

        <button
          class="choice-btn"
          data-action="left"
          ${gameState.isAnimating ? "disabled" : ""}
        >
          ${escapeHtml(card.left.label)}
        </button>

        <button
          class="choice-btn"
          data-action="right"
          ${gameState.isAnimating ? "disabled" : ""}
        >
          ${escapeHtml(card.right.label)}
        </button>

      </div>

      <div class="choice-hint">
        ${hint}
      </div>

      ${versionMarkup()}

    </section>`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function escapeAttribute(value) {
  return escapeHtml(value);
}

export function render(root, settings = {}) {
  root.classList.remove(
    "preview-left",
    "preview-right",
    "dragging",
    "drag-ready"
  );

  if (gameState.screen === "title") {
    root.innerHTML = titleMarkup(settings);
  } else {
    root.innerHTML = gameMarkup(settings);
  }
}

// Все прямые изменения DOM, связанные с карточкой,
// централизованы здесь.

export function updateCardDrag(
  root,
  x,
  y,
  rotation,
  side = null,
  ready = false
) {
  const card = root.querySelector("[data-card]");

  if (!card) return;

  card.style.setProperty("--drag-x", `${x}px`);
  card.style.setProperty("--drag-y", `${y}px`);
  card.style.setProperty("--drag-rotation", `${rotation}deg`);

  root.classList.toggle("dragging", true);
  root.classList.toggle("drag-ready", Boolean(ready));

  root.classList.remove("preview-left", "preview-right");

  if (side) {
    root.classList.add(`preview-${side}`);
  }
}

export function resetCardDrag(root) {
  const card = root.querySelector("[data-card]");

  if (!card) return;

  card.style.setProperty("--drag-x", "0px");
  card.style.setProperty("--drag-y", "0px");
  card.style.setProperty("--drag-rotation", "0deg");

  root.classList.remove(
    "dragging",
    "drag-ready",
    "preview-left",
    "preview-right"
  );
}

export function renderError(root, message) {
  root.innerHTML = `
    <div class="error">
      <strong>Не удалось подготовить игру.</strong>
      <br>
      ${escapeHtml(message)}
      <br><br>
      Проверьте, что проект запущен через локальный сервер,
      а файл data/cards.json доступен.
    </div>`;
}