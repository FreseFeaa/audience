// Service Worker «Аудиенции»: базовая работа без интернета.
//
// Как это работает (кратко):
//  • Пока есть сеть, каждый файл берётся с сервера (с проверкой свежести) и обновляет кеш.
//    Поэтому после публикации новой версии игра обновляется при следующем открытии,
//    а старые JavaScript-файлы не смешиваются с новыми JSON-данными.
//  • Без сети файлы берутся из кеша.
//  • Имя кеша содержит номер версии игры. Номер читается из js/version.js — он записан только
//    там. Когда версия меняется, весь набор файлов скачивается заново, а старые кеши удаляются.
//  • Чужие адреса (например, Google Fonts) не перехватываются: без сети используются
//    резервные шрифты.
//
// Все адреса относительные — файл работает в подкаталоге GitHub Pages.

const CACHE_PREFIX = "audience-";

// Обязательные файлы. Остальные локальные файлы (например, новые цепочки) кешируются
// по мере загрузки; список колоды берётся из data/index.json — см. precacheUrls().
const CORE_FILES = [
  "./",
  "./index.html",
  "./style.css",
  "./manifest.webmanifest",
  "./js/main.js",
  "./js/audio.js",
  "./js/state.js",
  "./js/world.js",
  "./js/data.js",
  "./js/conditions.js",
  "./js/consequences.js",
  "./js/director.js",
  "./js/logic.js",
  "./js/render.js",
  "./js/effects.js",
  "./js/storage.js",
  "./js/version.js",
  "./js/pwa.js",
  "./data/index.json",
  "./img/icons/icon-192.png",
  "./img/icons/icon-512.png",
  "./img/icons/icon-maskable-512.png",
  "./img/icons/apple-touch-icon.png",
  "./img/icons/favicon-32.png",
  "./img/icons/icon.svg"
];

const PORTRAITS = [
  "capital_merchant", "count", "court_lady", "court_official",
  "craftswoman", "doctor", "duchess_widow", "factory_merchant",
  "factory_workers", "gardener", "impoverished_nobleman", "junior_nobleman",
  "master_of_ceremonies", "merchant", "merchant_delegation", "messenger",
  "officer", "peasants", "teacher", "village_elder",
  "widow"
].map(name => `./img/portraits/${name}.webp`);

// Музыка необязательна: отсутствие MP3 не должно мешать установке кеша игры.
const OPTIONAL_FILES = [
  "./audio/music/medieval-kings-feast.mp3",
  "./audio/music/medieval-rejoicing.mp3",
  "./audio/music/medieval-theme-maarten-schellekens.mp3"
];

const url = path => new URL(path, self.registration.scope).href;

async function readVersion() {
  try {
    const response = await fetch(url("./js/version.js"), { cache: "no-store" });
    const match = (await response.text()).match(/APP_VERSION\s*=\s*"([^"]+)"/);
    if (match) return match[1];
  } catch (_) {}
  return null;
}

// Полный список файлов: ядро + портреты + все JSON из data/index.json.
async function precacheUrls() {
  const list = [...CORE_FILES, ...PORTRAITS];
  try {
    const response = await fetch(url("./data/index.json"), { cache: "no-store" });
    const index = await response.json();
    const data = [index.deck, index.intro, ...(index.chains ?? []), ...(index.events ?? [])];
    for (const path of data) if (typeof path === "string") list.push(path);
  } catch (_) {}
  return [...new Set([...list, ...OPTIONAL_FILES])];
}

// Скачивает всё заново и сохраняет в кеш этой версии. Кеш появляется только
// если скачались ВСЕ файлы: так не получится наполовину старый, наполовину новый набор.
async function buildCache(name) {
  const urls = await precacheUrls();
  const responses = await Promise.all(
    urls.map(async path => {
      try {
        const response = await fetch(url(path), { cache: "reload" });
        if (!response.ok) throw new Error(`${path}: ${response.status}`);
        return [path, response];
      } catch (error) {
        if (OPTIONAL_FILES.includes(path)) return null;
        throw error;
      }
    })
  );

  const cache = await caches.open(name);
  await Promise.all(
    responses
      .filter(Boolean)
      .map(([path, response]) => cache.put(url(path), response))
  );
}

async function removeOldCaches(keepName) {
  const names = await caches.keys();
  await Promise.all(
    names
      .filter(name => name.startsWith(CACHE_PREFIX) && name !== keepName)
      .map(name => caches.delete(name))
  );
}

// Проверка актуальности кеша; выполняется при установке и при запуске воркера.
let syncing = null;

function syncCache() {
  if (!syncing) {
    syncing = (async () => {
      const version = await readVersion();
      if (!version) return null; // нет сети — работаем с тем, что есть
      const name = CACHE_PREFIX + version;
      if (!(await caches.has(name))) {
        await buildCache(name);
        await removeOldCaches(name);
      }
      return name;
    })().catch(error => {
      console.warn("Кеш не обновлён:", error);
      return null;
    });
  }
  return syncing;
}

self.addEventListener("install", event => {
  event.waitUntil(syncCache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(syncCache().then(() => self.clients.claim()));
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const target = new URL(request.url);
  if (target.origin !== self.location.origin) return; // внешние ресурсы — как обычно

  // При каждом открытии страницы заново сверяем версию игры: так публикация новой версии
  // подхватывается даже если воркер ещё не успел «уснуть».
  if (request.mode === "navigate") syncing = null;

  event.respondWith(handle(request, event));
});

async function handle(request, event) {
  const target = new URL(request.url);
  const isPortrait = target.pathname.includes("/img/portraits/") && /\.webp$/i.test(target.pathname);

  // Портреты уже входят в обязательный precache. Для них используем Cache First:
  // при повторном показе карточки не ждём сетевой ответ, а сразу отдаём локальную копию.
  // Если портрета ещё нет в кеше (например, первая загрузка или новый файл), скачиваем его
  // и сохраняем в кеш текущей версии.
  if (isPortrait) {
    const cached = await caches.match(request, { ignoreSearch: true });
    if (cached) return cached;

    const response = await fetch(request);
    if (response.ok) {
      const names = await caches.keys();
      const activeCacheName = names.find(name => name.startsWith(CACHE_PREFIX));
      if (activeCacheName) {
        await (await caches.open(activeCacheName)).put(request, response.clone());
      }
    }
    return response;
  }

  // Для остальных ресурсов сохраняем прежнюю стратегию Network First:
  // онлайн игрок получает актуальные файлы, офлайн — кешированную копию.
  try {
    const fresh = await fetch(request, { cache: "no-cache" });

    if (fresh.ok) {
      event.waitUntil(
        (async () => {
          const name = await syncCache();
          if (name) await (await caches.open(name)).put(request, fresh.clone());
        })()
      );
    }
    return fresh;
  } catch (_) {
    const cached = await caches.match(request, { ignoreSearch: true });
    if (cached) return cached;

    if (request.mode === "navigate") {
      const page = await caches.match(url("./index.html"));
      if (page) return page;
    }
    throw _;
  }
}
