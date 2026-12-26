"use strict";

/*
 * app.js — the screens and the trainer.
 *
 * Four places (I dag, Tren, Spill, Fremgang) plus the trainer they all lead to. Everything under
 * Spill is in play.js, which gets its tools from window.App below and starts the app.
 * Every exercise, whatever its kind, becomes the same thing: a start position and a
 * list of plies, each played either by the user ("mine") or by the opponent. One
 * runner plays them all; only the texts differ per kind.
 *
 *   kind  key                    from               stored as mode
 *   d     d:<opening>:<moves>    lines.js           drill      a repertoire line
 *   t     t:<id>                 puzzles.js         tactics    a Lichess puzzle
 *   m     m:<id>                 my-mistakes.js     mistakes   a slip from your own games
 *                                and games.js                  (the ids there: <game>-<ply>)
 *   b     b:<id>                 blunder-drills.js  reflex     a one-move shot, on the clock
 *   g     (none)                 model-games.js     games      guess the master's move
 *   p     p:<opening>:<moves>    lines.js           (none)     the plan quiz after a line
 *
 * Keys, modes and the progress format in storage.js are unchanged from the first
 * version of the app, so old progress carries straight over (and back).
 */
(function () {
  const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  const P = window.Progress, N = window.Norsk, Chess = window.Chess, Board = window.Board;
  const Engine = window.Engine, Coach = window.Coach, Games = window.Games;
  const REP = window.REPERTOIRE || {};
  const GAMES = window.MODEL_GAMES || [];

  const KIND = {
    d: { mode: "drill", many: "Åpninger", one: "Åpning", text: "Spill variantene dine trekk for trekk. Motstanderen svarer." },
    t: { mode: "tactics", many: "Taktikk", one: "Taktikk", text: "Ekte partistillinger fra åpningene dine. Finn det beste trekket." },
    m: { mode: "mistakes", many: "Mine feil", one: "Egen feil", text: "Her glapp det i dine egne partier. Finn trekket du skulle spilt." },
    b: { mode: "reflex", many: "Refleks", one: "Refleks", text: "Ett trekk vinner. Finn det så fort du kan." },
    g: { mode: "games", many: "Mesterpartier", one: "Mesterparti", text: "Gjett hva den sterke spilleren trakk." },
  };

  // ---------- small helpers ----------
  const uciOf = function (m) { return m.from + m.to + (m.promotion || ""); };
  const $ = function (id) { return document.getElementById(id); };
  const icon = function (name) { return '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-' + name + '"/></svg>'; };
  const move = N.text;
  const plural = function (n, one, many) { return n + " " + (n === 1 ? one : many); };

  function read(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage off or full: carry on in memory */ }
  }
  function dateKey() {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1)), t = a[i];
      a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function opening(id) { return REP[id] ? REP[id].name : id; }

  // ==================== the training material ====================

  function enumerateLines(tree) {       // every root-to-leaf line, as arrays of nodes
    const out = [];
    (function walk(nodes, path) {
      nodes.forEach(function (n) {
        const p = path.concat(n);
        if (n.children && n.children.length) walk(n.children, p); else out.push(p);
      });
    })(tree, []);
    return out;
  }

  // A line that ends with evalCp promises that you end up better. If it would stop on your
  // own move in an equal or worse position (bad data), hide it rather than teach it.
  const guardLog = window.DrillGuardLog = [];
  function lineIsSound(op, path) {
    const cp = path[path.length - 1].evalCp;
    if (typeof cp !== "number") return true;
    const g = new Chess(op.startFen || START);
    let mover = null, why = "";
    try {
      path.forEach(function (n) { mover = g.turn(); g.move(n.san); });
      if (mover === op.userColor && cp <= 0) why = "ends on your move at an equal-or-worse eval";
    } catch (e) { why = "illegal move"; }
    if (!why) return true;
    guardLog.push({ opening: op.id, line: sans(path), evalCp: cp, reason: why });
    console.warn("[drill-guard] hid " + op.id + " line: " + why + ": " + sans(path));
    return false;
  }
  function sans(path) { return path.map(function (n) { return n.san; }).join(" "); }

  const items = new Map();              // key -> { key, kind, opening, src | op + path }
  Object.keys(REP).forEach(function (id) {
    const op = REP[id];
    enumerateLines(op.tree).forEach(function (path) {
      if (!lineIsSound(op, path)) return;
      const key = "d:" + id + ":" + sans(path);
      items.set(key, { key: key, kind: "d", opening: id, op: op, path: path });
    });
  });
  [["t", window.PUZZLES], ["m", window.MY_MISTAKES], ["b", window.BLUNDER_DRILLS]].forEach(function (set) {
    (set[1] || []).forEach(function (src) {
      const key = set[0] + ":" + src.id;
      items.set(key, { key: key, kind: set[0], opening: src.opening, src: src });
    });
  });

  // Your turning points from games.js come and go with the games.
  let settled = false;                  // true once those from last time are in
  function ownMistakes() {
    const had = new Set();
    items.forEach(function (it, key) { if (it.src && it.src.game) { had.add(key); items.delete(key); } });
    let fresh = false;
    const old = new Set((window.MY_MISTAKES || []).map(function (m) { return m.fen; }));     // the same games, gone through on a PC
    Games.mistakes().forEach(function (src) {
      if (old.has(src.fen)) return;
      const key = "m:" + src.id;
      if (!had.has(key)) fresh = true;
      items.set(key, { key: key, kind: "m", opening: src.opening, src: src });
    });
    faces.clear();
    // New ones go into today's session, unless it has begun.
    if (settled && fresh && !(round && round.type === "session") && !tally(today().results).done) session = newSession();
    settled = true;
  }

  function item(key) { return items.get(key.replace(/^p:/, "d:")); }   // a plan quiz lives on its line

  function pool(kind, op) {
    const out = [];
    items.forEach(function (it) {
      if (it.kind === kind && (!op || op === "all" || it.opening === op)) out.push(it.key);
    });
    return out;
  }

  function place(it) { return it.opening ? opening(it.opening) : it.src.name; }     // "Spansk"

  function branch(path) {               // the deepest named move: "Berlinerforsvaret"
    let name = "";
    path.forEach(function (n) { if (n.name) name = n.name; });
    return name || "Hovedvarianten";
  }

  function exercise(key) {
    const it = item(key), s = it.src;
    const ex = { key: it.key, kind: it.kind, opening: it.opening, item: it };
    if (it.kind === "d") {
      ex.start = it.op.startFen || START;
      ex.color = it.op.userColor;
      const first = ex.start.split(" ")[1];
      ex.plies = it.path.map(function (n, i) {
        return { san: n.san, idea: n.idea, name: n.name, mine: (i % 2 === 0) === (first === ex.color) };
      });
      ex.leaf = it.path[it.path.length - 1];
    } else if (it.kind === "t") {       // Lichess: the first move is the opponent's
      ex.start = s.fen;
      ex.color = s.fen.split(" ")[1] === "w" ? "b" : "w";
      ex.plies = s.moves.trim().split(/\s+/).map(function (m, i) { return { uci: m, mine: i % 2 === 1 }; });
    } else {
      ex.start = s.fen;
      ex.color = s.color;
      ex.plies = [{ uci: s.best, mine: true }];
    }
    return ex;
  }

  function gameExercise(g) {
    return {
      key: null, kind: "g", opening: g.opening, game: g, start: START, color: g.color,
      plies: g.sans.map(function (san, i) { return { san: san, mine: (i % 2 === 0) === (g.color === "w") }; }),
    };
  }

  function findMove(game, ply) {
    const bare = function (s) { return s.replace(/[+#]/g, ""); };
    return game.moves({ verbose: true }).find(function (m) {
      return ply.uci ? m.from + m.to + (m.promotion || "") === ply.uci : bare(m.san) === bare(ply.san);
    });
  }

  // The position that stands for an exercise: where you have to think, or where a line leads.
  const faces = new Map();
  function face(key) {
    if (!faces.has(key)) {
      const ex = exercise(key), g = new Chess(ex.start);
      let last = [];
      const plies = ex.kind === "d" ? ex.plies : ex.kind === "t" ? ex.plies.slice(0, 1) : [];
      plies.forEach(function (p) { const m = g.move(findMove(g, p)); last = [m.from, m.to]; });
      faces.set(key, Board.mini(g.fen(), { flip: ex.color === "b", last: last }));
    }
    return faces.get(key);
  }
  function gameFace(g) {
    const c = new Chess();
    let m = null;
    g.sans.slice(0, 24).forEach(function (s) { m = c.move(s); });
    return Board.mini(c.fen(), { flip: g.color === "b", last: [m.from, m.to] });
  }

  // ==================== what the progress says ====================

  function isDue(key) {
    const r = P.get().srs[key];
    return !!r && (r.streak === 0 || P.get().srsClock >= r.due);
  }
  function fails(r) { return r.fails || (r.seen > r.streak ? 1 : 0); }  // old records have no counter
  function level(key) {                 // new | weak (missed, not yet relearned) | under way | known
    const r = P.get().srs[key];
    if (!r || !r.seen) return "new";
    if (r.streak >= 3) return "known";
    return fails(r) ? "weak" : "going";
  }
  function weakKeys() {                 // worst first; includes plan quizzes ("p:")
    const srs = P.get().srs;
    const score = function (k) { const r = srs[k]; return fails(r) * 3 + (r.streak === 0 ? 8 : 0) + (r.seen - r.streak); };
    return Object.keys(srs).filter(function (k) { return item(k) && level(k) === "weak"; })
      .sort(function (a, b) { return score(b) - score(a); });
  }

  function describe(key) {              // never gives the answer away
    const it = item(key), s = it.src;
    if (key[0] === "p") return { title: "Planen i " + branch(it.path), sub: opening(it.opening) };
    if (it.kind === "d") return { title: branch(it.path), sub: opening(it.opening) };
    if (it.kind === "t") return { title: "Taktikk, nivå " + s.rating, sub: opening(it.opening) };
    if (it.kind === "m") return { title: "Du spilte " + s.playedSan, sub: place(it) + ", trekk " + s.moveNo };
    return { title: "Refleks", sub: opening(it.opening) + ", trekk " + s.moveNo };
  }

  // ==================== rounds: today's session, a queue, free practice, a game ====================

  const SESSION = "cpt_session";
  const QUOTA = { d: 3, t: 4, m: 3, b: 2 };
  let round = null;                     // { type, keys, i, results, back, kind, game }
  let filter = read("cpt_filter") || "all";
  if (filter !== "all" && !REP[filter]) filter = "all";

  function pickSome(keys, n) {          // weighted by the spaced repetition, no repeats
    const left = keys.slice(), out = [];
    while (out.length < n && left.length) {
      const k = P.srsPick(left);
      out.push(k);
      left.splice(left.indexOf(k), 1);
    }
    return out;
  }

  function newSession() {
    const picked = {}, keys = [];
    Object.keys(QUOTA).forEach(function (k) {
      const keys = pool(k), fresh = k === "m" ? keys.filter(function (x) { return item(x).src.game && level(x) === "new"; }).slice(0, 2) : [];
      picked[k] = fresh.concat(pickSome(keys.filter(function (x) { return fresh.indexOf(x) < 0; }), QUOTA[k] - fresh.length));   // your latest games first
    });
    while (Object.keys(picked).some(function (k) { return picked[k].length; })) {
      Object.keys(QUOTA).forEach(function (k) { if (picked[k].length) keys.push(picked[k].shift()); });
    }
    const s = { date: dateKey(), keys: keys, results: [] };
    write(SESSION, s);
    return s;
  }

  let session = read(SESSION);
  function today() {                    // the day's sheet: made on the first visit, kept until midnight
    const s = session, ok = s && s.date === dateKey() && Array.isArray(s.keys) && Array.isArray(s.results);
    if (ok) for (let i = s.keys.length - 1; i >= 0; i--) {                // a deleted game takes its exercises with it
      if (!items.has(s.keys[i])) { s.keys.splice(i, 1); s.results.splice(i, 1); }
    }
    if (!ok || !s.keys.length) session = newSession();
    return session;
  }
  function tally(results) {
    const t = { done: 0, ok: 0, bad: 0, skipped: 0 };
    results.forEach(function (r) {
      if (!r) return;
      t.done++;
      if (r.ok === true) t.ok++; else if (r.ok === false) t.bad++; else t.skipped++;
    });
    return t;
  }

  function startSession(fresh) {
    if (fresh) session = newSession();
    const s = today();
    let i = 0;
    while (i < s.keys.length && s.results[i]) i++;
    if (i >= s.keys.length) return;
    begin({ type: "session", keys: s.keys, results: s.results, i: i, back: "idag" });
  }
  function startQueue(keys, back) { begin({ type: "queue", keys: keys, results: [], i: 0, back: back }); }
  function startFree(kind) { begin({ type: "free", kind: kind, keys: [nextFree(kind)], results: [], i: 0, back: "tren" }); }
  function startGame(id) {
    const g = GAMES.find(function (x) { return x.id === id; });
    if (g) begin({ type: "game", game: g, keys: [], results: [], i: 0, back: "partier" });
  }
  function nextFree(kind, last) {
    const keys = pool(kind, filter);
    return P.srsPick(keys.length > 1 ? keys.filter(function (k) { return k !== last; }) : keys);
  }
  function begin(r) { round = r; go("trening"); }

  function remember(ok) {               // one result: into the repetition, and onto the sheet
    if (run.recorded || !run.ex.key) return;
    run.recorded = true;
    P.srsRecord(run.ex.key, ok);
    round.results[round.i] = { ok: ok, san: run.mark };
    if (round.type === "session") saveSession();
  }
  function saveSession() {
    write(SESSION, session);
    if (tally(session.results).done < session.keys.length || session.counted) return;
    session.counted = true;
    write(SESSION, session);
    const p = P.get();
    p.sessions = p.sessions || { lastDate: "", total: 0 };
    p.sessions.lastDate = dateKey();
    p.sessions.total++;
    P.save();
  }

  function next() {                     // "Neste" and "Hopp over"
    if (round.type === "game") { leave(); return; }
    if (round.type === "free") {
      if (round.results[round.i]) round.i++;
      round.keys[round.i] = nextFree(round.kind, round.keys[round.i] || round.keys[round.i - 1]);
    } else {
      if (!round.results[round.i]) {    // skipped
        round.results[round.i] = { ok: null };
        if (round.type === "session") saveSession();
      }
      if (++round.i >= round.keys.length) {
        const text = round.type === "queue" ? tally(round.results).ok + " av " + round.keys.length + " riktig på første forsøk" : "";
        leave();
        if (text) toast(text);
        return;
      }
    }
    load();
  }
  function leave() {                    // the round is over: Back must not reopen it
    const back = round.back;
    round = null;
    go(back);
  }

  // ==================== the trainer ====================

  const run = { phase: "off" };         // the exercise on the board; phase: wait | ask | done
  let tick = 0;                         // bumped to cancel every pending timer
  function later(ms, fn) {
    const t = tick;
    setTimeout(function () { if (t === tick) fn(); }, ms);
  }

  const board = new Board($("board"), {
    canPick: function (sq) {
      if (run.phase !== "ask" || run.view !== null || run.demo) return false;
      const p = run.game.get(sq);
      return !!p && p.color === run.ex.color;
    },
    targets: function (sq) { return targets(run.game, sq); },
    onMove: attempt,
    describe: N.square,
  });
  function targets(game, sq) {
    return game.moves({ square: sq, verbose: true }).map(function (m) { return { to: m.to, capture: !!m.captured }; });
  }

  function load() {
    tick++;
    haltDemo();
    Engine.drop("trainer");
    const ex = round.type === "game" ? gameExercise(round.game) : exercise(round.keys[round.i]);
    const mine = ex.plies.filter(function (p) { return p.mine; });
    Object.assign(run, {
      ex: ex, game: new Chess(ex.start), log: [], pos: 0, phase: "wait", want: null, view: null,
      failed: false, shown: false, recorded: false, hinted: false, hits: 0, tries: 0, branch: "",
      begun: Date.now(), secs: 0, reading: false, title: "", demo: null, demos: [],
    });
    // The move that goes on the score sheet: the point of a line, or the solution.
    run.mark = ex.kind === "d" ? mine[mine.length - 1].san
      : ex.kind === "t" ? (function () { const g = new Chess(ex.start); g.move(findMove(g, ex.plies[0])); return findMove(g, ex.plies[1]).san; })()
      : ex.kind === "g" ? "" : ex.item.src.bestSan;
    board.set(ex.start, { flip: ex.color === "b", animate: false, check: run.game.inCheck() ? kingOf(ex.start) : null });
    say(null);
    more("");
    window.scrollTo(0, 0);
    if (ex.kind !== "g") Engine.warm(); // it has something to say when a move is wrong
    step();
  }

  function kingOf(fen) {                // the king of the side to move
    const f = fen.split(" "), want = f[1] === "w" ? "K" : "k";
    let y = 8, x = 0;
    for (const c of f[0]) {
      if (c === "/") { y--; x = 0; } else if (c > "0" && c < "9") x += +c; else { if (c === want) return "abcdefgh"[x] + y; x++; }
    }
    return null;
  }

  function step() {                     // ask for the next move, or play the opponent's
    const ply = run.ex.plies[run.pos];
    if (!ply) { later(run.ex.kind === "d" ? 700 : 0, finish); return; }   // let the end of a line sink in
    run.want = findMove(run.game, ply);
    if (!run.want) {                    // the data files are checked when built, so this is a broken file
      run.phase = "done";
      say("bad", "Denne oppgaven er ødelagt", "Et trekk i filen er ikke lovlig. Gå videre til neste.");
    } else if (ply.mine) {
      run.phase = "ask";
      run.hinted = false;
      think();
    } else {
      run.phase = "wait";
      later(run.pos ? 550 : 450, function () {
        play(run.want);
        if (ply.name) run.branch = ply.name;
        step();
      });
    }
    paint();
  }

  // The engine looks at the position while you do, so that it can say at once why a move is wrong.
  function think() {
    const kind = run.ex.kind, fen = run.game.fen(), o = { depth: 14, ms: 900, rank: 1, tag: "trainer" };
    if (kind === "m") Coach.compare(Engine.look, fen, run.ex.item.src.played, o);
    else if (kind === "b" || kind === "t") Engine.look(fen, o);
  }

  function play(m) {
    const done = run.game.move({ from: m.from, to: m.to, promotion: m.promotion });
    const f = done.before.split(" ");
    run.log.push({ san: done.san, from: done.from, to: done.to, after: done.after, color: f[1], no: f[5] });
    run.pos++;
    run.view = null;
    showPosition();
  }

  function showPosition() {             // the live position, or the one being looked back at
    const n = run.view === null ? run.log.length : run.view, e = run.log[n - 1];
    const fen = e ? e.after : run.ex.start;
    board.set(fen, { last: e ? [e.from, e.to] : [], check: e && /[+#]$/.test(e.san) ? kingOf(fen) : null });
  }

  function attempt(from, to, promotion) {
    const w = run.want, kind = run.ex.kind, s = run.ex.item && run.ex.item.src, fen = run.game.fen();
    const trial = new Chess(fen), tried = trial.move({ from: from, to: to, promotion: promotion });
    let hit = from === w.from && to === w.to && promotion === w.promotion;
    // Where the answer is mate, every mate is right; and some positions have more than one good move.
    if (!hit && ((kind !== "g" && /#$/.test(w.san) && trial.isCheckmate()) || (s && s.also && s.also.indexOf(uciOf(tried)) >= 0))) {
      hit = true;
      accept(tried);
    }
    if (hit || !Engine.can || (kind !== "m" && kind !== "b") || tried.san === s.playedSan) { verdict(hit, tried); return; }
    // One move to find: let the engine see it before it is turned down.
    const at = tick;
    board.hold(from, to);
    run.phase = "wait";
    paint();
    within(1800, Coach.compare(Engine.look, fen, uciOf(tried), { tag: "trainer" })).then(function (r) {
      if (at !== tick) return;
      run.phase = "ask";
      if (r && r.ok) accept(tried);
      verdict(!!r && r.ok, tried, r);
    });
  }
  function accept(m) {                  // this is the answer too
    run.want = m;
    run.mark = m.san;
  }
  function verdict(hit, tried, r) {
    P.recordMove(hit, run.ex.opening, KIND[run.ex.kind].mode);
    run.tries++;
    if (hit) right(); else wrong(tried, r);
  }
  function within(ms, promise) {        // its answer, or null if it takes too long
    return Promise.race([promise, new Promise(function (r) { setTimeout(r, ms, null); })]);
  }

  function right() {
    const ply = run.ex.plies[run.pos], m = run.want, kind = run.ex.kind;
    run.hits++;
    run.phase = "wait";
    if (kind === "b") run.secs = (Date.now() - run.begun) / 1000;
    play(m);
    board.mark([[m.to, "ok"]]);
    board.badge(m.to, "ok");
    more("");
    if (kind === "d") say("ok", move(m.san), move(ply.idea || ""));
    else if (kind === "g") say("ok", move(m.san), "Samme trekk som " + master() + ".");
    else if (run.pos < run.ex.plies.length) say("ok", "Riktig", "Motstanderen svarer. Finn neste trekk.");
    if (run.pos >= run.ex.plies.length) { step(); return; }
    paint();
    later(kind === "g" ? 250 : 350, step);
  }

  function wrong(tried, r) {
    const ex = run.ex, s = ex.item && ex.item.src, first = !run.failed;
    board.reject(tried.from, tried.to);
    if (ex.kind === "g") { reveal(tried); return; }
    run.failed = true;
    more("");
    if (ex.kind === "d") {
      if (!judge(tried.san, run.want.san)) r = { ok: true };              // nothing to explain
      const at = run.pos;               // the text names the right move, so point it out on the board too
      later(720, function () { if (run.pos === at && run.phase === "ask" && !run.demo) pointOut(); });
    } else if (ex.kind === "m" && tried.san === s.playedSan) {
      no(move(tried.san) + (first ? " var det du spilte i partiet" : " spilte du i partiet"), "Prøv noe annet.");
    } else if (ex.kind === "b") {
      no("Ikke " + move(tried.san), "Se etter noe som står udekket, eller en sjakk som tvinger.");
    } else {
      no("Ikke " + move(tried.san), "Prøv igjen, eller be om et hint.");
    }
    paint();
    explain(tried, r);
  }
  function no(title, body) { run.title = title; say("bad", title, body); }
  function pointOut() { board.mark([[run.want.from, "hint"], [run.want.to, "hint"]]); }

  // ---------- why ----------
  // Once the engine has looked: what is wrong with the move you tried, in place of "try again".
  function explain(tried, known) {
    const fen = run.game.fen(), at = tick, pos = run.pos, n = run.tries;
    (known ? Promise.resolve(known) : Coach.compare(Engine.look, fen, uciOf(tried), { tag: "trainer" })).then(function (r) {
      if (!r || r.ok || at !== tick || pos !== run.pos || n !== run.tries || run.phase !== "ask") return;
      const w = because(fen, uciOf(tried), r);
      no(run.title, move(w.text) + (run.ex.kind === "d" ? " Spill <b>" + move(run.want.san) + "</b>." : ""));
      more(demoButton(fen, w.line, "Vis på brettet"));
    });
  }
  function because(fen, uci, r) {       // Coach.compare's answer, in words
    return Coach.why({ fen: fen, move: uci, reply: r.reply, cp: r.cp, mate: r.mate, was: r.best.cp });
  }
  function reason(s) {                  // the same for the move you once played, when the exercise is over
    const at = tick;
    Coach.compare(Engine.look, s.fen, s.played, { tag: "trainer" }).then(function (r) {
      if (!r || r.ok || at !== tick || !$("tr-why")) return;
      const w = because(s.fen, s.played, r);
      $("tr-why").innerHTML = "<p><b>Hvorfor ikke " + move(s.playedSan) + "?</b> " + move(w.text) + "</p>" + demoButton(s.fen, w.line, "Vis på brettet");
    });
  }

  // A button that plays a line out on the board, and then puts everything back.
  function demoButton(fen, line, label) {
    run.demos.push({ fen: fen, line: line });
    return '<button type="button" class="link" data-demo="' + (run.demos.length - 1) + '">' + icon("play") + label + "</button>";
  }
  function startDemo(d) {
    run.view = null;
    run.demo = d;
    d.stop = playOut(board, d.fen, d.line, endDemo);
    paint();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function haltDemo() {
    if (run.demo) run.demo.stop();
    run.demo = null;
  }
  function endDemo() {
    if (!run.demo) return;
    haltDemo();
    showPosition();
    if (run.ex.kind === "d" && run.phase === "ask") pointOut();
    paint();
  }
  function playOut(b, fen, line, done, step) {  // returns a function that stops it; step hears how many moves are out
    let i = 0, timer = setTimeout(on, 550);
    b.set(fen, { last: [], check: null });
    function on() {
      if (i >= line.length) { done(); return; }
      const m = line[i++];
      b.set(m.after, { last: [m.from, m.to], check: /[+#]$/.test(m.san) ? kingOf(m.after) : null });
      if (step) step(i);
      timer = setTimeout(on, i < line.length ? 1000 : 2200);
    }
    return function () { clearTimeout(timer); };
  }
  $("tr-more").addEventListener("click", function (e) {
    const b = e.target.closest("[data-demo]");
    if (!b) return;
    const d = run.demos[b.dataset.demo], on = run.demo !== d;
    endDemo();
    if (on) startDemo(d);
  });
  $("board").addEventListener("pointerdown", endDemo);

  // How good was your move, compared with the one in the repertoire? (Stockfish, line-evals.js)
  // Says so, and returns true if it is bad enough to be worth explaining.
  function judge(tried, book) {
    const entry = (window.LINE_EVALS || {})[run.game.fen().split(" ").slice(0, 4).join(" ")];
    const mine = move(tried), want = "<b>" + move(book) + "</b>";
    if (!entry) { no("Ikke " + mine, "Spill " + want + "."); return true; }
    const alt = entry.alts.find(function (a) { return a.san === tried.replace(/[+#]/g, ""); });
    const ev = function (cp) { return N.ev(run.game.turn() === "w" ? cp : -cp); };      // the file has them from your side
    const lost = alt ? entry.book.cp - alt.cp : null, better = want + " (" + ev(entry.book.cp) + ").";
    if (!alt) no("Ikke " + mine, "Det er ikke blant de beste trekkene her. Spill " + better);
    else if (lost <= 20) say("info", mine + " går også", "Det er like bra (" + ev(alt.cp) + "), men du har valgt " + better);
    else if (lost <= 100) say("bad", mine + " er litt unøyaktig", "Det er spillbart (" + ev(alt.cp) + "), men bedre er " + better);
    else no(mine + " koster mye", "Da blir vurderingen " + ev(alt.cp) + ". Spill " + better);
    return !alt || lost > 100;
  }

  function hint() {
    if (run.phase !== "ask" || run.view !== null) return;
    endDemo();
    const p = run.game.get(run.want.from);
    run.hinted = true;
    board.mark([[run.want.from, "hint"]]);
    say("hint", "Hint", "Se på " + N.piece(p.type, true) + " på " + run.want.from + ".");
    paint();
  }

  function reveal(tried) {              // "Vis svaret", and the end of a wrong guess in a master game
    if (run.phase !== "ask") return;
    const ex = run.ex, w = run.want;
    endDemo();
    more("");
    if (run.view !== null) { run.view = null; showPosition(); }
    run.phase = "wait";
    if (ex.kind === "g") {
      if (!tried) { run.tries++; P.recordMove(false, ex.opening, KIND.g.mode); }
      say("bad", master() + " spilte " + move(w.san), tried ? "Du prøvde " + move(tried.san) + "." : "");
      paint();
      later(tried ? 1100 : 150, function () { play(w); later(500, step); });
      return;
    }
    run.failed = true;
    if (ex.kind === "d") {
      const idea = ex.plies[run.pos].idea;
      play(w);
      say("info", move(w.san), move(idea || ""));
      paint();
      later(350, step);
      return;
    }
    run.shown = true;
    remember(false);
    say(null);
    paint();
    (function on() {                    // play the rest of the solution
      play(run.want);
      paint();
      const ply = ex.plies[run.pos];
      if (!ply) { later(300, finish); return; }
      run.want = findMove(run.game, ply);
      later(650, on);
    })();
  }

  function finish() {
    const kind = run.ex.kind;
    run.phase = "done";
    if (kind === "d" || kind === "g" || !run.shown) P.recordSolved();
    remember(!run.failed);
    outcome();
    paint();
  }

  // The evaluation bar, as on chess.com and in the broadcasts. White's share is light and black's is dark, your
  // own side nearest you: at the bottom where the bar stands beside the board, to the left where it lies above it.
  function bar(el, cp, flip, end) {     // cp: seen from white, or null to leave it empty; end: "1–0" and the like
    if (!el.firstChild) {
      el.classList.add("ev");
      el.setAttribute("role", "img");
      el.innerHTML = "<i></i><b></b>";
    }
    el.classList.toggle("off", cp === null);
    if (cp === null) return;
    const share = Math.abs(cp) >= 9000 || end ? (cp > 0 ? 100 : cp < 0 ? 0 : 50) : Coach.chance(cp), mine = flip ? 100 - share : share;
    el.classList.toggle("flip", !!flip);
    el.classList.toggle("far", mine < 50);        // the figure stands with the one who is ahead
    el.style.setProperty("--mine", (mine / 100).toFixed(3));
    el.lastChild.textContent = end || N.ev(cp);
    el.setAttribute("aria-label", end ? "Partiet er slutt: " + end : "Vurdering " + N.ev(cp) + ". " + N.stands(cp));
  }

  // ---------- what is said when an exercise is over ----------
  function outcome() {
    const ex = run.ex, s = ex.item && ex.item.src, tone = run.shown ? "info" : "ok";
    if (ex.kind === "d") {
      const cp = ex.leaf.evalCp;
      const last = ex.leaf.idea ? move(ex.leaf.idea) : "";
      if (typeof cp === "number") say("ok", "Du står klart bedre", last);
      else say("ok", move(ex.leaf.san), last);
      if (ex.leaf.plan) quiz(ex.leaf.plan);
    } else if (ex.kind === "t") {
      const th = N.themes(s.themes);
      say(tone, run.shown ? "Slik var løsningen" : run.failed ? "Der satt den" : "Løst på første forsøk",
        th ? "Motivet: " + th + "." : "");
    } else if (ex.kind === "m") {
      say(tone, answer(s, N.phrase(s.idea) || "var trekket"), onward(s));
      more('<div id="tr-why"></div><div class="odds">' + odds("Før trekket ditt", s.cpBefore, s.fen) + odds("Etter " + move(s.playedSan), s.cpAfter, s.fen) + "</div>" + gameLink(s));
      reason(s);
    } else if (ex.kind === "b") {
      const secs = run.secs ? run.secs.toFixed(1).replace(".", ",") + " sekunder" : "";
      const time = run.shown || run.failed || !secs ? "" : run.secs <= 5 ? "Lynraskt: " + secs + ". " : "Løst på " + secs + ". ";
      say(tone, answer(s, /#$/.test(s.bestSan) ? "setter matt" : N.phrase(s.theme)),
        time + (s.found ? "Du så det i partiet også." : "I partiet spilte du " + move(s.playedSan) + "."));
      more((onward(s) ? "<p>" + onward(s) + "</p>" : "") + gameLink(s));
    } else {
      const pct = run.tries ? Math.round(100 * run.hits / run.tries) : 0;
      say("ok", "Du fant " + run.hits + " av " + run.tries + " trekk (" + pct + " %)",
        "Partiet endte " + result(ex.game.result) + ". Treffer du halvparten av trekkene til en så sterk spiller, er det svært bra.");
    }
  }
  function answer(s, what) {            // "Nf3 vinner en bonde", or the other good move you found
    const found = run.want.san;
    return found === s.bestSan || /#$/.test(found) ? move(found) + " " + N.esc(what) : move(found) + " er like bra som " + move(s.bestSan);
  }
  function onward(s) {                  // the line after the move, as stored with the exercise
    const rest = (s.pv || "").split(" ").slice(1).join(" ");
    return !rest ? "" : run.want.san === s.bestSan ? "Slik kan det fortsette: " + move(s.pv) : "Etter " + move(s.bestSan) + " kan det fortsette " + move(rest);
  }
  function result(r) { return r === "1/2-1/2" ? "½–½" : String(r).replace("-", "–"); }
  function odds(label, cp, fen) {       // cp from your side, which is the side to move in fen
    const black = fen.split(" ")[1] === "b", el = document.createElement("div");
    bar(el, black ? -cp : cp, black);
    return '<div class="odd"><span>' + label + "</span>" + el.outerHTML + "</div>";
  }
  function gameLink(s) {
    if (s.game) return '<button type="button" class="link" data-act="review" data-id="' + N.esc(s.game) + '" data-ply="' + s.ply + '">Se trekket i partiet' + icon("right") + "</button>";
    return s.url ? '<a class="link" href="' + N.esc(s.url) + '" target="_blank" rel="noopener">Se partiet fra ' + N.date(s.date) + icon("out") + "</a>" : "";
  }
  function master() {
    const g = run.ex.game;
    return (g.color === "w" ? g.white : g.black).split(",")[0];
  }

  // ---------- the plan after a line: first a question, then the card ----------
  // Wrong options are real text from other plan cards of the same colour, minus those that
  // begin with the same move as the right one, so exactly one option fits.
  const QUESTION = { break: "Hvilket brudd går du for her?", play: "Hva er planen din herfra?", watch: "Hva må du passe på her?" };
  function opener(s) { return s.replace(/^\s*\.{3}\s*/, "").split(/[^a-zA-Z0-9-]+/)[0].toLowerCase(); }

  function quiz(plan) {
    const others = [];
    items.forEach(function (it) {
      const leaf = it.path && it.path[it.path.length - 1];
      if (leaf && leaf.plan && leaf.plan !== plan && it.op.userColor === run.ex.color) others.push(leaf.plan);
    });
    let field = null, wrongs = [];
    shuffle(["break", "play", "watch"]).some(function (f) {
      const texts = others.map(function (p) { return p[f]; }).filter(function (t) { return t && t !== plan[f] && opener(t) !== opener(plan[f]); });
      wrongs = shuffle(Array.from(new Set(texts))).slice(0, 2);
      if (plan[f] && wrongs.length === 2) { field = f; return true; }
      return false;
    });
    run.reading = true;
    if (!field) { more(planCard(plan)); return; }
    const options = shuffle(wrongs.concat(plan[field]));
    more('<div class="quiz"><h3>' + QUESTION[field] + "</h3>" + options.map(function (t) {
      return '<button type="button" class="opt">' + move(t) + "</button>";
    }).join("") + "</div>");
    $("tr-more").querySelectorAll(".opt").forEach(function (b, i) {
      b.addEventListener("click", function () {
        const ok = options[i] === plan[field];
        P.srsRecord("p" + run.ex.key.slice(1), ok);
        more('<p class="verdict ' + (ok ? "ok" : "bad") + '">' + icon(ok ? "check" : "cross") +
          (ok ? "Riktig. Du kan planen." : "Ikke helt. Dette er planen:") + "</p>" + planCard(plan, field));
        paint();
      });
    });
  }
  function planCard(plan, asked) {
    const row = function (f, label) {
      return plan[f] ? "<div><dt>" + (asked === f ? "<mark>" + label + "</mark>" : label) + "</dt><dd>" + move(plan[f]) + "</dd></div>" : "";
    };
    return '<div class="plan"><p>' + move(plan.structure || "") + "</p><dl>" +
      row("play", "Plan") + row("break", "Brudd") + row("watch", "Pass på") + "</dl></div>";
  }

  // ---------- drawing the trainer ----------
  function say(tone, title, body) {
    const el = $("tr-say"), ic = { ok: "check", bad: "cross", hint: "bulb", info: "eye" }[tone];
    el.className = "say" + (tone ? " " + tone : "");
    el.innerHTML = tone ? icon(ic) + "<div><b>" + title + "</b>" + (body && body.trim() ? "<p>" + body + "</p>" : "") + "</div>" : "";
  }
  function more(html) { $("tr-more").innerHTML = html; }

  function paint() {
    const ex = run.ex, s = ex.item && ex.item.src, done = run.phase === "done", me = ex.color === "w" ? "Hvit" : "Svart";
    const root = $("v-trening");
    root.dataset.phase = run.phase;
    root.classList.toggle("reading", run.reading);

    // what this is
    const about = [KIND[ex.kind].one, ex.item ? place(ex.item) : opening(ex.opening)];
    if (ex.kind === "d" && run.branch) about.push(run.branch);
    if (ex.kind === "t") about.push("nivå " + s.rating);
    if (ex.kind === "m" || ex.kind === "b") about.push("trekk " + s.moveNo);
    if (ex.kind === "g") about.push(run.hits + " av " + run.tries + " riktige");
    $("tr-about").innerHTML = about.map(move).join(" · ");

    // what to do
    const prev = run.log[run.log.length - 1];
    let ask;
    if (run.demo) ask = "Slik kan det gå";
    else if (run.view !== null) ask = "Du ser på et tidligere trekk";
    else if (ex.kind === "d") {
      ask = done ? (run.failed ? "Varianten er ferdig" : "Hele varianten uten feil")
        : run.phase === "wait" ? "Motstanderen trekker …"
        : prev ? (ex.color === "w" ? "Svart" : "Hvit") + " spilte " + move(prev.san) + ". Ditt trekk?" : "Du har " + me.toLowerCase() + ". Første trekk?";
    } else if (ex.kind === "t") ask = done ? (run.shown ? "Løsningen er vist" : "Løst") : run.log.length < 2 ? me + " i trekket. Finn det beste." : "Finn neste trekk";
    else if (ex.kind === "m") ask = done ? "Dette var trekket" : me + " i trekket. Hva var bedre?";
    else if (ex.kind === "b") ask = done ? "Dette var trekket" : me + " vinner med ett trekk.";
    else ask = done ? "Partiet er slutt" : run.phase === "ask" ? "Hva spilte " + master() + "?" : N.esc(shortName(ex.game));
    $("tr-ask").innerHTML = ask;
    $("tr-side").innerHTML = '<svg viewBox="0 0 40 40" aria-hidden="true"><use href="#p-' + ex.color + 'k"/></svg>';

    drawTrack();
    drawMoves($("tr-moves"), run.log, run.view === null ? run.log.length : run.view, !!run.log.length);

    // what you can press
    $("tr-more").querySelectorAll("[data-demo]").forEach(function (b) { b.lastChild.textContent = run.demo && run.demos[b.dataset.demo] === run.demo ? "Stopp" : "Vis på brettet"; });
    const live = run.phase === "ask" && run.view === null;
    $("b-hint").disabled = !live || run.hinted;
    $("b-show").disabled = run.phase !== "ask";
    $("b-hint").hidden = $("b-show").hidden = done;
    $("b-next").hidden = !done;
    $("b-skip").hidden = done || round.type === "game";
    const end = round.type === "session" || round.type === "queue" ? round.i >= round.keys.length - 1 : round.type === "game";
    $("b-next").firstChild.textContent = !end ? "Neste" : round.type === "session" ? "Se resultatet" : round.type === "game" ? "Velg et nytt parti" : "Ferdig";
    drawClock();
  }

  function drawTrack() {
    const el = $("tr-track");
    if (round.type === "game") {
      const pct = Math.round(100 * run.pos / run.ex.plies.length);
      el.className = "track line";
      el.innerHTML = '<i style="width:' + pct + '%"></i>';
      el.setAttribute("aria-label", "Trekk " + Math.ceil(run.pos / 2) + " av " + Math.ceil(run.ex.plies.length / 2));
      return;
    }
    const n = round.type === "free" ? round.i + 1 : round.keys.length;
    const from = Math.max(0, round.type === "free" ? n - 12 : 0);
    let html = "";
    for (let i = from; i < n; i++) {
      const r = round.results[i], cls = i === round.i ? "now" : "";
      html += '<i class="' + cls + (r ? (r.ok ? " ok" : r.ok === false ? " bad" : " skip") : "") + '">' +
        (r ? (r.ok ? icon("check") : r.ok === false ? icon("cross") : "–") : "") + "</i>";
    }
    el.className = "track";
    el.innerHTML = html;
    el.setAttribute("aria-label", round.type === "free" ? "Oppgave " + (round.i + 1) : "Oppgave " + (round.i + 1) + " av " + n);
  }

  function drawMoves(el, log, at, show, marks) {        // marks: { 1-based ply: "?" | "??" }, in red pencil
    el.classList.toggle("off", !show);
    let html = "";
    log.forEach(function (e, i) {
      if (e.color === "w" || !i) html += '<span class="no">' + e.no + (e.color === "w" ? "." : "…") + "</span>";
      if (e.color === "b" && !i) html += '<span class="gap"></span>';
      html += '<button type="button" class="mv" data-at="' + (i + 1) + '"' + (i + 1 === at ? ' aria-current="true"' : "") + ">" + move(e.san) + (marks && marks[i + 1] ? '<em>' + marks[i + 1] + "</em>" : "") + "</button>";
    });
    const list = el.querySelector(".mv-list");
    list.innerHTML = html;
    el.querySelector("[data-step='-1']").disabled = at <= 0;
    el.querySelector("[data-step='1']").disabled = at >= log.length;
    const cur = list.querySelector("[aria-current]");
    if (!cur) { list.scrollLeft = 0; list.scrollTop = 0; return; }
    list.scrollLeft = cur.offsetLeft - list.clientWidth / 2 + cur.offsetWidth / 2;
    list.scrollTop = cur.offsetTop - list.clientHeight / 2;
  }

  function look(to) {                   // step back and forth through the moves played so far
    const n = Math.max(0, Math.min(run.log.length, to));
    endDemo();
    run.view = n === run.log.length ? null : n;
    showPosition();
    paint();
  }

  function drawClock() {
    const el = $("tr-clock"), on = run.ex && run.ex.kind === "b" && run.phase === "ask";
    el.hidden = !on;
    if (on) el.textContent = "0:" + String(Math.min(59, Math.floor((Date.now() - run.begun) / 1000))).padStart(2, "0");
  }
  setInterval(function () { if (view === "trening") drawClock(); }, 250);

  function wireMoves(el, getAt, go) {   // shared by every screen with a move list
    el.addEventListener("click", function (e) {
      const b = e.target.closest("button");
      if (!b) return;
      go(b.dataset.at ? +b.dataset.at : getAt() + +b.dataset.step);
    });
  }
  wireMoves($("tr-moves"), function () { return run.view === null ? run.log.length : run.view; }, look);
  $("b-hint").addEventListener("click", hint);
  $("b-show").addEventListener("click", function () { reveal(); });
  $("b-next").addEventListener("click", next);
  $("b-skip").addEventListener("click", next);
  $("b-close").addEventListener("click", function () { go(round.back); });

  // ==================== I dag ====================

  const MARK = {                        // pen strokes on the score sheet
    ok: '<svg class="pen ok" viewBox="0 0 24 24" aria-label="riktig"><path d="M3.5 13.2c1.9 1.6 3.4 3.7 4.8 6.3C11.2 12.3 14.9 7.2 21 3.2"/></svg>',
    bad: '<svg class="pen bad" viewBox="0 0 24 24" aria-label="bom"><path d="M4.5 5c5 4.3 9.8 9.2 14.8 14.6"/><path d="M19.5 4.2C14.3 8.8 9.3 14 4.8 20"/></svg>',
  };

  function renderToday(from) {
    const s = today(), n = s.keys.length, t = tally(s.results), over = t.done >= n;
    const runs = (P.get().sessions || { total: 0 }).total;
    const d = new Date().toLocaleDateString("nb-NO", { weekday: "long", day: "numeric", month: "long" });
    $("id-date").textContent = d.charAt(0).toUpperCase() + d.slice(1);
    $("id-h").textContent = over ? t.ok + " av " + n + " riktige" : t.done ? (n - t.done) + " igjen i dag" : "Dagens økt";
    $("id-lead").textContent = over
      ? (t.bad ? "Økta er ferdig. Det du bommet på, kommer snart tilbake." : "Økta er ferdig. Rent skjema i dag.")
      : t.done ? "Du er i gang: " + t.ok + " av " + t.done + " riktige så langt."
      : n + " korte oppgaver: åpninger, taktikk og stillinger fra dine egne partier.";

    // the score sheet: numbered rows of two, like moves in a game
    const nowAt = s.keys.findIndex(function (_, i) { return !s.results[i]; });
    let rows = "";
    s.keys.forEach(function (key, i) {
      const r = s.results[i], name = KIND[item(key).kind].one;
      if (i % 2 === 0) rows += '<span class="no" aria-hidden="true">' + (i / 2 + 1) + "</span>";
      if (!r) rows += '<div class="cell' + (i === nowAt ? " now" : "") + '">' + name + "</div>";
      else rows += '<button type="button" class="cell done" data-key="' + N.esc(key) + '" style="--i:' + i + '" aria-label="' + name + ". " +
        (r.ok ? "Riktig." : r.ok === false ? "Bom." : "Hoppet over.") + ' Øv på nytt.">' +
        '<span class="ink">' + (r.san ? move(r.san) : "–") + "</span>" + (r.ok ? MARK.ok : r.ok === false ? MARK.bad : "") + "</button>";
    });
    if (n % 2) rows += '<div class="cell"></div>';
    const now = new Date();
    $("id-sheet").classList.toggle("fresh", from === "trening");
    $("id-sheet").innerHTML = '<div class="sh-h"><span>Runde <b>' + (over ? Math.max(1, runs) : runs + 1) + "</b></span><span>" +
      now.toLocaleDateString("nb-NO", { day: "2-digit", month: "2-digit", year: "numeric" }) + "</span></div>" +
      '<div class="sh-g">' + rows + "</div>" +
      '<div class="sh-f"><span>Resultat</span><b class="ink">' + (t.done ? t.ok + "–" + (t.bad + t.skipped) : "") + "</b></div>";

    const missed = s.keys.filter(function (_, i) { return s.results[i] && !s.results[i].ok; });
    $("id-cta").innerHTML = !over
      ? '<button type="button" class="btn go" data-do="session">' + (t.done ? "Fortsett økta" : "Start økta") + icon("right") + "</button>"
      : (missed.length ? '<button type="button" class="btn go" data-do="missed">' + (t.bad ? "Øv på " : "Ta ") + (t.bad ? (missed.length === 1 ? "bommen" : "bommene") : (missed.length === 1 ? "den" : "dem") + " du hoppet over") + icon("right") + "</button>" : "") +
        '<button type="button" class="btn' + (missed.length ? "" : " go") + '" data-do="again">Ta en økt til</button>' +
        (Engine.can ? '<button type="button" class="btn" data-do="play">Spill et parti</button>' : "");

    window.Play.news();

    // below: what has not stuck yet, or (until there is any) the most expensive moves you have played
    const weak = weakKeys();
    const price = function (k) { const s = item(k).src; return Coach.chance(s.cpBefore) - Coach.chance(s.cpAfter); };
    const dear = pool("m").filter(function (k) { return level(k) !== "known"; }).sort(function (a, b) { return price(b) - price(a); });
    const keys = (weak.length ? weak : dear).slice(0, 6);
    $("id-more").hidden = !keys.length;
    $("id-more-h").textContent = weak.length ? "Dette sitter ikke ennå" : "Dine dyreste trekk";
    $("id-more-p").textContent = weak.length ? "Du har bommet på disse. Tre riktige på rad, så er de ute av listen."
      : "Her tapte du mest i egne partier. Hva skulle du spilt?";
    $("id-cards").innerHTML = keys.map(function (key) {
      const d = describe(key);
      return '<button type="button" class="card" data-key="' + N.esc(key) + '">' + face(item(key).key) +
        "<b>" + move(d.title) + "</b><span>" + N.esc(d.sub) + "</span></button>";
    }).join("");
  }
  $("id-cta").addEventListener("click", function (e) {
    const b = e.target.closest("[data-do]");
    if (!b) return;
    if (b.dataset.do === "play") go("spill");
    else if (b.dataset.do === "missed") {
      const s = today();
      startQueue(s.keys.filter(function (_, i) { return s.results[i] && !s.results[i].ok; }), "idag");
    } else startSession(b.dataset.do === "again");
  });

  // ==================== Tren ====================

  function renderTrain() {
    const ids = ["all"].concat(Object.keys(REP));
    $("tr-filter").innerHTML = ids.map(function (id) {
      const name = id === "all" ? "Alle" : id === "accelerated_dragon" ? "Drage" : opening(id);
      return '<button type="button" data-op="' + id + '" aria-pressed="' + (id === filter) + '">' + N.esc(name) + "</button>";
    }).join("");

    $("modes").innerHTML = ["d", "t", "m", "b"].map(function (kind) {
      const keys = pool(kind, filter);
      if (!keys.length) return "";
      const due = keys.filter(isDue).length, fresh = keys.filter(function (k) { return level(k) === "new"; }).length;
      const known = keys.filter(function (k) { return level(k) === "known"; }).length;
      const facts = [];
      if (fresh) facts.push(plural(fresh, "ny", "nye"));
      if (known) facts.push(known + " sitter");
      const front = keys.find(isDue) || keys.find(function (k) { return level(k) === "new"; }) || keys[0];
      return row("free", kind, face(front), KIND[kind].many, KIND[kind].text,
        (due ? '<mark>' + due + " å repetere</mark>" : "") + (facts.length ? "<span>" + facts.join(", ") + "</span>" : ""));
    }).join("") + (GAMES.length ? row("games", "g", gameFace(GAMES[0]), KIND.g.many, KIND.g.text, "<span>" + plural(GAMES.length, "parti", "partier") + "</span>") : "");
  }
  function row(act, id, pic, title, text, facts) {
    return '<button type="button" class="row" data-act="' + act + '" data-id="' + N.esc(id) + '">' + pic +
      "<span class=\"row-t\"><b>" + title + "</b><span>" + text + '</span><span class="facts">' + facts + "</span></span>" + icon("right") + "</button>";
  }
  $("tr-filter").addEventListener("click", function (e) {
    const b = e.target.closest("[data-op]");
    if (!b) return;
    filter = b.dataset.op;
    write("cpt_filter", filter);
    renderTrain();
    $("tr-filter").querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
  });

  function shortName(g) { return g.white.split(",")[0] + " – " + g.black.split(",")[0]; }
  function renderGames() {
    $("games").innerHTML = GAMES.map(function (g) {
      return row("game", g.id, gameFace(g), N.esc(shortName(g)),
        g.color === "w" ? "Du har hvit (" + g.wElo + ")." : "Du har svart (" + g.bElo + ").",
        "<span>" + N.esc(opening(g.opening)) + ", " + Math.ceil(g.sans.length / 2) + " trekk</span>");
    }).join("");
  }

  document.addEventListener("click", function (e) {
    const b = e.target.closest("[data-act], .card, .cell.done, .weak");
    if (!b) return;
    const act = b.dataset.act;
    if (act === "free") startFree(b.dataset.id);
    else if (act === "games") go("partier");
    else if (act === "game") startGame(b.dataset.id);
    else if (act === "weak") {          // a line and its plan quiz are one exercise
      startQueue(Array.from(new Set(weakKeys().map(function (k) { return item(k).key; }))).slice(0, 12), view);
    }
    else if (act === "settings") openSettings();
    else if (b.dataset.key) startQueue([b.dataset.key], view);
  });

  // ==================== Fremgang ====================

  function renderProgress() {
    window.Play.progress();
    const p = P.get(), tries = p.totals.attempts, pct = tries ? Math.round(100 * p.totals.correct / tries) : null;
    const fig = function (v, label) { return "<div><b>" + v + "</b><span>" + label + "</span></div>"; };
    $("fr-figs").innerHTML = fig(pct === null ? "–" : pct + " %", "treffsikkerhet") + fig(p.totals.solved, "løst") +
      fig(p.streak.best, "beste rekke") + fig((p.sessions || {}).total || 0, "økter");

    // the map: one square per exercise
    const count = { known: 0, going: 0, weak: 0, "new": 0 };
    $("fr-map").innerHTML = ["d", "t", "m", "b"].map(function (kind) {
      const keys = pool(kind), known = keys.filter(function (k) { return level(k) === "known"; }).length;
      if (!keys.length) return "";
      const order = { known: 0, going: 1, weak: 2, "new": 3 };
      const lv = keys.map(level).sort(function (a, b) { return order[a] - order[b]; });
      lv.forEach(function (l) { count[l]++; });
      return '<div class="map"><h3>' + KIND[kind].many + "<span>" + known + " av " + keys.length + ' sitter</span></h3><div class="sq" aria-hidden="true">' +
        lv.map(function (l) { return '<i class="lv-' + l + '"></i>'; }).join("") + "</div></div>";
    }).join("");
    $("fr-key").innerHTML = [["known", "sitter"], ["going", "på vei"], ["weak", "må øves"], ["new", "ikke prøvd"]]
      .map(function (x) { return "<span><i class=\"lv-" + x[0] + '"></i>' + count[x[0]] + " " + x[1] + "</span>"; }).join("");

    const weak = weakKeys();
    $("fr-weak").innerHTML = weak.length
      ? weak.slice(0, 8).map(function (key) {
        const r = p.srs[key], d = describe(key);
        return '<button type="button" class="weak" data-key="' + N.esc(key) + '">' + face(item(key).key) +
          "<span><b>" + move(d.title) + "</b><span>" + N.esc(d.sub) + '</span></span><span class="need" aria-label="' + r.streak + ' av 3 riktige på rad">' +
          [0, 1, 2].map(function (i) { return "<i" + (i < r.streak ? ' class="on"' : "") + "></i>"; }).join("") + "</span></button>";
      }).join("")
      : '<p class="note">' + (tries ? "Ingenting akkurat nå. Det du bommer på, havner her til du har klart det tre ganger på rad."
        : "Når du har trent litt, ser du her hva du bommer på.") + "</p>";
    $("b-weak").hidden = weak.length < 2;

    const bar = function (label, b) {
      const n = b ? b.attempts : 0, ok = n ? Math.round(100 * b.correct / n) : 0;
      return '<div class="barr"><span>' + N.esc(label) + "</span><i><i style=\"width:" + ok + '%"></i></i><b>' + (n ? ok + " %" : "–") + "</b></div>";
    };
    $("fr-acc").hidden = !tries;
    $("fr-open").innerHTML = Object.keys(REP).map(function (id) { return bar(opening(id), p.byOpening[id]); }).join("");
    $("fr-mode").innerHTML = Object.keys(KIND).map(function (k) { return bar(KIND[k].many, p.byMode[KIND[k].mode]); }).join("");
  }

  // ==================== settings, messages, getting around ====================

  function openSettings() {
    const pref = window.Theme.pref();
    document.querySelectorAll("[name=theme]").forEach(function (r) { r.checked = r.value === pref; });
    $("reset-ask").hidden = true;
    askLoad(false);
    $("settings").showModal();
  }
  document.querySelectorAll("[name=theme]").forEach(function (r) {
    r.addEventListener("change", function () { window.Theme.set(r.value); });
  });
  $("settings").addEventListener("click", function (e) {      // a tap outside closes it
    if (e.target === $("settings") || e.target.closest("[data-close]")) $("settings").close();
  });
  $("b-reset").addEventListener("click", function () { $("reset-ask").hidden = false; $("b-reset").hidden = true; $("b-keep").focus(); });
  $("b-keep").addEventListener("click", function () { $("reset-ask").hidden = true; $("b-reset").hidden = false; });
  $("b-wipe").addEventListener("click", function () {
    const old = [P.KEY, SESSION].map(function (k) { return [k, localStorage.getItem(k)]; });
    P.reset();
    session = newSession();
    $("settings").close();
    route();
    toast("Fremgangen er slettet", "Angre", function () {
      old.forEach(function (x) { if (x[1]) localStorage.setItem(x[0], x[1]); });
      P.load();
      session = read(SESSION);
      route();
    });
  });

  // ---------- a copy of everything, as a file ----------
  const MINE = /^(cpt_|trainer-theme$)/;  // other apps on the same address have keys of their own
  function pack() {
    const data = {};
    Object.keys(localStorage).filter(function (k) { return MINE.test(k); }).forEach(function (k) { data[k] = localStorage.getItem(k); });
    return new File([JSON.stringify({ app: "chess-trainer", date: dateKey(), data: data })], "sjakktrener-" + dateKey() + ".txt", { type: "text/plain" });
  }
  $("b-save").addEventListener("click", async function () {
    const file = pack(), touch = window.matchMedia("(pointer: coarse)").matches;
    if (touch && navigator.canShare && navigator.canShare({ files: [file] })) {        // on a phone: "Arkiver i Filer", mail ...
      try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === "AbortError") return; }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(URL.revokeObjectURL, 20000, a.href);
    toast("Kopien heter " + file.name);
  });
  let copy = null;
  function askLoad(on) { $("load-ask").hidden = !on; $("b-reset").hidden = on; }
  $("b-load").addEventListener("click", function () { $("load-file").click(); });
  $("load-file").addEventListener("change", async function () {
    const f = $("load-file").files[0];
    if (!f) return;
    try {
      copy = JSON.parse(await f.text());
      const p = JSON.parse(copy.data.cpt_progress || "null"), games = JSON.parse(copy.data.cpt_games || "[]");
      if (copy.app !== "chess-trainer") throw new Error();
      $("load-text").innerHTML = "<b>Bruke kopien fra " + N.esc(N.date(copy.date)) + "?</b> Den har " + plural(p ? +p.totals.solved : 0, "løst oppgave", "løste oppgaver") +
        (games.length ? " og " + plural(games.length, "parti", "partier") : "") + ", og erstatter det som ligger her nå.";
      askLoad(true);
      $("b-load-no").focus();
    } catch (e) { toast("Den filen er ikke en kopi fra appen"); }
    $("load-file").value = "";
  });
  $("b-load-no").addEventListener("click", function () { askLoad(false); });
  $("b-load-yes").addEventListener("click", function () {
    Object.keys(localStorage).filter(function (k) { return MINE.test(k); }).forEach(function (k) { localStorage.removeItem(k); });
    Object.keys(copy.data).filter(function (k) { return MINE.test(k); }).forEach(function (k) { localStorage.setItem(k, String(copy.data[k])); });
    location.hash = "fremgang";
    location.reload();
  });
  // An installed app asks the browser not to clear its storage when space runs low.
  if ((navigator.standalone || window.matchMedia("(display-mode: standalone)").matches) && navigator.storage && navigator.storage.persist) navigator.storage.persist();

  let toastTimer = 0;
  function toast(text, action, fn) {
    const el = $("toast");
    el.textContent = text;
    if (action) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = action;
      b.addEventListener("click", function () { el.hidden = true; fn(); });
      el.appendChild(b);
    }
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, action ? 6000 : 3200);
  }

  // The places. draw(from) fills one in; ok() says whether there is anything to show there now, and home
  // where to go if not; leave() stops what is going on; key(k, dir, e) gets the keyboard and says if it
  // used it. tab: the one lit in the menu. full: no menu there on a phone.
  const VIEWS = {
    idag: { draw: renderToday, tab: "idag" },
    tren: { draw: renderTrain, tab: "tren" },
    partier: { draw: renderGames, tab: "tren" },
    fremgang: { draw: renderProgress, tab: "fremgang" },
    trening: {
      draw: load, ok: function () { return !!round; }, home: "idag", full: true,
      get tab() { return VIEWS[round.back].tab; },
      leave: function () {
        tick++;
        haltDemo();
        if (run.phase === "done") round = null;     // answered: Forward must not ask it again
        run.phase = "off";
      },
      key: function (k, dir, e) {
        if (dir) { if (run.log.length) look((run.view === null ? run.log.length : run.view) + dir); }
        else if (k === "n" || (k === "enter" && e.target === document.body)) {
          if (run.phase === "done" || (k === "n" && round.type === "free")) next();
        } else if (k === "h") hint();
        else return false;
        return true;
      },
    },
  };
  let view = "";

  // On an iPhone home-screen app a page history would let an edge swipe leave the board, so
  // there each place replaces the last one. Everywhere else the Back button works as usual.
  const noHistory = navigator.standalone === true;
  function go(v) {
    if (location.hash === "#" + v) route();
    else if (noHistory) location.replace("#" + v);
    else location.hash = v;
  }
  function route() {
    let v = location.hash.slice(1);
    if (!VIEWS[v]) v = "idag";
    else if (VIEWS[v].ok && !VIEWS[v].ok()) v = VIEWS[v].home;
    const from = view, V = VIEWS[v];
    if (from && from !== v && VIEWS[from].leave) VIEWS[from].leave();
    if (v !== from && $("settings").open) $("settings").close();
    view = v;
    document.body.dataset.view = v;
    document.body.classList.toggle("full", !!V.full);
    Object.keys(VIEWS).forEach(function (id) { $("v-" + id).hidden = id !== v; });
    document.querySelectorAll(".nav a").forEach(function (a) {
      if (a.dataset.tab === V.tab) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    V.draw(from);
    window.scrollTo(0, 0);
    const h = from && v !== from && $("v-" + v).querySelector("h1[tabindex]");
    if (h) h.focus({ preventScroll: true });
  }
  window.addEventListener("hashchange", route);
  document.addEventListener("click", function (e) {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    e.preventDefault();
    go(a.getAttribute("href").slice(1));
  });
  document.addEventListener("visibilitychange", function () { // the app may have slept past midnight
    if (!document.hidden && view === "idag") renderToday();
  });

  // N or Enter: next. H: hint. Arrows: step through the moves.
  document.addEventListener("keydown", function (e) {
    if (e.ctrlKey || e.altKey || e.metaKey || $("settings").open || !VIEWS[view].key) return;
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    const dir = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (VIEWS[view].key(e.key.toLowerCase(), dir, e)) e.preventDefault();
  });

  // ==================== the tools for play.js, which starts the app ====================

  window.App = {
    START: START, REP: REP, VIEWS: VIEWS, $: $, icon: icon, move: move, plural: plural, read: read, write: write, opening: opening,
    uciOf: uciOf, within: within, kingOf: kingOf, targets: targets, drawMoves: drawMoves, wireMoves: wireMoves, playOut: playOut, bar: bar,
    row: row, face: face, level: level, item: item, pool: pool, startQueue: startQueue, toast: toast, go: go,
    get view() { return view; },
    redraw: function () { VIEWS[view].draw(view); },
    ownMistakes: ownMistakes,
    start: function () {
      ownMistakes();
      route();
      document.body.classList.add("ready");
    },
  };
})();
