/* Chess Trainer — service worker.
   Network first for every file, so a push shows up the next time the app is opened. The cache is
   for when there is no network, or one so slow that the copy from last time is the better answer.

   A new release: raise V here and every "?v=" in index.html to the same number. That way a phone
   never runs new code with an old stylesheet, or the other way round. */
"use strict";

const V = "?v=2";
const CACHE = "trainer-v2";
const PATIENCE = 3500;                  // ms before the saved copy steps in

const SHELL = ["./", "lib/schibsted-grotesk.woff2", "lib/figurine.woff2"].concat([
  "manifest.webmanifest", "style.css",
  "lib/chess.js", "lib/pieces.js",
  "storage.js", "lines.js", "line-evals.js", "puzzles.js", "my-mistakes.js", "blunder-drills.js", "model-games.js",
  "norsk.js", "board.js", "app.js",
  "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/apple-touch-icon.png",
].map(function (f) { return f + V; }));

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return c.addAll(SHELL.map(function (u) { return new Request(u, { cache: "reload" }); }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (e) {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(answer(e.request));
});

async function answer(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request);
  const network = fetch(request.url, { cache: "no-cache" }).then(function (res) {
    if (res.ok) cache.put(request, res.clone());
    return res;
  });
  try {
    if (!saved) return await network;
    return await Promise.race([network, new Promise(function (r) { setTimeout(r, PATIENCE, saved); })]);
  } catch (err) {                       // offline
    return saved || await cache.match(request, { ignoreSearch: true }) ||
      (request.mode === "navigate" ? await cache.match("./") : null) || Response.error();
  }
}
