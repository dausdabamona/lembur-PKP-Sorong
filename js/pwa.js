/* Mendaftarkan Service Worker agar aplikasi dapat dipasang di HP (PWA). */
(function () {
  "use strict";
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js").catch(function () { /* diam */ });
    });
  }
})();
