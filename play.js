"use strict";

/*
 * play.js — everything under Spill. Loaded last; it starts the app.
 *
 *   spill          set up a game, pick an old one, fetch from chess.com
 *   parti          the game being played against Stockfish
 *   gjennomgang    one finished game: the turning points, the curve, every move
 *   brett          a free board for two hands
 *
 * Also what the games have to say on the other pages: window.Play.news() on I dag and
 * window.Play.progress() on Fremgang.
 *
 * localStorage: cpt_prefs (level, colour ...), cpt_game (the game being played),
 * cpt_user (the name on chess.com), cpt_play (the free board). The finished games are in games.js.
 */
(function () {
  const A = window.App, N = window.Norsk, Chess = window.Chess, Board = window.Board;
  const Engine = window.Engine, Coach = window.Coach, Games = window.Games;
  const REP = A.REP, START = A.START, $ = A.$, icon = A.icon, move = A.move;

  const BLUNDER = 15;                   // points of winning chance; the same limit as in Coach.review
  const DEEP = 20;                      // how far the engine looks at a position you have stopped at
  const other = function (c) { return c === "w" ? "b" : "w"; };
  const entry = function (m) {          // a chess.js move, as the move lists want it
    const f = m.before.split(" ");
    return { san: m.san, from: m.from, to: m.to, before: m.before, after: m.after, color: m.color, no: f[5] };
  };
  const checked = function (e) { return e && /[+#]$/.test(e.san) ? A.kingOf(e.after) : null; };
  function say(el, tone, title, body, aside) {
    const ic = { ok: "check", bad: "cross", hint: "bulb", info: "eye" }[tone];
    el.className = "say" + (tone ? " " + tone : "");
    el.innerHTML = tone ? icon(ic) + "<div>" + (aside ? '<div class="say-t"><b>' + title + "</b>" + aside + "</div>" : "<b>" + title + "</b>") + (body ? "<p>" + body + "</p>" : "") + "</div>" : "";
  }
  function show(root, now) {            // the buttons that belong to what is going on
    root.querySelectorAll("[data-in]").forEach(function (b) { b.hidden = b.dataset.in.split(" ").indexOf(now) < 0; });
  }
  function side(el, color) { el.innerHTML = '<svg viewBox="0 0 40 40" aria-hidden="true"><use href="#p-' + color + 'k"/></svg>'; }

  // ==================== Spill ====================

  const prefs = Object.assign({ level: 4, color: "r", op: "", coach: true, beaten: 0 }, A.read("cpt_prefs"));
  if (!REP[prefs.op]) prefs.op = "";
  prefs.level = Math.min(Coach.LEVELS.length, Math.max(1, +prefs.level || 4));
  function savePrefs() { A.write("cpt_prefs", prefs); }

  let user = A.read("cpt_user");        // { name, checked } on chess.com
  // Games fetched before the app knew about chess.com's own accuracy: ask for it as soon as we can.
  if (user && Games.list.some(function (g) { return g.src === "c" && g.acc === undefined; })) user.checked = 0;
  let note = null, fetching = false;    // what came of the last fetch: { tone, text }
  let switching = false;                // the name is being changed
  let shown = 8;                        // how many games the list shows

  function radio(name, value, label) {
    return '<label><input type="radio" name="' + name + '" value="' + value + '"><span>' + label + "</span></label>";
  }
  $("pl-level").innerHTML = Coach.LEVELS.map(function (L, i) { return radio("level", i + 1, i + 1); }).join("");
  $("pl-color").innerHTML = radio("color", "w", "Hvit") + radio("color", "r", "Trekk lodd") + radio("color", "b", "Svart");
  $("pl-op").innerHTML = radio("op", "", "Fri") + Object.keys(REP).map(function (id) {
    return radio("op", id, id === "accelerated_dragon" ? "Drage" : N.esc(REP[id].name));
  }).join("");

  function drawForm() {
    const form = $("pl-new"), op = REP[prefs.op], color = op ? op.userColor : prefs.color;
    const choose = function (name, value) { form.elements[name].forEach(function (r) { r.checked = r.value === String(value); }); };
    choose("level", prefs.level);
    choose("op", prefs.op);
    choose("color", color);
    form.elements.color.forEach(function (r) { r.disabled = !!op; });    // the opening decides the colour
    form.elements.coach.checked = prefs.coach;
    $("pl-level").querySelectorAll("label").forEach(function (l, i) { l.classList.toggle("beaten", i < prefs.beaten); });
    $("pl-lv").innerHTML = "<b>Nivå " + prefs.level + ".</b> " + Coach.LEVELS[prefs.level - 1].text;
    const c = new Chess();              // on a wide screen: where it leads
    let nodes = op ? op.tree : [], m = null;
    while (nodes && nodes.length && c.history().length < 8) { m = c.move(nodes[0].san); nodes = nodes[0].children; }
    $("pl-pic").innerHTML = Board.mini(c.fen(), { flip: color === "b", last: m ? [m.from, m.to] : [] });
    $("pl-op-p").textContent = op ? "Stockfish følger variantene du øver på, så lenge de varer." : "";
  }
  $("pl-new").addEventListener("change", function () {
    const f = $("pl-new").elements;
    prefs.level = +f.level.value;
    prefs.op = f.op.value;
    if (!prefs.op && !f.color[0].disabled) prefs.color = f.color.value;
    prefs.coach = f.coach.checked;
    savePrefs();
    drawForm();
  });
  // On the buttons, not on "submit": a locked-down frame never lets a form get that far. Enter in a
  // field presses the button as well.
  $("pl-go").addEventListener("click", function (e) {
    e.preventDefault();
    const op = REP[prefs.op];
    startGame({ color: op ? op.userColor : prefs.color, op: prefs.op });
  });

  function renderLobby() {
    $("pl-now").hidden = !game;
    $("pl-new").hidden = !!game || !Engine.can;
    $("pl-not").hidden = Engine.can;
    if (game) {
      const c = new Chess(game.fen || START);
      let m = null;
      game.sans.forEach(function (s) { m = c.move(s); });
      $("pl-now").innerHTML = Board.mini(c.fen(), { flip: game.color === "b", last: m ? [m.from, m.to] : [] }) +
        "<div><b>Partiet ditt mot nivå " + game.level + "</b><p>" + (game.sans.length ? N.esc(nameOf(game)) + ", trekk " + c.fen().split(" ")[5] + ". " : "") +
        (c.turn() === game.color ? "Det er ditt trekk." : "Stockfish skal trekke.") + "</p></div>" +
        '<button type="button" class="btn go" data-play="resume">Fortsett partiet' + icon("right") + "</button>" +
        '<button type="button" class="btn" data-play="resign">Gi opp</button>';
    } else drawForm();
    drawSource();
    drawList();
    checkQuietly();
  }
  function nameOf(g) { return g.fen ? "Egen stilling" : Coach.opening(g.sans, g.color).name; }

  // ---------- the games you have played ----------
  function when(at) {
    const d = new Date(at), days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 864e5);
    if (days < 2) return days < 1 ? "i dag" : "i går";
    return d.toLocaleDateString("nb-NO", { day: "numeric", month: "long", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
  }
  function foe(g) { return g.src === "s" ? "nivå " + g.level : g.opp; }
  function title(g) { return { w: "Seier mot ", d: "Remis mot ", l: "Tap mot " }[g.res] + foe(g); }
  function count(g) { return Math.ceil(g.sans.split(" ").length / 2) + " trekk"; }
  function toLearn(g) {                 // the turning points you do not know yet, as exercise keys
    return !g.rev ? [] : g.rev.bad.map(function (b) { return "m:" + g.id + "-" + b.i; }).filter(function (k) { return A.item(k) && A.level(k) !== "known"; });
  }
  // Accuracy: [you, them], from chess.com when they have worked it out, with a decimal as they show it.
  function accOf(g) { return g.acc || g.rev.acc; }
  function pct(g, i) {                  // our own figure for a game from there is only close to what they would say
    return g.acc ? g.acc[i].toFixed(1).replace(".", ",") + " %" : (g.src === "c" ? "ca. " : "") + g.rev.acc[i] + " %";
  }
  function status(g) {
    const n = toLearn(g).length;
    if (g.rev) return "<span>Nøyaktighet " + pct(g, 0) + "</span>" + (n ? "<mark>" + n + " å øve på</mark>" : "");
    if (Games.busy && Games.busy.id === g.id) return '<span class="going"><i style="width:' + Math.round(100 * Games.busy.part) + '%"></i></span><span>Ser gjennom partiet</span>';
    return "<span>" + (Games.waiting(g.id) ? "Står i kø" : Engine.can ? "Ikke sett gjennom" : "") + "</span>";
  }
  function drawList() {
    const all = Games.list, end = function (g) { return (g.end || "").split(" "); };
    const top = all.length <= shown + 3 ? all.length : shown;       // no button for the last one or two
    $("pl-list").innerHTML = all.slice(0, top).map(function (g) {
      const e = end(g), last = e[1] ? [e[1].slice(0, 2), e[1].slice(2)] : [];
      return A.row("review", g.id, Board.mini(e[0], { flip: g.color === "b", last: last }), N.esc(title(g)),
        N.esc(g.name) + ", " + count(g) + ", " + when(g.at), status(g));
    }).join("");
    $("pl-more").hidden = all.length <= top;
    $("pl-more").textContent = "Vis flere (" + (all.length - top) + ")";
    $("pl-empty").hidden = !!all.length;
    $("pl-free").innerHTML = A.row("brett", "", Board.mini(free.log.length ? free.log[free.log.length - 1].after : START), "Fritt brett", "Flytt for begge sider og prøv ut det du vil.", "");
  }
  function drawBusy() {                 // only the bar has moved
    const row = Games.busy && $("pl-list").querySelector('[data-id="' + Games.busy.id + '"] .facts'), bar = row && row.querySelector(".going i");
    if (bar) bar.style.width = Math.round(100 * Games.busy.part) + "%";
  }
  $("pl-more").addEventListener("click", function () { shown += 20; drawList(); });

  // ---------- chess.com ----------
  function drawSource() {
    $("cc-form").hidden = !!user && !switching;
    $("cc-on").hidden = !$("cc-form").hidden;
    if (user) $("cc-who").textContent = user.name;
    $("cc-get").disabled = $("cc-go").disabled = fetching;
    const busy = note && note.tone !== "bad" && !fetching && Games.busy && Games.list.some(function (g) { return g.src === "c" && !g.rev; });
    say($("cc-note"), note ? note.tone : null, note ? note.title : "", !note ? "" : !busy ? note.text
      : (note.text || "Stockfish ser fortsatt gjennom de forrige.") + " Appen må være åpen imens.");
  }
  async function fetchGames(name, quiet) {
    if (fetching) return;
    const anew = !!user && user.name.toLowerCase() !== name.trim().toLowerCase();
    fetching = true;
    if (!quiet) note = { tone: "info", title: "Henter partiene …", text: "" };
    changed();
    try {
      const n = await Games.fetch(name, anew);
      switching = false;
      user = { name: name.trim(), checked: Date.now() };
      A.write("cpt_user", user);
      note = n.games ? { tone: "ok", title: "Hentet " + A.plural(n.games, "nytt parti", "nye partier"), text: Engine.can ? "Stockfish ser gjennom dem nå. Feilene dine blir til oppgaver." : "" }
        : quiet ? note : { tone: "info", title: "Ingen nye partier siden sist", text: n.acc ? "Nøyaktigheten fra chess.com er oppdatert." : "" };
      resume();
    } catch (e) {
      if (!quiet) note = { tone: "bad", title: "Det gikk ikke", text: N.esc(e.message) };
      if (user) { user.checked = Date.now() - 2.5 * 36e5; A.write("cpt_user", user); }        // try again in half an hour
    }
    fetching = false;
    A.ownMistakes();
    changed();
  }
  function checkQuietly() {             // look for new games now and then, without a word if it fails
    if (user && !fetching && Date.now() - (user.checked || 0) > 3 * 36e5) fetchGames(user.name, true);
  }
  function resume() {                   // the reviews still to be done, newest first
    if (Engine.can) Games.review(Games.list.filter(function (g) { return !g.rev; }).slice(0, 20).map(function (g) { return g.id; }));
  }
  $("cc-go").addEventListener("click", function (e) { e.preventDefault(); $("cc-name").blur(); fetchGames($("cc-name").value); });
  $("cc-get").addEventListener("click", function () { fetchGames(user.name); });
  $("cc-off").addEventListener("click", function () {
    switching = true;
    note = null;
    drawSource();
    $("cc-name").value = user.name;
    $("cc-name").focus();
  });

  // Something about the games has changed; "part" is only how far the review has come.
  function changed(what) {
    if (what !== "part") A.ownMistakes();
    if (A.view === "spill") { if (what === "part") drawBusy(); else { drawSource(); drawList(); } }
    else if (A.view === "idag") news();
    else if (A.view === "gjennomgang") { if (rv.g && (!rv.g.rev || what !== "part")) freshen(); }
    else if (A.view === "parti" && live.phase === "over") verdict();
  }
  Games.onchange = changed;

  // ==================== the game ====================

  const GAME = "cpt_game";
  let game = A.read(GAME);              // { id, level, color, coach, op, fen, sans, sec, helped }, or null
  let last = null;                      // the finished one that is still on the board, as in Games
  // phase: mine | think | check (looking over your move) | warn | stuck (no engine) | over
  const live = { chess: null, log: [], view: null, phase: "", turn: 0, began: 0, demo: null, hint: null, said: null };
  let tick = 0;                         // bumped to call off everything that is waiting

  const gb = new Board($("ga-board"), {
    canPick: function (sq) {
      const p = live.chess.get(sq);
      return live.phase === "mine" && live.view === null && !live.demo && !!p && p.color === game.color;
    },
    targets: function (sq) { return A.targets(live.chess, sq); },
    onMove: mine,
    describe: N.square,
  });

  function startGame(o) {
    const color = o.color === "r" ? (Math.random() < .5 ? "w" : "b") : o.color;
    game = { id: "s" + Date.now(), level: prefs.level, color: color, coach: prefs.coach, op: o.op || "", fen: o.fen || "", sans: [], sec: [], helped: false };
    last = null;
    A.write(GAME, game);
    A.go("parti");
  }

  function drawGame() {
    const g = game || last;
    live.chess = new Chess(g.fen || START);
    live.log = [];
    live.view = live.demo = live.said = null;
    const sans = game ? game.sans : last.sans.split(" ");
    const good = sans.every(function (s) { try { live.log.push(entry(live.chess.move(s))); return true; } catch (e) { return false; } });
    if (!good && game) game.sans = live.log.map(function (e) { return e.san; });
    side($("ga-side"), g.color);
    put(false);
    if (game) { Engine.warm(); turn(); } else { live.phase = "over"; verdict(); }
  }
  function put(animate) {               // the live position, or the one being looked back at
    const g = game || last, n = live.view === null ? live.log.length : live.view, e = live.log[n - 1];
    gb.set(e ? e.after : g.fen || START, { flip: g.color === "b", animate: animate, last: e ? [e.from, e.to] : [], check: checked(e) });
  }
  function add(m) {
    const e = entry(live.chess.move(m));
    live.log.push(e);
    live.view = live.hint = null;
    game.sans.push(e.san);
    A.write(GAME, game);
    put();
  }

  function ending(c) {
    if (c.isCheckmate()) return { res: c.turn() === game.color ? "l" : "w", how: "checkmated" };
    if (c.isStalemate()) return { res: "d", how: "stalemate" };
    if (c.isInsufficientMaterial()) return { res: "d", how: "insufficient" };
    if (c.isThreefoldRepetition()) return { res: "d", how: "repetition" };
    if (c.isDraw()) return { res: "d", how: "50move" };
    return null;
  }
  function turn() {                     // whose move is it?
    const end = ending(live.chess);
    if (end) { finish(end); return; }
    if (live.chess.turn() !== game.color) { answer(); return; }
    live.phase = "mine";
    live.began = Date.now();
    const fen = live.chess.fen();       // begin thinking about it before you do, so that the coach answers at once
    if (game.coach) Engine.look(fen, { depth: 14, ms: 900, rank: 1, tag: "game" });
    drawPlay();
  }

  // Where the game stands in the opening you chose: the moves of your repertoire from here, or null outside it.
  function book() {
    let nodes = game.op && REP[game.op] ? REP[game.op].tree : null;
    game.sans.every(function (san) {
      const n = nodes && nodes.find(function (x) { return x.san === san; });
      nodes = n ? n.children || [] : null;
      return !!n;
    });
    return nodes;
  }

  async function answer() {
    const t = ++tick, begun = Date.now(), lines = book();
    live.phase = "think";
    drawPlay();
    let m = null;
    if (lines && lines.length) m = lines[Math.floor(Math.random() * lines.length)].san;
    else {
      const uci = await Coach.reply(Engine.look, live.chess, game.level, { look: { tag: "game" } });
      if (t !== tick) return;
      if (!uci) { live.phase = "stuck"; drawPlay(); return; }
      m = { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] };
      if (lines && game.sans.length > 1) live.said = { tone: "info", title: "Her slutter varianten", body: "Fra nå av må du finne trekkene selv." };
    }
    setTimeout(function () {            // nobody answers in no time at all
      if (t !== tick) return;
      add(m);
      turn();
    }, Math.max(0, 500 + Math.random() * 500 - (Date.now() - begun)));
  }

  function mine(from, to, promotion) {
    const fen = live.chess.fen(), c = new Chess(fen), m = c.move({ from: from, to: to, promotion: promotion });
    const lines = book(), planned = lines && lines.length ? lines : null;
    const inBook = planned && planned.some(function (n) { return n.san === m.san; });
    live.said = null;
    if (!game.coach || !Engine.can || c.isGameOver() || inBook) { settle(m, planned, inBook); return; }
    const t = ++tick;
    live.phase = "check";
    gb.hold(from, to);
    drawPlay();
    A.within(2500, Coach.compare(Engine.look, fen, A.uciOf(m), { tag: "game" })).then(function (r) {
      if (t !== tick) return;
      if (!r || r.drop < BLUNDER) { settle(m, planned, inBook); return; }
      const w = Coach.why({ fen: fen, move: A.uciOf(m), reply: r.reply, cp: r.cp, mate: r.mate, was: r.best.cp });
      live.phase = "warn";
      live.said = { tone: "bad", title: "Sikker på " + move(m.san) + "?", body: move(w.text), fen: fen, line: w.line };
      live.held = function () { settle(m, planned, inBook); };
      drawPlay();
    });
  }
  function settle(m, planned, inBook) {
    game.sec.push(Math.min(999, Math.round((Date.now() - live.began) / 1000)));
    live.said = planned && !inBook ? { tone: "info", title: "Du gikk din egen vei", body: "I varianten din spiller du <b>" + move(planned[0].san) + "</b> her." } : null;
    add({ from: m.from, to: m.to, promotion: m.promotion });
    turn();
  }

  function finish(end) {
    tick++;
    Engine.drop("game");
    const n = game.sans.length, L = game.level, counts = !game.fen && n >= 20;
    live.phase = "over";
    let next = "";
    if (end.res === "w" && game.helped && !game.fen) next = L < Coach.LEVELS.length ? "Klarer du det uten å angre eller få hint, går du opp et nivå." : "";
    else if (end.res === "w" && !game.fen) {
      prefs.beaten = Math.max(prefs.beaten, L);
      if (L < Coach.LEVELS.length) { if (prefs.level === L) prefs.level = L + 1; next = "Neste gang møter du nivå " + prefs.level + "."; }
    } else if (end.res === "l" && counts && L > 1) {
      if (prefs.level === L) prefs.level = L - 1;
      next = "Neste gang møter du nivå " + prefs.level + ".";
    }
    savePrefs();
    last = {
      id: game.id, src: "s", at: Date.now(), color: game.color, level: L, opp: "Stockfish", res: end.res, how: end.how,
      sans: game.sans.join(" "), fen: game.fen || undefined, sec: game.sec, helped: game.helped,
    };
    live.next = next;
    game = null;
    try { localStorage.removeItem(GAME); } catch (e) { /* storage off */ }
    if (n >= 6) {
      Games.add(last);
      Games.save();
      if (Engine.can) Games.review([last.id], true);
    } else last.short = true;
    changed();
  }

  function verdict() {                  // what is said when it is over
    const g = Games.get(last.id) || last, foe = "nivå " + g.level;
    const how = { checkmated: "Sjakkmatt. ", stalemate: "Patt. ", insufficient: "For få brikker til å sette matt. ", repetition: "Samme stilling tre ganger. ", "50move": "Femti trekk uten slag. ", resigned: "" }[g.how] || "";
    const text = how + (g.res === "w" ? "Du slo " + foe + (g.helped ? ", med litt hjelp." : ".") : g.res === "d" ? "Remis mot " + foe + "." : g.how === "resigned" ? "Du ga opp mot " + foe + "." : cap(foe) + " vant denne gangen.");
    live.said = { tone: g.res === "w" ? "ok" : "info", title: text, body: live.next || "" };
    drawPlay();
    let more = "";
    if (g.rev) {
      const n = g.rev.bad.length;
      more = "<p>Du spilte med " + pct(g, 0) + " nøyaktighet." + (n ? " " + (n === 1 ? "Ett trekk" : n + " trekk") + " er verdt å se på igjen." : " Ingen store feil. Sterkt.") + "</p>";
    } else if (Games.busy && Games.busy.id === g.id) {
      more = '<p class="wait"><span class="going"><i style="width:' + Math.round(100 * Games.busy.part) + '%"></i></span>Ser gjennom partiet …</p>';
    }
    $("ga-more").innerHTML = more;
  }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  function undo() {
    if (!live.log.length) return;
    tick++;
    Engine.drop("game");
    game.helped = true;
    do {                                // back to your own last move
      live.chess.undo();
      const e = live.log.pop();
      game.sans.pop();
      if (e.color === game.color) { game.sec.pop(); break; }
    } while (live.log.length);
    live.said = live.view = live.hint = null;
    A.write(GAME, game);
    put();
    turn();
  }
  function canUndo() { return !!game && live.log.some(function (e) { return e.color === game.color; }); }

  async function hint() {               // first which piece, then the move
    if (live.phase !== "mine" || live.view !== null) return;
    const fen = live.chess.fen(), t = tick, again = live.hint === fen;
    const r = await Engine.look(fen, { depth: 14, ms: 900, tag: "game" });
    if (t !== tick || live.phase !== "mine" || live.chess.fen() !== fen) return;
    if (!r || !r.lines[0].pv.length) { live.said = { tone: "info", title: "Ikke noe hint akkurat nå", body: "Stockfish svarer ikke." }; drawPlay(); return; }
    const b = r.lines[0], from = b.pv[0].slice(0, 2), to = b.pv[0].slice(2, 4), p = live.chess.get(from);
    game.helped = true;
    A.write(GAME, game);
    live.hint = fen;
    live.said = again ? { tone: "hint", title: move(Coach.sans(fen, b.pv, 1)) + " " + (Coach.point({ fen: fen, pv: b.pv, cp: b.cp, mate: b.mate }) || "er best her"), body: "" }
      : { tone: "hint", title: "Hint", body: "Se på " + N.piece(p.type, true) + " på " + from + ". Trykk en gang til for å se trekket." };
    gb.mark([[from, "hint"]]);
    if (again) gb.arrows([[from, to, "hint"]]);
    drawPlay();
  }

  function resign() {
    const old = game, was = prefs.level;
    finish({ res: "l", how: "resigned" });
    A.redraw();
    A.toast("Du ga opp partiet", "Angre", function () {
      Games.remove(old.id);
      prefs.level = was;
      savePrefs();
      game = old;
      last = null;
      A.write(GAME, game);
      if (A.view === "parti") A.redraw(); else A.go("parti");
    });
  }

  function material() {                 // how many points you are ahead
    const V = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }, me = (game || last).color;
    const e = live.log[(live.view === null ? live.log.length : live.view) - 1], fen = e ? e.after : (game || last).fen || START;
    let sum = 0;
    for (const c of fen.split(" ")[0]) { const v = V[c.toLowerCase()]; if (v) sum += (c === c.toLowerCase() ? "b" : "w") === me ? v : -v; }
    return sum;
  }

  function drawPlay() {
    const g = game || last, prev = live.log[live.log.length - 1], ph = live.phase, over = ph === "over", sum = material();
    $("ga-ask").innerHTML = live.demo ? "Slik kan det gå"
      : live.view !== null ? "Du ser på et tidligere trekk"
      : over ? { w: "Du vant!", d: "Remis", l: "Du tapte" }[g.res]
      : ph === "think" ? "Nivå " + g.level + " tenker …"
      : ph === "stuck" ? "Stockfish svarer ikke"
      : ph === "warn" ? "Tenk deg om en gang til"
      : prev ? (checked(prev) ? "Sjakk med " : (prev.color === "w" ? "Hvit" : "Svart") + " spilte ") + move(prev.san) + ". Ditt trekk?"
      : "Du har " + (g.color === "w" ? "hvit" : "svart") + ". Første trekk?";
    $("ga-title").textContent = "Mot nivå " + g.level;
    $("ga-about").textContent = [live.log.length ? nameOf({ fen: g.fen, sans: live.log.map(function (e) { return e.san; }), color: g.color }) : g.op ? REP[g.op].name : "Nytt parti"]
      .concat(prev ? "trekk " + prev.no : []).join(" · ");
    $("ga-mat").hidden = !sum;
    $("ga-mat").textContent = (sum > 0 ? "+" : "−") + Math.abs(sum);
    $("ga-mat").setAttribute("aria-label", "Du ligger " + Math.abs(sum) + " poeng " + (sum > 0 ? "foran" : "bak") + " i brikker");
    A.drawMoves($("ga-moves"), live.log, live.view === null ? live.log.length : live.view, !!live.log.length);
    const s = ph === "stuck" ? { tone: "bad", title: "Stockfish er ikke på plass", body: "Den hentes over nettet den første gangen. Partiet ditt er lagret." } : live.said;
    say($("ga-say"), s && s.tone, s && s.title, s && s.body);
    if (!over) $("ga-more").innerHTML = s && s.line ? '<button type="button" class="link" data-play="demo">' + icon("play") + (live.demo ? "Stopp" : "Vis på brettet") + "</button>" : "";
    show($("ga-act"), ph);
    $("ga-resign").hidden = over;
    $("ga-undo").disabled = ph === "check" || !canUndo();
    $("ga-hint").disabled = ph !== "mine" || live.view !== null;
    if (over) $("ga-review").hidden = !!g.short;
    if (over) $("ga-again").classList.toggle("go", !!g.short);
  }

  function takeBack() {                 // the warning was heeded
    game.helped = true;
    A.write(GAME, game);
    live.said = live.held = null;
    live.phase = "mine";
    put();
    drawPlay();
  }
  function demo() {
    const d = live.said;
    if (live.demo) { stopDemo(); return; }
    live.demo = A.playOut(gb, d.fen, d.line, stopDemo);
    drawPlay();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function stopDemo() {
    if (!live.demo) return;
    live.demo();
    live.demo = null;
    put();
    if (live.phase === "warn") { const m = live.said.line[0]; gb.hold(m.from, m.to); }
    drawPlay();
  }
  function lookBack(to) {
    const n = Math.max(0, Math.min(live.log.length, to));
    if (live.phase === "warn" || live.phase === "check") return;
    live.view = n === live.log.length ? null : n;
    put();
    drawPlay();
  }
  A.wireMoves($("ga-moves"), function () { return live.view === null ? live.log.length : live.view; }, lookBack);
  // Before the board itself hears of it: the tap that takes a move back can then pick up the next piece, and
  // the tap that made a move cannot take it back when the coach answers at once.
  $("ga-board").addEventListener("pointerdown", function () {
    if (live.demo) stopDemo();
    else if (live.phase === "warn") takeBack();
  }, true);

  const ACT = {
    resume: function () { A.go("parti"); },
    resign: resign, undo: undo, hint: hint, back: takeBack, demo: demo,
    anyway: function () { const go = live.held; live.held = null; if (live.demo) { live.demo(); live.demo = null; put(); } go(); },
    retry: function () { live.phase = "think"; answer(); },
    again: function () { A.go("spill"); },
    review: function () { openReview(last.id); },
  };
  document.addEventListener("click", function (e) {
    const b = e.target.closest("[data-play]");
    if (b) ACT[b.dataset.play]();
  });

  // ==================== the review of a game ====================

  // at: how many moves have been played on the board; spot: which turning point is shown (-1: none)
  const rv = { g: null, log: [], at: 0, spot: -1, demo: null };
  const rb = new Board($("re-board"), { canPick: function () { return false; }, targets: function () { return []; }, onMove: function () {}, describe: N.square });

  function openReview(id, ply) {
    const g = Games.get(id);
    if (!g) return;
    rv.g = g;
    const c = new Chess(g.fen || START);
    rv.log = g.sans.split(" ").map(function (s) { return entry(c.move(s)); });
    rv.at = rv.log.length;
    rv.spot = -1;
    if (!g.rev && Engine.can) Games.review([id], true);
    if (ply && g.rev) rv.spot = g.rev.bad.findIndex(function (b) { return b.i === ply; });
    if (rv.spot >= 0) rv.at = ply;
    A.go("gjennomgang");
  }
  function freshen() {                  // the review has come further
    rv.g = Games.get(rv.g.id) || rv.g;
    if (rv.demo) return;
    drawReview();
  }

  // The end of the game is also its summary. Everywhere else a move can be one of the turning points.
  function ended() { return rv.at === rv.log.length && rv.spot < 0; }
  function current() { return rv.spot >= 0 ? rv.spot : ended() ? -1 : flawAt(rv.at); }
  function nextSpot() {                 // the turning point after this one, or -1
    const bad = rv.g.rev ? rv.g.rev.bad : [], c = current();
    if (c >= 0) return c + 1 < bad.length ? c + 1 : -1;
    return ended() ? (bad.length ? 0 : -1) : bad.findIndex(function (b) { return b.i >= rv.at; });
  }
  function prevSpot() {                 // the one before, or -1: the summary
    const c = current();
    if (c >= 0) return c - 1;
    let k = rv.g.rev.bad.length - 1;
    while (k >= 0 && rv.g.rev.bad[k].i >= rv.at) k--;
    return k;
  }
  function here() { return rv.spot >= 0 ? rv.g.rev.bad[rv.spot] : null; }
  function flawAt(at) {                 // the turning point that is the move leading here
    return rv.g.rev ? rv.g.rev.bad.findIndex(function (b) { return b.i === at - 1; }) : -1;
  }
  function severe(b) { return Coach.chance(b.cp0) - Coach.chance(b.cp1) >= BLUNDER; }

  function drawReview() {
    const g = rv.g, b = here(), e = rv.log[rv.at - 1], flip = g.color === "b", n = g.rev ? g.rev.bad.length : 0;
    // At a turning point the board shows the position before it, with your move in red and the better one in green.
    rb.set(e ? e.after : g.fen || START, { flip: flip, animate: rv.drawn === g.id, last: e ? [e.from, e.to] : [], check: checked(e) });
    rv.drawn = g.id;
    if (b) rb.arrows([[b.uci.slice(0, 2), b.uci.slice(2, 4), "bad"], [b.best.slice(0, 2), b.best.slice(2, 4), "ok"]]);
    side($("re-side"), g.color);

    const flaw = current(), f = flaw >= 0 ? g.rev.bad[flaw] : null, sum = ended();
    const own = sum && g.rev ? Coach.count(g) : { big: 0, small: 0 }, made = own.big + own.small;
    if (f && !b) { rb.mark([[e.to, "bad"]]); rb.badge(e.to, "bad"); }
    $("re-ask").innerHTML = f ? "Trekk " + rv.log[f.i].no + ": " + move(f.san)
      : sum ? N.esc(title(g)) : e ? (e.color === g.color ? "Du" : cap(N.esc(foe(g)))) + " spilte " + move(e.san) : "Startstillingen";
    const sec = f && g.sec && g.sec[Math.floor(f.i / 2)];
    $("re-about").textContent = f ? "Feil " + (flaw + 1) + " av " + n + (sec >= 0 ? " · du brukte " + (sec < 100 ? A.plural(sec, "sekund", "sekunder") : A.plural(Math.round(sec / 60), "minutt", "minutter")) : "")
      : [g.name, count(g), when(g.at)].join(" · ");
    const at = b ? b.i : rv.at;
    drawBar(at);
    drawCurve(at);

    const marks = {};
    if (g.rev) g.rev.bad.forEach(function (x) { marks[x.i + 1] = severe(x) ? "??" : "?"; });
    A.drawMoves($("re-moves"), rv.log, b ? b.i + 1 : rv.at, true, marks);

    let more = "";
    if (f) {
      const w = reasonFor(f);
      say($("re-say"), "bad", move(f.san) + (severe(f) ? " var en stor feil" : " var en feil"), move(w.text), '<span id="re-was" class="was">' + swing(f) + "</span>");
      more = "<p>Bedre: <b>" + move(f.bestSan) + "</b>" + (f.idea ? ", som " + N.esc(f.idea) : "") + ".</p>" +
        '<p class="links"><button type="button" class="link" data-show="bad">' + icon("play") + (rv.demo === "bad" ? "Stopp" : "Vis feilen") + "</button>" +
        '<button type="button" class="link" data-show="best">' + icon("play") + (rv.demo === "best" ? "Stopp" : "Vis det beste") + "</button></p>";
    } else if (sum && g.rev) {
      say($("re-say"), "info", "Nøyaktighet " + pct(g, 0), (g.src === "s" ? cap(foe(g)) : N.esc(g.opp)) + " hadde " + pct(g, 1) + ". " +
        (made ? "Du gjorde " + [own.big ? A.plural(own.big, "stor feil", "store feil") : "", own.small ? own.small + (own.big ? " mindre" : " mindre feil") : ""].filter(Boolean).join(" og ") + "." : "Du gjorde ingen store feil."),
        g.acc ? '<span class="was">fra chess.com</span>' : "");
      more = '<p class="links">' + (/^https:\/\/www\.chess\.com\//.test(g.url) ? '<a class="link" href="' + N.esc(g.url) + '" target="_blank" rel="noopener">Åpne på chess.com' + icon("out") + "</a>" : "") +
        '<button type="button" class="link" data-show="remove">Slett partiet</button></p>';
    } else if (sum) {
      const on = Games.busy && Games.busy.id === g.id;
      say($("re-say"), "info", on ? "Ser gjennom partiet …" : Engine.can ? "Venter på Stockfish …" : "Ikke sett gjennom", on ? '<span class="going"><i style="width:' + Math.round(100 * Games.busy.part) + '%"></i></span>'
        : Engine.can ? "" : "Stockfish virker ikke i denne nettleseren, men du kan bla i trekkene.");
    } else say($("re-say"), null);
    $("re-more").innerHTML = more;

    const learn = toLearn(g).length, more1 = nextSpot() >= 0;
    $("re-next").hidden = !more1;
    $("re-next").firstChild.textContent = sum ? (n === 1 ? "Se feilen" : "Se de " + n + (made > n ? " viktigste" : "") + " feilene") : "Neste feil";
    $("re-train").hidden = more1 || !learn;
    $("re-train").firstChild.textContent = learn === 1 ? "Øv på feilen" : "Øv på feilene";
    $("re-prev").hidden = !n || sum;
    $("re-done").hidden = more1 || !!learn;
  }
  function reasonFor(b) { return Coach.why({ fen: b.fen, move: b.uci, reply: b.re.split(" "), cp: b.cp1, mate: b.mate1, was: b.cp0 }); }

  function goTo(at) {                   // step through the moves
    haltShow();
    rv.spot = -1;
    rv.at = Math.max(0, Math.min(rv.log.length, at));
    drawReview();
  }
  function goSpot(k) {
    haltShow();
    rv.spot = k;
    rv.at = k < 0 ? rv.log.length : rv.g.rev.bad[k].i;
    drawReview();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function haltShow() {
    if (rv.stop) rv.stop();
    rv.stop = rv.demo = null;
  }
  function showLine(which) {
    const f = rv.g.rev.bad[current()], on = rv.demo !== which;
    haltShow();
    if (!on) { drawReview(); return; }
    const line = which === "bad" ? reasonFor(f).line : Coach.line(f.fen, bestLine(f));
    drawReview();
    rv.demo = which;
    drawBar(f.i);                       // with the best moves it stays where it is; with yours it moves when you do
    rv.stop = A.playOut(rb, f.fen, line, function () { haltShow(); drawReview(); }, function (n) { if (which === "bad" && n === 1) drawBar(f.i + 1); });
    $("re-ask").textContent = which === "bad" ? "Slik kan det gå" : "Slik kunne det gått";
    $("re-more").querySelector('[data-show="' + which + '"]').lastChild.textContent = "Stopp";
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function bestLine(f) {                // stored in SAN, for the exercises
    const c = new Chess(f.fen);
    return f.pv.split(" ").map(function (s) { return A.uciOf(c.move(s)); });
  }

  // The bar beside the board: first what the review found, then a deeper look at the position you stopped at.
  const deep = new Map();               // fen -> { cp (for white), depth, done }, from the deepest look so far
  function fenAt(at) { return at ? rv.log[at - 1].after : rv.g.fen || START; }
  function valueAt(at) {                // for white
    const fen = fenAt(at), bad = rv.g.rev.bad, b = bad.find(function (x) { return x.i === at || x.i === at - 1; });
    if (deep.has(fen)) return deep.get(fen).cp;
    return (b ? (b.i === at ? b.cp0 : b.cp1) : rv.g.rev.ev[at]) * (rv.g.color === "w" ? 1 : -1);
  }
  function swing(f) { return N.ev(valueAt(f.i)) + " → " + N.ev(valueAt(f.i + 1)); }
  function drawBar(at) {
    const el = $("re-bar"), flip = rv.g.color === "b", fen = fenAt(at);
    if (!rv.g.rev) { restBar(); A.bar(el, null); return; }
    const c = new Chess(fen), end = c.isCheckmate() ? (c.turn() === "w" ? "0–1" : "1–0") : c.isStalemate() || c.isInsufficientMaterial() ? "½–½" : "";
    A.bar(el, end === "½–½" ? 0 : end ? (end === "1–0" ? 1 : -1) : valueAt(at), flip, end);
    if (rv.eye === fen) return;         // being looked at already
    restBar();
    if (end || rv.demo || (deep.has(fen) && deep.get(fen).done)) return;
    rv.eye = fen;
    rv.wait = setTimeout(function () {
      const show = function (r, done) {
        const had = deep.get(fen), now = had && had.depth > r.depth ? had : { cp: r.lines[0].cp * (c.turn() === "w" ? 1 : -1), depth: r.depth };
        deep.set(fen, { cp: now.cp, depth: now.depth, done: done });
        if (rv.eye !== fen) return;
        A.bar(el, now.cp, flip);
        const f = rv.g.rev.bad[current()];
        if (f && $("re-was")) $("re-was").textContent = swing(f);
      };
      Engine.look(fen, { depth: DEEP, ms: 3000, rank: 1, tag: "bar", live: function (r) { if (r.depth > 13) show(r, false); } }).then(function (r) {
        if (r && r.depth > 11) show(r, true);
        if (rv.eye === fen) rv.eye = null;
      });
    }, 200);
  }
  function restBar() {
    clearTimeout(rv.wait);
    if (rv.eye) { rv.eye = null; Engine.drop("bar"); }
  }

  // The curve: the bar after every move, side by side. Drag along it to go through the game.
  const W = 1000, H = 100;
  function drawCurve(at) {
    const el = $("re-curve"), ev = rv.g.rev && rv.g.rev.ev;
    el.classList.toggle("off", !ev);
    el.classList.toggle("flip", rv.g.color === "b");
    if (!ev) { el.innerHTML = ""; return; }
    const n = ev.length - 1, x = function (i) { return (i / n * W).toFixed(1); }, y = function (i) { return (H - Coach.chance(ev[i]) / 100 * H).toFixed(1); };
    const pts = ev.map(function (_, i) { return x(i) + " " + y(i); });
    const dots = rv.g.rev.bad.map(function (b) { return '<i class="flaw" style="left:' + x(b.i + 1) / 10 + "%;top:" + y(b.i + 1) + '%"></i>'; }).join("");
    el.innerHTML = '<svg viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none" aria-hidden="true">' +
      '<path class="mine" d="M0 ' + H + "L" + pts.join("L") + "L" + W + " " + H + 'z"/><path class="mid" d="M0 ' + H / 2 + "H" + W + '"/></svg>' +
      '<i class="at" style="left:' + x(at) / 10 + '%"></i>' + dots + '<i class="now" style="left:' + x(at) / 10 + "%;top:" + y(at) + '%"></i>';
    el.setAttribute("aria-label", "Vurderingen gjennom partiet. Nå " + N.ev(valueAt(at)) + ", etter " + at + " halvtrekk av " + n + ".");
  }
  function scrub(e) {
    const r = $("re-curve").getBoundingClientRect(), at = Math.round((e.clientX - r.left) / r.width * rv.log.length);
    if (rv.g.rev && (at !== rv.at || rv.spot >= 0)) goTo(at);
  }
  $("re-curve").addEventListener("pointerdown", function (e) {
    try { $("re-curve").setPointerCapture(e.pointerId); } catch (x) { /* already gone */ }
    rv.drag = true;
    scrub(e);
  });
  $("re-curve").addEventListener("pointermove", function (e) { if (rv.drag) scrub(e); });
  ["pointerup", "pointercancel"].forEach(function (t) { $("re-curve").addEventListener(t, function () { rv.drag = false; }); });

  A.wireMoves($("re-moves"), function () { return rv.at; }, goTo);
  $("re-next").addEventListener("click", function () { goSpot(nextSpot()); });
  $("re-prev").addEventListener("click", function () { goSpot(prevSpot()); });
  $("re-train").addEventListener("click", function () { A.startQueue(toLearn(rv.g), "gjennomgang"); });
  $("re-done").addEventListener("click", function () { A.go("spill"); });
  $("re-more").addEventListener("click", function (e) {
    const b = e.target.closest("[data-show]");
    if (!b) return;
    if (b.dataset.show !== "remove") { showLine(b.dataset.show); return; }
    const old = rv.g;
    Games.remove(old.id);
    A.ownMistakes();
    A.go("spill");
    A.toast("Partiet er slettet", "Angre", function () { Games.add(old); Games.save(); changed(); });
  });
  document.addEventListener("click", function (e) {
    const b = e.target.closest('[data-act="review"]');
    if (b) openReview(b.dataset.id, b.dataset.ply && +b.dataset.ply);
  });

  // ==================== a free board for two hands ====================

  const free = { game: new Chess(), log: [], view: null, flip: false, judge: false, turn: 0 };
  const fb = new Board($("fb-board"), {
    canPick: function (sq) {
      const p = free.game.get(sq);
      return free.view === null && !!p && p.color === free.game.turn();
    },
    targets: function (sq) { return A.targets(free.game, sq); },
    onMove: function (from, to, promotion) { freePlay({ from: from, to: to, promotion: promotion }); drawFree(); },
    describe: N.square,
  });
  function freeAt() { return free.view === null ? free.log.length : free.view; }
  function freeFen() { const e = free.log[freeAt() - 1]; return e ? e.after : START; }
  function freePlay(m) { free.log.push(entry(free.game.move(m))); }
  (A.read("cpt_play") || []).every(function (san) {      // pick up the game where it was left
    try { freePlay(san); return true; } catch (e) { return false; }
  });

  function drawFree() {
    const n = freeAt(), e = free.log[n - 1], fen = freeFen();
    fb.set(fen, { flip: free.flip, last: e ? [e.from, e.to] : [], check: checked(e) });
    const g = new Chess(fen), now = g.turn() === "w" ? "Hvit" : "Svart", foe = g.turn() === "w" ? "Svart" : "Hvit";
    $("fb-state").textContent = g.isCheckmate() ? "Sjakkmatt. " + foe + " vinner."
      : g.isStalemate() ? "Patt. Partiet er remis."
      : g.isInsufficientMaterial() ? "Remis. For få brikker til å sette matt."
      : free.view === null && free.game.isThreefoldRepetition() ? "Remis. Samme stilling tre ganger."
      : g.isDraw() ? "Remis etter 50-trekksregelen."
      : g.isCheck() ? "Sjakk! " + now + " i trekket." : now + " i trekket";
    A.drawMoves($("fb-moves"), free.log, n, !!free.log.length);
    $("fb-undo").disabled = $("fb-new").disabled = !free.log.length;
    $("fb-judge").hidden = $("fb-from").hidden = !Engine.can;
    $("fb-judge").setAttribute("aria-pressed", free.judge);
    $("fb-from").disabled = g.isGameOver();
    A.write("cpt_play", free.log.map(function (x) { return x.san; }));
    judge(g);
  }
  function judge(g) {                   // what Stockfish thinks of the position
    const t = ++free.turn, el = $("fb-say"), over = g.isGameOver();
    Engine.drop("free");
    if (!free.judge || over) {
      say(el, null);
      A.bar($("fb-bar"), !free.judge ? null : g.isCheckmate() ? (g.turn() === "w" ? -1 : 1) : 0, free.flip, !free.judge ? "" : g.isCheckmate() ? (g.turn() === "w" ? "0–1" : "1–0") : "½–½");
      return;
    }
    const fen = g.fen();
    let told = false;                   // the bar follows along; the words and the arrow come early, and once more at the end
    const show = function (r, done) {
      if (t !== free.turn || A.view !== "brett") return;
      const b = r.lines[0], cp = g.turn() === "w" ? b.cp : -b.cp;
      A.bar($("fb-bar"), cp, free.flip);
      if (told && !done) return;
      told = true;
      say(el, "info", N.stands(cp), "Best er " + move(Coach.sans(fen, b.pv, 5)) + ".");
      fb.arrows([[b.pv[0].slice(0, 2), b.pv[0].slice(2, 4), "hint"]]);
    };
    if ($("fb-bar").classList.contains("off")) A.bar($("fb-bar"), 0, free.flip);
    Engine.look(fen, { depth: DEEP, ms: 3000, tag: "free", live: function (r) { if (r.depth > 11) show(r, false); } }).then(function (r) {
      if (r) show(r, true);
      else if (t === free.turn && A.view === "brett") say(el, "bad", "Stockfish svarer ikke", "Den hentes over nettet den første gangen.");
    });
  }
  function freeLook(to) {
    const n = Math.max(0, Math.min(free.log.length, to));
    free.view = n === free.log.length ? null : n;
    drawFree();
  }
  function freeReset(moves) {
    free.game = new Chess();
    free.log = [];
    free.view = null;
    moves.forEach(freePlay);
    drawFree();
  }
  const freeSans = function () { return free.log.map(function (x) { return x.san; }); };
  A.wireMoves($("fb-moves"), freeAt, freeLook);
  $("fb-new").addEventListener("click", function () {
    const old = freeSans();
    freeReset([]);
    A.toast("Brettet er stilt opp på nytt", "Angre", function () { freeReset(old); });
  });
  $("fb-undo").addEventListener("click", function () { freeReset(freeSans().slice(0, -1)); });
  $("fb-flip").addEventListener("click", function () { free.flip = !free.flip; drawFree(); });
  $("fb-judge").addEventListener("click", function () { free.judge = !free.judge; drawFree(); });
  $("fb-from").addEventListener("click", function () {     // you play the side to move
    const fen = freeFen();
    if (game) { A.toast("Du har et parti i gang", "Gå til det", function () { A.go("parti"); }); return; }
    startGame({ color: fen.split(" ")[1], fen: fen });
  });
  $("fb-copy").addEventListener("click", function () {
    const fen = freeFen(), fallback = function () { A.toast(fen); };
    if (!navigator.clipboard || !navigator.clipboard.writeText) { fallback(); return; }
    navigator.clipboard.writeText(fen).then(function () { A.toast("Stillingen er kopiert"); }, fallback);
  });

  // ==================== what the games say on the other pages ====================

  function untried() {                  // your latest mistakes that you have not had a go at yet
    return Games.list.reduce(function (out, g) {
      return out.concat(!g.rev ? [] : g.rev.bad.map(function (b) { return "m:" + g.id + "-" + b.i; }).filter(function (k) { return A.item(k) && A.level(k) === "new"; }));
    }, []);
  }
  function news() {
    const el = $("id-news"), keys = untried(), n = keys.length;
    let html = "";
    if (game) {
      const c = new Chess(game.fen || START);
      game.sans.forEach(function (s) { c.move(s); });
      html = A.row("resume", "", Board.mini(c.fen(), { flip: game.color === "b" }), "Du har et parti i gang", "Mot nivå " + game.level + ". " + (c.turn() === game.color ? "Det er ditt trekk." : ""), "");
    }
    if (n) {
      html += A.row("fresh", "", A.face(keys[0]), (n === 1 ? "En fersk feil" : "Ferske feil") + " fra partiene dine", n === 1 ? "Ta den mens du husker partiet." : "Ta dem mens du husker partiene.",
        "<span>" + n + " igjen å prøve</span>" + (Games.busy ? "<span>flere er på vei</span>" : ""));
    }
    else if (Games.busy && Games.get(Games.busy.id)) html += A.row("spill", "", Board.mini(Games.get(Games.busy.id).end.split(" ")[0]), "Ser gjennom partiene dine", "Feilene du gjorde, dukker opp her som oppgaver.", "<span>" + (Games.busy.left ? Games.busy.left + 1 + " igjen" : "Straks ferdig") + "</span>");
    else if (!game && !Games.list.length && Engine.can) {
      html += A.row("spill", "", Board.mini(START), "Spill et parti", "Mot Stockfish på ditt nivå, eller hent dem du har spilt på chess.com. Feilene blir til oppgaver.", "<mark>Nytt</mark>");
    }
    el.innerHTML = html;
    el.hidden = !html;
  }
  document.addEventListener("click", function (e) {
    const b = e.target.closest("[data-act]"), act = b && b.dataset.act;
    if (act === "resume") A.go("parti");
    else if (act === "spill" || act === "brett") A.go(act);
    else if (act === "fresh") A.startQueue(untried().slice(0, 6), "idag");
  });

  const KIND = {                        // what a turning point was about, and what helps
    hang: ["Satte en brikke i slag", "Se på feltet du flytter til, og hva brikken din passet på, før du slipper den."],
    threat: ["Overså en trussel", "Spør deg selv hva motstanderen truer med, før hvert eneste trekk."],
    trick: ["Gikk i en felle", "Se etter sjakker, slag og gafler motstanderen har etter trekket ditt."],
    mate: ["Overså en matt", "Sjekk hvilke sjakker motstanderen har mot kongen din."],
    miss: ["Så ikke gevinsten", "Når motstanderen har trukket: står noe udekket? Finnes det en sjakk som vinner noe?"],
    drift: ["Lot stillingen gli", "Når ingenting skjer: finn den dårligste brikken din, og gjør den bedre."],
  };
  function progress() {
    const el = $("fr-games"), done = Games.list.filter(function (g) { return g.rev && accOf(g)[0] !== null; });
    el.hidden = done.length < 3;
    if (el.hidden) return;
    const last = done.slice(0, 20).reverse(), acc = last.map(function (g) { return accOf(g)[0]; });
    const avg = function (a) { return Math.round(a.reduce(function (x, y) { return x + y; }, 0) / a.length); };
    const kinds = {}, quick = { n: 0, all: 0 };
    let total = 0;
    done.slice(0, 40).forEach(function (g) {
      g.rev.bad.forEach(function (b) {
        const sec = g.sec && g.sec[Math.floor(b.i / 2)];
        kinds[b.kind] = (kinds[b.kind] || 0) + 1;
        total++;
        if (sec >= 0 && g.tc !== "daily") { quick.all++; if (sec <= 5) quick.n++; }
      });
    });
    const order = Object.keys(KIND).filter(function (k) { return kinds[k]; }).sort(function (a, b) { return kinds[b] - kinds[a]; });
    const recent = acc.slice(-5), before = acc.slice(0, -5);
    $("fr-g-lead").textContent = "Nøyaktigheten din er " + avg(recent) + " % i de siste " + recent.length + " partiene" + (before.length >= 3 ? ", mot " + avg(before) + " % før det." : ".");
    trend(acc, last);
    $("fr-g-kinds").innerHTML = order.map(function (k) {
      return '<div class="barr"><span>' + KIND[k][0] + "</span><i><i style=\"width:" + Math.round(100 * kinds[k] / kinds[order[0]]) + '%"></i></i><b>' + kinds[k] + "</b></div>";
    }).join("");
    $("fr-g-kinds").previousElementSibling.hidden = !total;
    $("fr-g-tip").innerHTML = !total ? "" : "<b>Prøv dette:</b> " + KIND[order[0]][1] +
      (quick.all >= 5 && quick.n / quick.all >= .4 ? " " + Math.round(100 * quick.n / quick.all) + " % av feilene kom på trekk du brukte fem sekunder eller mindre på." : "");
    $("fr-g-lv").hidden = !prefs.beaten;
    $("fr-g-lv").innerHTML = "Høyeste nivå du har slått uten hjelp: <b>" + prefs.beaten + "</b>";
  }
  const tr = { games: [], at: 0 };      // the curve on Fremgang, and the game picked on it
  function trend(acc, games) {          // one dot for each game, oldest first
    const n = acc.length, lo = Math.min(50, Math.floor(Math.min.apply(null, acc) / 10) * 10), top = 100;
    const x = function (i) { return (i / (n - 1) * 100).toFixed(2); }, y = function (v) { return ((top - v) / (top - lo) * 100).toFixed(1); };
    $("fr-g-curve").innerHTML = '<div class="plot"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">' +
      '<path class="mid" d="M0 0H100M0 50H100M0 100H100"/><path class="line" d="M' + acc.map(function (v, i) { return x(i) + " " + y(v); }).join("L") + '"/></svg><i class="at"></i>' +
      acc.map(function (v, i) { return '<i class="dot" style="left:' + x(i) + "%;top:" + y(v) + '%"></i>'; }).join("") +
      '</div><div class="ax" aria-hidden="true"><span>100 %</span><span>' + (lo + top) / 2 + " %</span><span>" + lo + " %</span></div>";
    tr.games = games;
    pick(n - 1);
  }
  function pick(i) {
    const g = tr.games[i], el = $("fr-g-curve"), dots = el.querySelectorAll(".dot");
    if (!g) return;
    tr.at = i;
    dots.forEach(function (d, k) { d.classList.toggle("on", k === i); });
    el.querySelector(".at").style.left = dots[i].style.left;
    $("fr-g-read").innerHTML = "<b>" + pct(g, 0) + "</b> <span>" + N.esc(title(g)) + ", " + when(g.at) + '</span> <button type="button" class="link" data-act="review" data-id="' + N.esc(g.id) + '">Se partiet</button>';
  }
  function pointAt(e) {
    const r = $("fr-g-curve").querySelector(".plot").getBoundingClientRect(), n = tr.games.length;
    pick(Math.max(0, Math.min(n - 1, Math.round((e.clientX - r.left) / r.width * (n - 1)))));
  }
  $("fr-g-curve").addEventListener("pointerdown", pointAt);
  $("fr-g-curve").addEventListener("pointermove", function (e) { if (e.pointerType === "mouse" || e.buttons) pointAt(e); });
  $("fr-g-curve").addEventListener("keydown", function (e) {
    const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (d) { pick(Math.max(0, Math.min(tr.games.length - 1, tr.at + d))); e.preventDefault(); }
  });

  window.Play = { news: news, progress: progress };

  // ==================== places ====================

  function isOver() { return live.phase === "over"; }
  Object.assign(A.VIEWS, {
    spill: { draw: renderLobby, tab: "spill" },
    parti: {
      draw: drawGame, tab: "spill", full: true, home: "spill", ok: function () { return !!(game || last); },
      leave: function () {
        tick++;
        Engine.drop("game");
        if (live.demo) live.demo();
        live.demo = null;
        live.phase = isOver() ? "over" : "";
      },
      key: function (k, dir) {
        if (dir) lookBack((live.view === null ? live.log.length : live.view) + dir);
        else if (k === "h") hint();
        else return false;
        return true;
      },
    },
    gjennomgang: {
      draw: function () { drawReview(); }, tab: "spill", full: true, home: "spill", ok: function () { return !!rv.g; },
      leave: function () { haltShow(); restBar(); },
      key: function (k, dir, e) {
        if (dir) goTo(rv.at + dir);
        else if (k === "n" || (k === "enter" && e.target === document.body)) { if (!$("re-next").hidden) $("re-next").click(); }
        else return false;
        return true;
      },
    },
    brett: {
      draw: drawFree, tab: "spill",
      leave: function () { Engine.drop("free"); },
      key: function (k, dir) { if (dir) freeLook(freeAt() + dir); return !!dir; },
    },
  });

  A.start();
  setTimeout(function () { resume(); checkQuietly(); }, 2500);           // once the first page is in place
  let away = 0;
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) { away = Date.now(); return; }
    if (away) live.began += Date.now() - away;                           // a locked phone is not thinking time
    away = 0;
    checkQuietly();
  });
  if (document.fonts) document.fonts.ready.then(function () { if (A.view === "brett") drawFree(); });   // widths changed: scroll again
})();
