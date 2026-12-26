/* Chess Trainer — service worker.
   Network first for every file, so a push shows up the next time the app is opened. The cache is
   for when there is no network, or one so slow that the copy from last time is the better answer.

   A new release: raise V here and every "?v=" in index.html to the same number. That way a phone
   never runs new code with an old stylesheet, or the other way round.

   The engine is the exception: it is large and never changes under its name, so it is fetched once
   and kept from release to release. */
"use strict";

const V = "?v=3";
const CACHE = "trainer-v3";
const ENGINE = "trainer-engine-19";
const PATIENCE = 3500;                  // ms before the saved copy steps in

const SHELL = ["./", "lib/schibsted-grotesk.woff2", "lib/figurine.woff2"].concat([
  "manifest.webmanifest", "style.css",
  "lib/chess.js", "lib/pieces.js",
  "storage.js", "lines.js", "line-evals.js", "puzzles.js", "my-mistakes.js", "blunder-drills.js", "model-games.js",
  "norsk.js", "board.js", "engine.js", "coach.js", "games.js", "app.js", "play.js",
  "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/apple-touch-icon.png",
].map(function (f) { return f + V; }));
const PARTS = ["lib/stockfish-19.js", "lib/stockfish-19.wasm"];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return c.addAll(SHELL.map(function (u) { return new Request(u, { cache: "reload" }); }));
  }).then(function () { return self.skipWaiting(); }));
  e.waitUntil(caches.open(ENGINE).then(async function (c) {
    if ((await c.keys()).length < PARTS.length) await c.addAll(PARTS);
  }).catch(function () { /* it comes the first time it is needed instead */ }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    const old = keys.filter(function (k) { return /^trainer-/.test(k) && k !== CACHE && k !== ENGINE; });       // ours only
    return Promise.all(old.map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (e) {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  e.respondWith(/\/lib\/stockfish-/.test(url.pathname) ? engine(e.request) : answer(e.request));
});

async function engine(request) {
  const cache = await caches.open(ENGINE), saved = await cache.match(request, { ignoreSearch: true });
  if (saved) return saved;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone());
  return res;
}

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
