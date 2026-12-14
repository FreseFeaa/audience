// PWA-слой: только регистрация Service Worker. С игровой логикой не связан.
// Адрес относительный, поэтому работает и в корне домена, и в подкаталоге GitHub Pages
// (https://имя.github.io/paskevich-game/).

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js", { scope: "./" })
      .catch(error => console.warn("Service Worker не зарегистрирован:", error));
  });
}
