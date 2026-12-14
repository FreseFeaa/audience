// Фоновая музыка. Модуль создаётся один раз и не зависит от перерисовки интерфейса.
const SETTINGS_KEY = "paskevich-audio-settings-v1";
const DEFAULT_VOLUME = 0.2;
const TRACKS = [
  "./audio/music/medieval-kings-feast.mp3",
  "./audio/music/medieval-rejoicing.mp3",
  "./audio/music/medieval-theme-maarten-schellekens.mp3"
];

let volume = loadVolume();
let initialized = false;
let started = false;
let attempting = false;
let timer = null;
let bag = [];
let unavailable = new Set();
const audio = new Audio();
audio.preload = "none";
audio.volume = volume;
audio.muted = volume === 0;

function loadVolume() {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY));
    const value = saved && typeof saved.volume === "number" ? saved.volume : DEFAULT_VOLUME;
    return Math.max(0, Math.min(1, value));
  } catch {
    return DEFAULT_VOLUME;
  }
}

function saveVolume() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ volume }));
  } catch {
    // Музыка остаётся доступной и без localStorage.
  }
}

export function getMusicVolume() {
  return volume;
}

export function setMusicVolume(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return volume;
  volume = Math.max(0, Math.min(1, numeric));
  audio.volume = volume;
  audio.muted = volume === 0;
  saveVolume();
  return volume;
}

function shuffledTracks() {
  const list = TRACKS.filter(track => !unavailable.has(track));
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function scheduleNext() {
  window.clearTimeout(timer);
  timer = window.setTimeout(playNext, 2000);
}

function handleTrackError() {
  unavailable.add(audio.dataset.track || audio.src);
  audio.pause();
  audio.removeAttribute("src");
  attempting = false;
  scheduleNext();
}

async function playNext() {
  if (!started || attempting || volume === 0) return;
  if (!bag.length) bag = shuffledTracks();
  if (!bag.length) return; // Все файлы отсутствуют или недоступны.

  const track = bag.shift();
  audio.dataset.track = track;
  audio.src = track;
  attempting = true;

  try {
    await audio.play();
    attempting = false;
  } catch (error) {
    attempting = false;
    // Ограничения autoplay не обходим: ждём следующего действия пользователя.
    if (error?.name === "NotAllowedError") {
      started = false;
      return;
    }
    unavailable.add(track);
    audio.removeAttribute("src");
    scheduleNext();
  }
}

function onEnded() {
  attempting = false;
  scheduleNext();
}

function beginAfterGesture() {
  if (started || volume === 0) return;
  started = true;
  playNext();
}

export function initializeAudio() {
  if (initialized) return;
  initialized = true;

  audio.addEventListener("ended", onEnded);
  audio.addEventListener("error", handleTrackError);

  // Первый реальный жест пользователя — разрешённая браузером точка запуска.
  document.addEventListener("pointerdown", beginAfterGesture, { passive: true });
  document.addEventListener("keydown", beginAfterGesture);
  document.addEventListener("click", beginAfterGesture);
}
