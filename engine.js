"use strict";

/*
 * engine.js — Stockfish in a worker, behind one small door.
 *
 *   Engine.look(fen, { depth, ms, lines, only, rank, tag, live })  -> Promise<look | null>
 *       look = { fen, depth, lines: [{ cp, mate, pv: ["e2e4", ...] }, ...] }, best line first
 *       cp    centipawns for the side to move; a mate counts as +-(10000 - moves to mate)
 *       mate  moves to mate (negative: you are the one being mated), or null
 *       only  a list of moves to consider ("how good is this one?")
 *       rank  2 someone is waiting | 1 soon | 0 in the background
 *       live  called with the answer so far, each time the engine has seen one move further
 *   Engine.drop(tag)     forget everything asked under this tag; those promises give null
 *   Engine.warm()        start loading, so that the first answer comes at once
 *   Engine.can           false where it cannot run: opened as a file, or before iOS 16.4
 *
 * The last answers are kept, so asking the same thing again costs nothing.
 * The engine is the small single-threaded build in lib/ (1.8 MB). It is fetched the first time
 * someone needs it and kept by sw.js. A look that cannot be answered gives null, never an error,
 * so a page without an engine only loses what the engine would have said.
 */
(function () {
  const FILE = "lib/stockfish-19.js", CORE = "lib/stockfish-19.wasm";
  const SIMD = [0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11];
  const SILENCE = 15000;                // ms without a word from a searching engine: it has died

  const can = (function () {            // really build the tiny module: it throws where that is too old, or not allowed
    try {
      return typeof Worker === "function" && location.protocol !== "file:" && !!new WebAssembly.Module(new Uint8Array(SIMD));
    } catch (e) { return false; }
  })();

  let worker = null, ready = false, loading = false, falls = 0;
  let job = null;                       // the one being searched
  let queue = [];                       // the rest, in the order they will be taken
  let linesNow = 1, heard = 0;
  const known = new Map();              // the last answers, by question
  function question(fen, o) { return [fen, o.depth || 14, o.lines || 1, o.only || ""].join("|"); }
  function tell(j, answer) { j.asks.splice(0).forEach(function (a) { a.done(answer); }); }

  function start() {
    if (worker || loading || !can || falls > 2) return;
    loading = true;                     // the worker says nothing when its file is missing, so look for it first
    fetch(CORE).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.arrayBuffer();
    }).then(function () {
      loading = ready = false;
      linesNow = 1;
      heard = Date.now();
      worker = new Worker(FILE);
      worker.onmessage = function (e) { heard = Date.now(); hear(String(e.data)); };
      worker.onerror = function (e) { if (e.preventDefault) e.preventDefault(); fell(); };
      worker.postMessage("uci");
    }).catch(function () { loading = false; giveUp(); });                 // no network yet: the next look tries again
  }

  function giveUp() { queue.splice(0).forEach(function (j) { tell(j, null); }); }

  function fell() {                     // it crashed: start again with what was asked, a few times
    if (worker) { worker.onmessage = worker.onerror = null; worker.terminate(); }
    worker = null;
    ready = false;
    falls++;
    if (job && !job.dropped) back(job);
    job = null;
    if (falls > 2) giveUp(); else if (queue.length) setTimeout(start, 400 * falls);
  }

  function put(j, first) {              // by rank; a job that had to step aside goes first among its equals
    let at = queue.findIndex(function (q) { return first ? q.rank <= j.rank : q.rank < j.rank; });
    if (at < 0) at = queue.length;
    queue.splice(at, 0, j);
  }
  function back(j) { j.again = false; put(j, true); }

  document.addEventListener("visibilitychange", function () { heard = Date.now(); });
  setInterval(function () {             // a phone may take the memory back without telling anyone
    if (worker && !document.hidden && (job || !ready) && Date.now() - heard > SILENCE) fell();
  }, 2000);

  function hear(line) {
    if (line === "uciok") { worker.postMessage("isready"); return; }
    if (line === "readyok") { ready = true; next(); return; }
    if (!job) return;
    if (line.startsWith("info ")) { note(line); return; }
    if (!line.startsWith("bestmove")) return;
    const j = job;
    job = null;
    falls = 0;
    if (j.dropped) { /* nobody is waiting any more */ }
    else if (j.again) back(j);
    else {
      const lines = j.lines.filter(Boolean);
      if (!lines.length) lines.push({ cp: 0, mate: null, pv: [] });       // no legal move
      const answer = { fen: j.fen, depth: j.depth, lines: lines };
      known.set(j.q, answer);
      if (known.size > 150) known.delete(known.keys().next().value);
      tell(j, answer);
    }
    next();
  }

  const INFO = /^info depth (\d+) .*?\bmultipv (\d+) score (cp|mate) (-?\d+)( (?:lower|upper)bound)?.*? pv (.+)$/;
  function note(line) {
    const m = INFO.exec(line);
    if (!m || m[5]) return;
    const n = +m[4], mate = m[3] === "mate" ? n : null;
    job.depth = +m[1];
    job.lines[m[2] - 1] = { cp: mate === null ? n : n > 0 ? 10000 - n : -10000 - n, mate: mate, pv: m[6].trim().split(" ") };
    if (m[2] === "1" && !job.dropped) {
      job.asks.forEach(function (a) { if (a.live) a.live({ fen: job.fen, depth: job.depth, lines: job.lines.slice(0, 1) }); });
    }
  }

  function next() {
    if (!ready || job || !queue.length) return;
    job = queue.shift();
    job.lines = [];
    job.depth = 0;
    const o = job.o, lines = o.lines || 1;
    if (lines !== linesNow) { worker.postMessage("setoption name MultiPV value " + lines); linesNow = lines; }
    worker.postMessage("position fen " + job.fen);
    worker.postMessage("go depth " + (o.depth || 14) + (o.ms ? " movetime " + o.ms : "") + (o.only ? " searchmoves " + o.only.join(" ") : ""));
  }

  function look(fen, o) {
    o = o || {};
    const q = question(fen, o), rank = o.rank === undefined ? 2 : o.rank;
    if (known.has(q)) return Promise.resolve(known.get(q));
    if (!can || falls > 2) return Promise.resolve(null);
    return new Promise(function (done) {
      const same = function (x) { return x.q === q && !x.dropped; };
      let j = job && same(job) ? job : queue.find(same);
      if (!j) {
        j = { q: q, fen: fen, o: o, rank: rank, asks: [] };
        put(j);
      } else if (rank > j.rank) {
        j.rank = rank;
        if (j !== job) { queue.splice(queue.indexOf(j), 1); put(j); }
      }
      j.asks.push({ tag: o.tag, done: done, live: o.live });
      if (job && job !== j && job.rank < j.rank && !job.again && !job.dropped) {       // step aside, and start over afterwards
        job.again = true;
        worker.postMessage("stop");
      }
      start();
      next();
    });
  }

  function drop(tag) {
    const left = function (j) {         // is anyone else still asking?
      j.asks = j.asks.filter(function (a) { if (a.tag === tag) a.done(null); return a.tag !== tag; });
      return j.asks.length > 0;
    };
    queue = queue.filter(left);
    if (job && !job.dropped && !left(job)) {
      job.dropped = true;
      worker.postMessage("stop");
    }
  }

  window.Engine = { can: can, look: look, drop: drop, warm: start };
})();
