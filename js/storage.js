const BEST_KEY = "paskevich-best-v1";

export function getBest() {
  try {
    return Number.parseInt(localStorage.getItem(BEST_KEY) ?? "0", 10) || 0;
  } catch {
    return 0;
  }
}

export function setBest(value) {
  try {
    localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Игра остаётся доступной, даже если хранилище браузера отключено.
  }
}
