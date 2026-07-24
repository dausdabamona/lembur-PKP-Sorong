/* Service Worker e-Lembur — agar aplikasi bisa dipasang di HP (PWA) + cache
   ringan aset (network-first). Panggilan API (script.google.com) TIDAK
   di-cache (selalu langsung ke jaringan). */
"use strict";

var CACHE = "elembur-v1";
var ASET = [
  "./", "./index.html", "./admin.html", "./rekap.html",
  "./css/style.css",
  "./js/config.js", "./js/util.js", "./js/app.js", "./js/pwa.js",
  "./icons/icon-192.png", "./icons/icon-512.png", "./manifest.webmanifest"
];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return c.addAll(ASET).catch(function () { /* abaikan aset yang gagal */ });
  }));
  self.skipWaiting();
});

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.map(function (k) { if (k !== CACHE) return caches.delete(k); }));
  }));
  self.clients.claim();
});

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  // Hanya tangani aset sesama-origin. API lintas-origin lewat langsung.
  if (url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(req).then(function (res) {
      var salinan = res.clone();
      caches.open(CACHE).then(function (c) { c.put(req, salinan); });
      return res;
    }).catch(function () {
      return caches.match(req).then(function (m) { return m || caches.match("./index.html"); });
    })
  );
});
