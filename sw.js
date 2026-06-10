/* Chess Trainer — service worker.
   Strategy:
     - same-origin (the app + its data files): network-first, cache fallback.
       You always get the freshest pushed version when online, and the app
       still opens offline.
     - cdn.jsdelivr.net (chess.js / cm-chessboard, versioned URLs): cache-first,
       since those URLs are immutable. This is what makes the board work offline.
*/
"use strict";

const CACHE = "trainer-v1";

const SHELL = [
  "./",
  "index.html",
  "style.css",
  "app.js",
  "storage.js",
  "lines.js",
  "puzzles.js",
  "my-mistakes.js",
  "line-evals.js",
  "blunder-drills.js",
  "model-games.js",
  "manifest.webmanifest",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png",
];

self.addEventListener("install", function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (e) {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);

  // CDN libraries: immutable versioned URLs -> cache-first.
  if (url.hostname === "cdn.jsdelivr.net") {
    e.respondWith(
      caches.open(CACHE).then(function (c) {
        return c.match(e.request).then(function (hit) {
          if (hit) return hit;
          return fetch(e.request).then(function (res) {
            if (res && res.ok) c.put(e.request, res.clone());
            return res;
          });
        });
      })
    );
    return;
  }

  // The app itself: network-first so a git push updates the phone next load.
  if (url.origin === self.location.origin) {
    e.respondWith(
      fetch(e.request).then(function (res) {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
        }
        return res;
      }).catch(function () {
        return caches.match(e.request).then(function (hit) {
          return hit || caches.match("index.html");
        });
      })
    );
  }
});
