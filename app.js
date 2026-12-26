"use strict";

/*
 * Chess Opening Puzzle Trainer — app logic.
 *   Stage 1: a legal free-play board.
 *   Stage 2: Mode 1 "Repertoire Drills" (Ruy Lopez), data from lines.js.
 *
 * Libraries are loaded from the CDN by the inline module in index.html and handed
 * to us on window.ChessLib (announced via "chesslibs-ready"). chess.js is the
 * single source of truth for legality; cm-chessboard is only the view. After every
 * move we reconcile the board to chess.js's FEN so castling, en passant and
 * promotion always render correctly.
 */
(function () {
  let LIB = null;            // window.ChessLib
  let chess = null;          // chess.js game (reassigned when a drill/game starts)
  let board = null;          // cm-chessboard instance
  let orientation = null;    // COLOR.white | COLOR.black
  let mode = "play";         // "play" | "drill" | "tactics"
  let promotionPending = false;

  // Drill state
  const drill = {
    opening: null,
    userColor: "w",
    path: null,              // the SRS-selected line: array of nodes (root -> leaf)
    pos: 0,                  // index of the next ply in path
    lineKey: null,           // SRS key for the selected line
    failed: false,           // any wrong move / reveal this line -> graded a miss
    expectedNode: null,      // the ply the user must find
    expectedMove: null,      // {from, to, promotion?} derived from expectedNode.san
    awaiting: false,         // true while waiting for the user's move
    justCorrect: false,      // set when a correct move was applied, consumed in onFinished
    over: false,
    lineName: "",
    lastOpponentSan: null,   // the opponent's most recent move, for the prompt
    token: 0,                // guards stale opponent-reply setTimeouts across line/mode changes
  };

  // Tactics (Mode 2) state
  const puzzle = {
    list: [], token: 0,            // token guards stale setTimeouts across puzzle changes
    current: null, moves: [], solIndex: 0,
    userColor: "w", expectedMove: null,
    awaiting: false, justCorrect: false, over: false, failed: false,
    reviewIndex: 0,                // move-by-move review (← / →); = live index while solving
  };

  // My Mistakes state — one-move "find the better move" puzzles from the user's own
  // chess.com games (window.MY_MISTAKES, baked by build-my-mistakes.ps1).
  const mist = {
    list: [], current: null, userColor: "w", expectedMove: null,
    awaiting: false, justCorrect: false, over: false, failed: false,
  };

  // Reflex (Blunder Check) state — one-move "spot the shot" puzzles from the user's
  // own games (window.BLUNDER_DRILLS, baked by build-blunder-drills.ps1). Mechanically
  // like My Mistakes, but framed for speed; startedAt drives the solve-time readout.
  const reflex = {
    list: [], current: null, userColor: "w", expectedMove: null,
    awaiting: false, justCorrect: false, over: false, failed: false, startedAt: 0,
  };

  // Set by trainWeakSpot() (clicking a Stats weak-spot row): the next pick in the
  // target mode loads this exact SRS item instead of the spaced-repetition choice.
  let forceKey = null;

  // ---------- bootstrap ----------
  // On a repeat visit the libraries come from the cache and are ready before the rest of this
  // file has run. boot() needs what is declared further down, so let the file finish first.
  if (window.ChessLib) setTimeout(boot, 0);
  else window.addEventListener("chesslibs-ready", boot, { once: true });

  if (window.__chessLibError) showLibError(window.__chessLibError);
  else window.addEventListener("chesslibs-error", function (ev) { showLibError(ev.detail); }, { once: true });

  function boot() {
    LIB = window.ChessLib;
    chess = new LIB.Chess();
    buildBoard(chess.fen(), LIB.COLOR.white);
    wireTabs();
    wirePlayControls();
    wireDrillControls();
    wireTacticsControls();
    wireMistakesControls();
    wireReflexControls();
    wireGamesControls();
    wireStatsControls();
    wireSessionControls();
    wireKeyboard();
    populateOpenings();
    populateTacticsFilter();
    populateMistakesFilter();
    populateReflexFilter();
    populateGamesPick();
    setMode("today");
    renderStats();
    hideLoading();
  }

  // ---------- mode switching ----------
  function setMode(m) {
    mode = m;
    ["today", "play", "drill", "tactics", "mistakes", "reflex", "games", "stats"].forEach(function (x) {
      byId("tab-" + x).classList.toggle("active", m === x);
      byId("panel-" + x).classList.toggle("hidden", m !== x);
    });
    byId("shared-block").classList.toggle("hidden", m === "stats" || m === "today"); // dashboards supersede it

    if (m === "play") {
      chess = new LIB.Chess();
      setBoardState(chess.fen(), LIB.COLOR.white);
      board.removeMarkers();
      updateStatus();
    } else if (m === "drill") {
      startDrill(byId("drill-opening").value);
    } else if (m === "tactics") {
      startTactics(byId("tactics-filter").value);
    } else if (m === "mistakes") {
      startMistakes(byId("mistakes-filter").value);
    } else if (m === "reflex") {
      startReflex(byId("reflex-filter").value);
    } else if (m === "games") {
      startGames(byId("games-pick").value);
    } else if (m === "stats") {
      renderStatsView();   // a dashboard, not a board mode — leaves the board untouched
    } else if (m === "today") {
      renderTodayView();   // dashboard too
    }
  }

  // ---------- shared move input (mode-aware) ----------
  function inputHandler(event) {
    const T = LIB.INPUT_EVENT_TYPE;
    switch (event.type) {
      case T.moveInputStarted:  return onStart(event);
      case T.validateMoveInput: return onValidate(event);
      case T.moveInputFinished: return onFinished(event);
      case T.moveInputCanceled: board.removeLegalMovesMarkers(); return;
      default: return;
    }
  }

  function onStart(event) {
    board.removeLegalMovesMarkers();
    if (mode === "drill") {
      if (drill.over || !drill.awaiting) return false;
      if (chess.turn() !== drill.userColor) return false;
      const pc = chess.get(event.squareFrom);
      if (!pc || pc.color !== drill.userColor) return false;
    } else if (mode === "tactics") {
      if (puzzle.over || !puzzle.awaiting) return false;
      if (puzzle.reviewIndex !== chess.history().length) return false; // scrubbed back — press → to return to live
      if (chess.turn() !== puzzle.userColor) return false;
      const pc = chess.get(event.squareFrom);
      if (!pc || pc.color !== puzzle.userColor) return false;
    } else if (mode === "mistakes") {
      if (mist.over || !mist.awaiting) return false;
      if (chess.turn() !== mist.userColor) return false;
      const pc = chess.get(event.squareFrom);
      if (!pc || pc.color !== mist.userColor) return false;
    } else if (mode === "reflex") {
      if (reflex.over || !reflex.awaiting) return false;
      if (chess.turn() !== reflex.userColor) return false;
      const pc = chess.get(event.squareFrom);
      if (!pc || pc.color !== reflex.userColor) return false;
    } else if (mode === "games") {
      if (game.over || !game.awaiting) return false;
      if (chess.turn() !== game.userColor) return false;
      const pc = chess.get(event.squareFrom);
      if (!pc || pc.color !== game.userColor) return false;
    }
    const moves = chess.moves({ square: event.squareFrom, verbose: true });
    board.addLegalMovesMarkers(moves);
    return moves.length > 0;
  }

  function onValidate(event) {
    const moves = chess.moves({ square: event.squareFrom, verbose: true });
    const target = moves.find(function (m) { return m.to === event.squareTo; });
    if (!target) return false; // illegal — snap back
    if (mode === "play") return validatePlay(event, target);
    if (mode === "drill") return validateDrill(event, target);
    if (mode === "mistakes") return validateMistake(event, target);
    if (mode === "reflex") return validateReflex(event, target);
    if (mode === "games") return validateGame(event, target);
    return validateTactic(event, target);
  }

  function onFinished(event) {
    board.removeLegalMovesMarkers();
    if (promotionPending) return;
    board.setPosition(chess.fen(), false); // reconcile castling / en passant / promotion
    if (mode === "play") {
      updateStatus();
    } else if (mode === "drill") {
      renderMoves();
      if (drill.justCorrect) {
        drill.justCorrect = false;
        drill.awaiting = false;
        advanceDrill();
      }
    } else if (mode === "mistakes") {
      renderMoves();
      if (mist.justCorrect) {
        mist.justCorrect = false;
        mist.awaiting = false;
        mistakeSolved();
      }
    } else if (mode === "reflex") {
      renderMoves();
      if (reflex.justCorrect) {
        reflex.justCorrect = false;
        reflex.awaiting = false;
        reflexSolved();
      }
    } else if (mode === "games") {
      renderMoves();
      if (game.justCorrect) {
        game.justCorrect = false;
        game.awaiting = false;
        advanceGame();
      }
    } else {
      renderMoves();
      syncReviewToLive();
      if (puzzle.justCorrect) {
        puzzle.justCorrect = false;
        puzzle.awaiting = false;
        advanceTactic();
      }
    }
  }

  // ---------- free play ----------
  function validatePlay(event, target) {
    const COLOR = LIB.COLOR, RESULT = LIB.PROMOTION_DIALOG_RESULT_TYPE;
    if (target.promotion) {
      promotionPending = true;
      const color = target.color === "w" ? COLOR.white : COLOR.black;
      board.showPromotionDialog(event.squareTo, color, function (result) {
        promotionPending = false;
        if (result.type === RESULT.pieceSelected) {
          chess.move({ from: event.squareFrom, to: event.squareTo, promotion: result.piece.charAt(1) });
        }
        board.setPosition(chess.fen(), true);
        updateStatus();
      });
      return true;
    }
    chess.move({ from: event.squareFrom, to: event.squareTo });
    return true;
  }

  // ---------- end-position guard ----------
  // A "punishment" line (a "Suboptimal: …" branch) carries a verified terminal eval on
  // its leaf node: evalCp = centipawns from the USER's side (+180 = +1.8 for you).
  // Invariant: such a line must NEVER end on the user's move in an equal-or-worse
  // position. If one slips through (bad/stale data, an illegal move), we HIDE it from
  // the drill pool and LOG it — better no drill than one that teaches a losing line.
  const DRILL_GUARD_MIN_CP = 0;             // at the end the user must be strictly ahead (> 0)
  const drillGuardLog = [];
  window.DrillGuardLog = drillGuardLog;     // inspectable from the browser console

  // Replay a line from the opening's start FEN; report whether the LAST ply was the
  // user's move. ok=false means a SAN didn't apply (illegal / bad data).
  function replayLineEnding(op, path) {
    const game = op.startFen ? new LIB.Chess(op.startFen) : new LIB.Chess();
    let mover = null;
    for (let i = 0; i < path.length; i++) {
      mover = game.turn();
      if (!game.move(path[i].san)) return { ok: false };
    }
    return { ok: true, endsOnUser: mover === op.userColor };
  }

  // true => safe to drill. false => violates the guard (and has been logged).
  function linePassesEndGuard(op, path) {
    const leaf = path[path.length - 1];
    const cp = leaf && typeof leaf.evalCp === "number" ? leaf.evalCp : null;
    if (cp === null) return true;           // unannotated theory line — carries no eval-promise
    const sans = path.map(function (n) { return n.san; }).join(" ");
    const r = replayLineEnding(op, path);
    if (!r.ok) { logDrillGuard(op, sans, cp, "an illegal move while replaying — cannot verify"); return false; }
    if (r.endsOnUser && cp <= DRILL_GUARD_MIN_CP) {
      logDrillGuard(op, sans, cp, "ends on your move at an equal-or-worse eval");
      return false;
    }
    return true;
  }

  function logDrillGuard(op, sans, cp, why) {
    drillGuardLog.push({ opening: op.id, line: sans, evalCp: cp, reason: why, at: new Date().toISOString() });
    console.warn("[drill-guard] hid " + op.id + " line — " + why +
      " (eval " + (cp >= 0 ? "+" : "") + (cp / 100).toFixed(2) + "): " + sans);
  }

  // ---------- drill engine ----------
  function startDrill(openingId) {
    const op = window.REPERTOIRE && window.REPERTOIRE[openingId];
    if (!op) {
      setFeedback("bad", "Couldn't load opening data — is lines.js present?");
      return;
    }
    drill.opening = op;
    drill.userColor = op.userColor;
    drill.over = false;
    drill.awaiting = false;
    drill.justCorrect = false;
    drill.failed = false;
    drill.expectedNode = null;
    drill.expectedMove = null;
    drill.lastOpponentSan = null;
    drill.lineName = op.name;

    // Enumerate this opening's lines, drop any that fail the end-position guard, and
    // let spaced repetition choose which of the safe lines to drill.
    const usable = enumerateLines(op.tree).filter(function (path) { return linePassesEndGuard(op, path); });
    if (!usable.length) {
      setFeedback("bad", "No drillable lines — every line was hidden by the end-position guard (see console / DrillGuardLog).");
      drill.over = true;
      return;
    }
    const keyed = usable.map(function (path) {
      return { path: path, key: "d:" + op.id + ":" + path.map(function (n) { return n.san; }).join(" ") };
    });
    let chosen = null;
    if (forceKey && forceKey.charAt(0) === "d") {
      chosen = keyed.find(function (k) { return k.key === forceKey; }) || null; // null = line gone/hidden, fall through
      forceKey = null;
    }
    if (!chosen && window.Progress) {
      const pickKey = Progress.srsPick(keyed.map(function (k) { return k.key; }));
      chosen = keyed.find(function (k) { return k.key === pickKey; }) || keyed[0];
    } else if (!chosen) {
      chosen = keyed[Math.floor(Math.random() * keyed.length)];
    }
    drill.path = chosen.path;
    drill.lineKey = chosen.key;
    drill.pos = 0;

    chess = op.startFen ? new LIB.Chess(op.startFen) : new LIB.Chess();
    setBoardState(chess.fen(), drill.userColor === "w" ? LIB.COLOR.white : LIB.COLOR.black);
    board.removeMarkers();

    updateDrillHeader();
    setFeedback("", "");
    hidePlan();
    renderMoves();
    advanceDrill();
  }

  // Walk the selected line: prompt the user at their plies, auto-play the opponent's.
  function advanceDrill() {
    if (drill.over) return;
    if (drill.pos >= drill.path.length) {
      drill.over = true;
      drill.awaiting = false;
      recordItem(drill.lineKey, !drill.failed);
      noteSolved();
      const leaf = drill.path[drill.path.length - 1];
      const evalNote = leaf && typeof leaf.evalCp === "number"
        ? " You're clearly better — Stockfish " + (leaf.evalCp >= 0 ? "+" : "") + (leaf.evalCp / 100).toFixed(1) + " for you."
        : "";
      if (leaf && leaf.plan) {
        const quizzed = startPlanQuiz(leaf.plan);
        setPrompt("done", "✓ Line complete!" + evalNote +
          (quizzed ? " Quick check before the plan card:" : " Here's your plan from this position:"));
      } else {
        setPrompt("done", "✓ Line complete!" + evalNote + " Press “New line” for another.");
      }
      return;
    }
    const node = drill.path[drill.pos];
    if (chess.turn() === drill.userColor) {
      drill.expectedNode = node;
      const clone = new LIB.Chess(chess.fen());
      const mv = clone.move(node.san);
      drill.expectedMove = mv ? { from: mv.from, to: mv.to, promotion: mv.promotion } : null;
      drill.awaiting = true;
      const lead = drill.lastOpponentSan
        ? "Opponent played " + drill.lastOpponentSan + " — your move."
        : "Your move — play the repertoire move.";
      setPrompt("ask", lead);
    } else {
      drill.awaiting = false;
      setPrompt("wait", "Opponent is thinking…");
      const token = ++drill.token;
      setTimeout(function () {
        if (token !== drill.token || mode !== "drill") return;  // stale / switched away
        chess.move(node.san);
        board.setPosition(chess.fen(), true);
        if (node.name) { drill.lineName = drill.opening.name + " — " + node.name; updateDrillHeader(); }
        renderMoves();
        drill.lastOpponentSan = node.san;
        drill.pos++;
        advanceDrill();
      }, 600);
    }
  }

  // All root-to-leaf lines of a repertoire tree (each line = array of nodes).
  function enumerateLines(tree) {
    const lines = [];
    function walk(node, acc) {
      const p = acc.concat(node);
      const kids = node.children || [];
      if (!kids.length) { lines.push(p); return; }
      kids.forEach(function (k) { walk(k, p); });
    }
    tree.forEach(function (root) { walk(root, []); });
    return lines;
  }

  function validateDrill(event, target) {
    if (!drill.awaiting || !drill.expectedMove) return false;

    if (target.promotion) {
      promotionPending = true;
      const colorEnum = drill.userColor === "w" ? LIB.COLOR.white : LIB.COLOR.black;
      board.showPromotionDialog(event.squareTo, colorEnum, function (result) {
        promotionPending = false;
        const RESULT = LIB.PROMOTION_DIALOG_RESULT_TYPE;
        const promo = result.type === RESULT.pieceSelected ? result.piece.charAt(1) : null;
        const matches = promo &&
          event.squareFrom === drill.expectedMove.from &&
          event.squareTo === drill.expectedMove.to &&
          promo === drill.expectedMove.promotion;
        if (matches) {
          chess.move({ from: event.squareFrom, to: event.squareTo, promotion: promo });
          onDrillCorrect();
          board.setPosition(chess.fen(), true);
          drill.awaiting = false;
          advanceDrill();
        } else {
          if (promo) onDrillWrong(null);
          board.setPosition(chess.fen(), true); // revert
        }
      });
      return true;
    }

    if (event.squareFrom === drill.expectedMove.from && event.squareTo === drill.expectedMove.to) {
      chess.move({ from: event.squareFrom, to: event.squareTo });
      onDrillCorrect();
      drill.justCorrect = true; // onFinished will advance once the board settles
      return true;
    }

    onDrillWrong(target);
    return false; // snap the wrong move back
  }

  function onDrillCorrect() {
    const node = drill.expectedNode;
    board.removeMarkers();
    noteMove(true);
    setFeedback("ok", "✓ " + node.san + (node.idea ? " — " + node.idea : ""));
    drill.pos++;
  }

  function fmtCp(cp) {
    if (cp == null) return "?";
    if (cp >= 9000) return "+M";
    if (cp <= -9000) return "-M";
    return (cp >= 0 ? "+" : "") + (cp / 100).toFixed(1);
  }

  function drillEvalMsg(fen, playedSan, correctSan) {
    if (!window.LINE_EVALS) return null;
    const key = fen.split(" ").slice(0, 4).join(" ");
    const entry = window.LINE_EVALS[key];
    if (!entry) return null;
    const bare = playedSan.replace(/[+#]/g, "");
    const alt = entry.alts.find(function (a) { return a.san === bare; });
    const bCp = entry.book.cp;
    if (!alt) return "Not a top engine candidate. Play " + correctSan + " (" + fmtCp(bCp) + ")";
    const delta = bCp - alt.cp;
    if (delta <= 20) return bare + " also works (" + fmtCp(alt.cp) + "), but " + correctSan + " (" + fmtCp(bCp) + ") is the precise repertoire choice";
    if (delta <= 100) return bare + " is playable (" + fmtCp(alt.cp) + ") but " + correctSan + " (" + fmtCp(bCp) + ") is more accurate";
    return bare + " costs significant ground (" + fmtCp(alt.cp) + "). Play " + correctSan + " (" + fmtCp(bCp) + ")";
  }

  function onDrillWrong(playedMove) {
    const node = drill.expectedNode;
    drill.failed = true;
    noteMove(false);
    const idea = node.idea ? " — " + node.idea : "";
    let base = playedMove ? drillEvalMsg(chess.fen(), playedMove.san, node.san) : null;
    if (!base) base = "Not the repertoire move. Play " + node.san;
    setFeedback("bad", "✗ " + base + idea + ". (Try it on the board.)");
  }

  // ---------- drill controls ----------
  function hint() {
    if (mode !== "drill" || !drill.awaiting || !drill.expectedMove) return;
    board.removeMarkers();
    board.addMarker(LIB.MARKER_TYPE.frame, drill.expectedMove.from);
    const pc = chess.get(drill.expectedMove.from);
    setPrompt("ask", "Hint: move your " + pieceName(pc) + " on " + drill.expectedMove.from + ".");
  }

  function showMove() {
    if (mode !== "drill" || !drill.awaiting || !drill.expectedNode) return;
    const node = drill.expectedNode;
    chess.move(node.san);
    board.removeMarkers();
    board.setPosition(chess.fen(), true);
    setFeedback("", "Shown: " + node.san + (node.idea ? " — " + node.idea : ""));
    renderMoves();
    drill.failed = true;
    drill.pos++;
    drill.awaiting = false;
    advanceDrill();
  }

  function wireDrillControls() {
    byId("btn-drill-new").addEventListener("click", function () { startDrill(byId("drill-opening").value); });
    byId("btn-hint").addEventListener("click", hint);
    byId("btn-show").addEventListener("click", showMove);
    byId("drill-opening").addEventListener("change", function () { startDrill(byId("drill-opening").value); });
  }

  function populateOpenings() {
    const sel = byId("drill-opening");
    sel.innerHTML = "";
    const reps = window.REPERTOIRE;
    if (!reps) { const o = document.createElement("option"); o.textContent = "(no data)"; sel.appendChild(o); return; }
    Object.keys(reps).forEach(function (id) {
      const op = reps[id];
      const o = document.createElement("option");
      o.value = op.id;
      o.textContent = op.name + " — you play " + (op.userColor === "w" ? "White" : "Black");
      sel.appendChild(o);
    });
  }

  function updateDrillHeader() { byId("drill-line").textContent = drill.lineName || (drill.opening ? drill.opening.name : ""); }

  // ---------- plan card (the "now what?" guidance shown when a drill line completes) ----------
  function showPlan(plan) {
    const el = byId("drill-plan");
    if (!el) return;
    function row(label, text) {
      return text ? '<div class="plan-row"><span class="plan-label">' + label +
        '</span><span class="plan-text">' + text + "</span></div>" : "";
    }
    el.innerHTML =
      '<div class="plan-title">Your plan from here</div>' +
      (plan.structure ? '<div class="plan-structure">' + plan.structure + "</div>" : "") +
      row("Plan", plan.play) +
      row("Break", plan.break) +
      row("Watch", plan.watch);
    el.classList.remove("hidden");
  }
  function hidePlan() { const el = byId("drill-plan"); if (el) { el.classList.add("hidden"); el.innerHTML = ""; } }

  // ---------- plan quiz (active recall on the plan cards) ----------
  // When a drill line with a plan completes, quiz ONE of its fields (break/play/
  // watch) before showing the card. Options are real text from OTHER verified plan
  // cards of the same color (never invented chess content); distractors that open
  // with the same move as the correct answer are excluded so only one option fits.
  const quiz = { plan: null, key: null, answered: false };
  let planPoolCache = null;

  function collectPlans() {
    if (planPoolCache) return planPoolCache;
    const pool = [];
    const reps = window.REPERTOIRE || {};
    Object.keys(reps).forEach(function (id) {
      const op = reps[id];
      enumerateLines(op.tree).forEach(function (path) {
        const leaf = path[path.length - 1];
        if (leaf && leaf.plan) pool.push({ opening: id, color: op.userColor, plan: leaf.plan });
      });
    });
    planPoolCache = pool;
    return pool;
  }

  function firstMoveToken(s) {
    return String(s).replace(/^\s*\.{3}\s*/, "").split(/[^a-zA-Z0-9-]+/)[0].toLowerCase();
  }

  function planDistractors(plan, field) {
    const mine = String(plan[field]);
    const myTok = firstMoveToken(mine);
    const color = drill.opening ? drill.opening.userColor : null;
    const texts = collectPlans().filter(function (e) {
      return e.plan !== plan && e.color === color && e.plan[field] &&
        e.plan[field] !== mine && firstMoveToken(e.plan[field]) !== myTok;
    }).map(function (e) { return e.plan[field]; });
    return shuffle(Array.from(new Set(texts)));
  }

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  const QUIZ_QUESTION = {
    break: "Quiz — what's your pawn break in this structure?",
    play: "Quiz — what's your plan from here?",
    watch: "Quiz — what must you watch out for here?"
  };

  // Returns true if a quiz was shown, false if it fell back to the plain plan card.
  function startPlanQuiz(plan) {
    const fields = shuffle(["break", "play", "watch"].filter(function (f) { return plan[f]; }));
    let field = null, distractors = null;
    for (let i = 0; i < fields.length; i++) {
      const d = planDistractors(plan, fields[i]);
      if (d.length >= 2) { field = fields[i]; distractors = d.slice(0, 2); break; }
    }
    const el = byId("drill-plan");
    if (!field || !el) { showPlan(plan); return false; }

    quiz.plan = plan;
    quiz.key = "p" + drill.lineKey.slice(1);   // p:<opening>:<sans> — mirrors the line key
    quiz.answered = false;

    const opts = shuffle([{ text: plan[field], ok: true }].concat(
      distractors.map(function (t) { return { text: t, ok: false }; })));
    el.innerHTML = '<div class="plan-title">' + QUIZ_QUESTION[field] + "</div>" +
      opts.map(function (o) {
        return '<button type="button" class="quiz-opt" data-ok="' + (o.ok ? 1 : 0) + '">' +
          escHtml(o.text) + "</button>";
      }).join("");
    el.classList.remove("hidden");

    const btns = el.querySelectorAll(".quiz-opt");
    Array.prototype.forEach.call(btns, function (btn) {
      btn.addEventListener("click", function () { answerPlanQuiz(btn, btns); });
    });
    return true;
  }

  function answerPlanQuiz(btn, btns) {
    if (quiz.answered || !quiz.plan) return;
    quiz.answered = true;
    const ok = btn.getAttribute("data-ok") === "1";
    recordItem(quiz.key, ok);
    Array.prototype.forEach.call(btns, function (b) {
      b.disabled = true;
      if (b.getAttribute("data-ok") === "1") b.classList.add("right");
      else if (b === btn) b.classList.add("wrong");
    });
    const plan = quiz.plan;
    setTimeout(function () {
      if (quiz.plan !== plan) return;   // a new line started meanwhile
      showPlan(plan);
      byId("drill-plan").insertAdjacentHTML("afterbegin",
        '<div class="quiz-verdict ' + (ok ? "ok" : "bad") + '">' +
        (ok ? "✓ You know the plan." : "✗ Not quite — read it again:") + "</div>");
      quiz.plan = null;
    }, 1400);
  }

  // ---------- tactics (Mode 2) ----------
  // Lichess convention: moves[0] is the opponent's setup move; the solver (side to
  // move after it) plays the odd indices, the opponent auto-plays the even ones.
  function startTactics(filter) {
    const all = window.PUZZLES || [];
    if (!all.length) { setFeedback("bad", "Couldn't load puzzles — is puzzles.js present?"); return; }
    puzzle.list = (filter && filter !== "all") ? all.filter(function (p) { return p.opening === filter; }) : all.slice();
    nextPuzzle();
  }

  // Pick the next puzzle by spaced repetition (missed / overdue / unseen first).
  function nextPuzzle() {
    if (!puzzle.list.length) return;
    let pz = null;
    if (forceKey && forceKey.charAt(0) === "t") {
      pz = findById(puzzle.list, forceKey.slice(2));
      forceKey = null;
    }
    if (pz) { loadPuzzle(pz); return; }
    if (window.Progress) {
      const byKey = {};
      puzzle.list.forEach(function (p) { byKey["t:" + p.id] = p; });
      pz = byKey[Progress.srsPick(Object.keys(byKey))] || puzzle.list[0];
    } else {
      pz = puzzle.list[Math.floor(Math.random() * puzzle.list.length)];
    }
    loadPuzzle(pz);
  }

  function loadPuzzle(pz) {
    const token = ++puzzle.token;
    resetReview();
    puzzle.current = pz;
    puzzle.moves = pz.moves.trim().split(/\s+/);
    puzzle.over = false;
    puzzle.awaiting = false;
    puzzle.justCorrect = false;
    puzzle.failed = false;
    puzzle.solIndex = 0;
    puzzle.expectedMove = null;

    chess = new LIB.Chess(pz.fen);
    const clone = new LIB.Chess(pz.fen);
    clone.move(uci(puzzle.moves[0]));               // setup move => the solving side
    puzzle.userColor = clone.turn();

    setBoardState(pz.fen, puzzle.userColor === "w" ? LIB.COLOR.white : LIB.COLOR.black);
    board.removeMarkers();
    updateTacticsHeader(pz);
    setFeedback("", "");
    setPrompt("wait", "Setting up…");
    renderMoves();

    setTimeout(function () {
      if (token !== puzzle.token || mode !== "tactics") return;  // stale / switched away
      chess.move(uci(puzzle.moves[0]));
      board.setPosition(chess.fen(), true);
      renderMoves();
      syncReviewToLive();
      puzzle.solIndex = 1;
      puzzle.expectedMove = uci(puzzle.moves[1]);
      puzzle.awaiting = true;
      setPrompt("ask", (puzzle.userColor === "w" ? "White" : "Black") + " to play — find the best move.");
    }, 500);
  }

  function validateTactic(event, target) {
    if (!puzzle.awaiting || !puzzle.expectedMove) return false;
    const exp = puzzle.expectedMove;

    if (target.promotion) {
      promotionPending = true;
      const colorEnum = puzzle.userColor === "w" ? LIB.COLOR.white : LIB.COLOR.black;
      board.showPromotionDialog(event.squareTo, colorEnum, function (result) {
        promotionPending = false;
        const RESULT = LIB.PROMOTION_DIALOG_RESULT_TYPE;
        const promo = result.type === RESULT.pieceSelected ? result.piece.charAt(1) : null;
        if (promo && event.squareFrom === exp.from && event.squareTo === exp.to && promo === exp.promotion) {
          chess.move({ from: exp.from, to: exp.to, promotion: promo });
          board.removeMarkers();
          noteMove(true);
          board.setPosition(chess.fen(), true);
          syncReviewToLive();
          puzzle.awaiting = false;
          advanceTactic();
        } else {
          if (promo) onTacticWrong();
          board.setPosition(chess.fen(), true);
        }
      });
      return true;
    }

    if (event.squareFrom === exp.from && event.squareTo === exp.to) {
      chess.move({ from: exp.from, to: exp.to });
      board.removeMarkers();
      noteMove(true);
      puzzle.justCorrect = true;   // onFinished reconciles, then calls advanceTactic()
      return true;
    }

    onTacticWrong();
    return false;                  // wrong move snaps back; retry allowed
  }

  function onTacticWrong() { puzzle.failed = true; noteMove(false); setFeedback("bad", "✗ Not the move — try again."); }

  // After a correct solver move: auto-play the opponent's reply, then set the next one.
  function advanceTactic() {
    const next = puzzle.solIndex + 1;
    if (next >= puzzle.moves.length) { puzzleSolved(); return; }
    const token = puzzle.token;
    setPrompt("wait", "…");
    setTimeout(function () {
      if (token !== puzzle.token || mode !== "tactics") return;
      chess.move(uci(puzzle.moves[next]));
      board.setPosition(chess.fen(), true);
      renderMoves();
      syncReviewToLive();
      const userNext = next + 1;
      if (userNext >= puzzle.moves.length) { puzzleSolved(); return; }
      puzzle.solIndex = userNext;
      puzzle.expectedMove = uci(puzzle.moves[userNext]);
      puzzle.awaiting = true;
      setFeedback("ok", "✓ Correct — keep going.");
      setPrompt("ask", "Find the next move.");
    }, 450);
  }

  function puzzleSolved() {
    puzzle.awaiting = false;
    puzzle.over = true;
    board.removeMarkers();
    noteSolved();
    if (puzzle.current) recordItem("t:" + puzzle.current.id, !puzzle.failed);
    const t = prettyThemes(puzzle.current && puzzle.current.themes);
    setFeedback("ok", "✓ Solved!" + (t ? "  (" + t + ")" : ""));
    setPrompt("done", "Use ← → to review the moves, or “New puzzle”.");
    syncReviewToLive();
  }

  function tacticHint() {
    if (mode !== "tactics" || !puzzle.awaiting || !puzzle.expectedMove) return;
    board.removeMarkers();
    board.addMarker(LIB.MARKER_TYPE.frame, puzzle.expectedMove.from);
    const pc = chess.get(puzzle.expectedMove.from);
    setPrompt("ask", "Hint: move your " + pieceName(pc) + " on " + puzzle.expectedMove.from + ".");
  }

  function showSolution() {
    if (mode !== "tactics" || puzzle.over || !puzzle.moves.length) return;
    puzzle.awaiting = false;
    puzzle.failed = true;
    if (puzzle.current) recordItem("t:" + puzzle.current.id, false);
    board.removeMarkers();
    const token = puzzle.token;
    (function step() {
      if (token !== puzzle.token || mode !== "tactics") return;
      if (puzzle.solIndex >= puzzle.moves.length) {
        puzzle.over = true;
        setFeedback("", "Solution shown.");
        setPrompt("done", "Use ← → to review the moves, or “New puzzle”.");
        return;
      }
      chess.move(uci(puzzle.moves[puzzle.solIndex]));
      board.setPosition(chess.fen(), true);
      renderMoves();
      syncReviewToLive();
      puzzle.solIndex++;
      setTimeout(step, 450);
    })();
  }

  function updateTacticsHeader(pz) {
    const reps = window.REPERTOIRE || {};
    const name = reps[pz.opening] ? reps[pz.opening].name : pz.opening;
    byId("tactics-line").textContent = name + "  ·  rated " + pz.rating;
  }

  // ---------- My Mistakes (find-the-better-move from your own chess.com games) ----------
  // Each item is a single position (you to move) where you dropped >= ~1.5 pawns in a
  // real game; the "solution" is the engine's move. One-move puzzles — solve and move on.
  function startMistakes(filter) {
    const all = window.MY_MISTAKES || [];
    if (!all.length) {
      mist.current = null; mist.over = true; mist.awaiting = false;
      setFeedback("bad", "No mistake data yet — run build-my-mistakes.ps1 to generate my-mistakes.js, then reload.");
      setPrompt("", "");
      return;
    }
    mist.list = (filter && filter !== "all") ? all.filter(function (m) { return m.opening === filter; }) : all.slice();
    if (!mist.list.length) { setFeedback("bad", "No recorded mistakes in that opening yet."); setPrompt("", ""); return; }
    nextMistake();
  }

  function nextMistake() {
    if (!mist.list.length) { startMistakes(byId("mistakes-filter").value); return; }
    let m = null;
    if (forceKey && forceKey.charAt(0) === "m") {
      m = findById(mist.list, forceKey.slice(2));
      forceKey = null;
    }
    if (m) { loadMistake(m); return; }
    if (window.Progress) {
      const byKey = {};
      mist.list.forEach(function (x) { byKey["m:" + x.id] = x; });
      m = byKey[Progress.srsPick(Object.keys(byKey))] || mist.list[0];
    } else {
      m = mist.list[Math.floor(Math.random() * mist.list.length)];
    }
    loadMistake(m);
  }

  function loadMistake(m) {
    mist.current = m;
    mist.userColor = m.color;
    mist.expectedMove = uci(m.best);
    mist.over = false; mist.failed = false; mist.justCorrect = false;
    chess = new LIB.Chess(m.fen);
    setBoardState(m.fen, m.color === "w" ? LIB.COLOR.white : LIB.COLOR.black);
    board.removeMarkers();
    updateMistakeHeader(m);
    setFeedback("", "");
    renderMoves();
    mist.awaiting = true;
    setPrompt("ask", (m.color === "w" ? "White" : "Black") + " to move — you slipped here in a real game. Find the stronger move.");
  }

  function updateMistakeHeader(m) {
    const reps = window.REPERTOIRE || {};
    const name = reps[m.opening] ? reps[m.opening].name : m.opening;
    byId("mistakes-line").textContent = name + "  ·  move " + m.moveNo + "  ·  your game " + m.date;
  }

  function validateMistake(event, target) {
    if (!mist.awaiting || !mist.expectedMove) return false;
    const exp = mist.expectedMove;

    if (target.promotion) {
      promotionPending = true;
      const colorEnum = mist.userColor === "w" ? LIB.COLOR.white : LIB.COLOR.black;
      board.showPromotionDialog(event.squareTo, colorEnum, function (result) {
        promotionPending = false;
        const RESULT = LIB.PROMOTION_DIALOG_RESULT_TYPE;
        const promo = result.type === RESULT.pieceSelected ? result.piece.charAt(1) : null;
        if (promo && event.squareFrom === exp.from && event.squareTo === exp.to && promo === exp.promotion) {
          chess.move({ from: exp.from, to: exp.to, promotion: promo });
          board.removeMarkers();
          noteMove(true);
          board.setPosition(chess.fen(), true);
          mist.awaiting = false;
          mistakeSolved();
        } else {
          if (promo) onMistakeWrong();
          board.setPosition(chess.fen(), true);
        }
      });
      return true;
    }

    if (event.squareFrom === exp.from && event.squareTo === exp.to) {
      chess.move({ from: exp.from, to: exp.to });
      board.removeMarkers();
      noteMove(true);
      mist.justCorrect = true;   // onFinished reconciles, then calls mistakeSolved()
      return true;
    }

    onMistakeWrong();
    return false;                // wrong move snaps back; retry allowed
  }

  function onMistakeWrong() {
    mist.failed = true;
    noteMove(false);
    setFeedback("bad", "✗ Not the strongest move. Try again, or “Show solution”.");
  }

  function mistakeSolved() {
    mist.over = true;
    mist.awaiting = false;
    board.removeMarkers();
    noteSolved();
    if (mist.current) recordItem("m:" + mist.current.id, !mist.failed);
    showMistakeOutcome("ok");
  }

  // Reveal the answer without crediting a solve (Show solution button).
  function revealMistake() {
    if (mode !== "mistakes" || mist.over || !mist.current) return;
    mist.failed = true;
    mist.awaiting = false;
    mist.over = true;
    const exp = mist.expectedMove;
    chess.move({ from: exp.from, to: exp.to, promotion: exp.promotion });
    board.removeMarkers();
    board.setPosition(chess.fen(), true);
    renderMoves();
    if (mist.current) recordItem("m:" + mist.current.id, false);
    showMistakeOutcome("");
  }

  function showMistakeOutcome(kind) {
    const m = mist.current;
    setFeedback(kind || "ok", "✓ " + m.bestSan + (m.idea ? " — it " + m.idea + "." : "."));
    setPrompt("done",
      (m.pv ? "The idea: " + m.pv + ".  " : "") +
      "In your game (" + m.date + ") you played " + m.playedSan +
      ", which let the eval slide from " + mcp(m.cpBefore) + " to " + mcp(m.cpAfter) +
      ". Press “Next mistake”.");
  }

  function mistakeHint() {
    if (mode !== "mistakes" || !mist.awaiting || !mist.expectedMove) return;
    board.removeMarkers();
    board.addMarker(LIB.MARKER_TYPE.frame, mist.expectedMove.from);
    const pc = chess.get(mist.expectedMove.from);
    setPrompt("ask", "Hint: move your " + pieceName(pc) + " on " + mist.expectedMove.from + ".");
  }

  function wireMistakesControls() {
    byId("btn-mistakes-next").addEventListener("click", nextMistake);
    byId("btn-mistakes-hint").addEventListener("click", mistakeHint);
    byId("btn-mistakes-solution").addEventListener("click", revealMistake);
    byId("mistakes-filter").addEventListener("change", function () { startMistakes(byId("mistakes-filter").value); });
  }

  function populateMistakesFilter() {
    const sel = byId("mistakes-filter");
    if (!sel) return;
    sel.innerHTML = "";
    const opts = [["all", "All openings"]];
    const reps = window.REPERTOIRE || {};
    Object.keys(reps).forEach(function (id) { opts.push([id, reps[id].name]); });
    opts.forEach(function (pair) {
      const o = document.createElement("option");
      o.value = pair[0]; o.textContent = pair[1]; sel.appendChild(o);
    });
  }

  // ---------- Reflex / Blunder Check (spot the one-move shot, fast) ----------
  // Each item (window.BLUNDER_DRILLS, baked by build-blunder-drills.ps1) is a position
  // from your own game where it's your move and a UNIQUE strong shot exists. Mechanically
  // like My Mistakes, but framed for speed and graded on whether you spot the shot.
  function startReflex(filter) {
    const all = window.BLUNDER_DRILLS || [];
    if (!all.length) {
      reflex.current = null; reflex.over = true; reflex.awaiting = false;
      setFeedback("bad", "No reflex drills yet — run build-blunder-drills.ps1 to generate blunder-drills.js, then reload.");
      setPrompt("", "");
      return;
    }
    reflex.list = (filter && filter !== "all") ? all.filter(function (d) { return d.opening === filter; }) : all.slice();
    if (!reflex.list.length) { setFeedback("bad", "No reflex drills in that opening yet."); setPrompt("", ""); return; }
    nextReflex();
  }

  function nextReflex() {
    if (!reflex.list.length) { startReflex(byId("reflex-filter").value); return; }
    let d = null;
    if (forceKey && forceKey.charAt(0) === "b") {
      d = findById(reflex.list, forceKey.slice(2));
      forceKey = null;
    }
    if (d) { loadReflex(d); return; }
    if (window.Progress) {
      const byKey = {};
      reflex.list.forEach(function (x) { byKey["b:" + x.id] = x; });
      d = byKey[Progress.srsPick(Object.keys(byKey))] || reflex.list[0];
    } else {
      d = reflex.list[Math.floor(Math.random() * reflex.list.length)];
    }
    loadReflex(d);
  }

  function loadReflex(d) {
    reflex.current = d;
    reflex.userColor = d.color;
    reflex.expectedMove = uci(d.best);
    reflex.over = false; reflex.failed = false; reflex.justCorrect = false;
    reflex.startedAt = Date.now();
    chess = new LIB.Chess(d.fen);
    setBoardState(d.fen, d.color === "w" ? LIB.COLOR.white : LIB.COLOR.black);
    board.removeMarkers();
    updateReflexHeader(d);
    setFeedback("", "");
    renderMoves();
    reflex.awaiting = true;
    setPrompt("ask", "⚡ " + (d.color === "w" ? "White" : "Black") +
      " to move — something's hanging or there's a one-move shot. Find it fast.");
  }

  function updateReflexHeader(d) {
    const reps = window.REPERTOIRE || {};
    const name = reps[d.opening] ? reps[d.opening].name : d.opening;
    byId("reflex-line").textContent = name + "  ·  move " + d.moveNo + "  ·  your game " + d.date;
  }

  // ---------- Model games (guess the master's move) ----------
  // Real games baked by build-model-games.ps1 (window.MODEL_GAMES): you play the
  // winner's side of a strong game in your opening, one guess per move; a wrong
  // guess reveals and auto-plays the game move. Score = how often you match.
  const game = {
    current: null, sans: [], pos: 0, userColor: "w",
    matched: 0, total: 0, awaiting: false, justCorrect: false, over: false,
    expectedMove: null, expectedSan: null,
    token: 0,                // guards stale auto-play setTimeouts across game/mode changes
  };

  function populateGamesPick() {
    const sel = byId("games-pick");
    if (!sel) return;
    sel.innerHTML = "";
    const list = window.MODEL_GAMES || [];
    if (!list.length) {
      const o = document.createElement("option");
      o.textContent = "(no games baked yet)";
      sel.appendChild(o);
      return;
    }
    const reps = window.REPERTOIRE || {};
    list.forEach(function (g) {
      const o = document.createElement("option");
      o.value = g.id;
      const name = reps[g.opening] ? reps[g.opening].name : g.opening;
      o.textContent = name + " — " + g.white + " vs " + g.black + (g.when ? " (" + g.when + ")" : "");
      sel.appendChild(o);
    });
  }

  function startGames(gameId) {
    const list = window.MODEL_GAMES || [];
    if (!list.length) {
      game.current = null; game.over = true; game.awaiting = false;
      setFeedback("bad", "No model games yet — run build-model-games.ps1 to generate model-games.js, then reload.");
      setPrompt("", "");
      return;
    }
    const g = findById(list, gameId) || list[0];
    game.current = g;
    game.sans = g.sans;
    game.userColor = g.color;
    game.pos = 0; game.matched = 0; game.total = 0;
    game.over = false; game.awaiting = false; game.justCorrect = false;
    game.token++;
    chess = new LIB.Chess();
    setBoardState(chess.fen(), g.color === "w" ? LIB.COLOR.white : LIB.COLOR.black);
    board.removeMarkers();
    updateGamesHeader();
    setFeedback("", "");
    renderMoves();
    advanceGame();
  }

  function masterName() {
    const g = game.current;
    if (!g) return "";
    return g.color === "w" ? g.white : g.black;
  }

  function updateGamesHeader() {
    const g = game.current;
    if (!g) return;
    const reps = window.REPERTOIRE || {};
    const name = reps[g.opening] ? reps[g.opening].name : g.opening;
    byId("games-line").textContent = name + "  ·  " + g.white + " (" + g.wElo + ") vs " +
      g.black + " (" + g.bElo + ")  ·  " + (g.source || "") + (g.when ? " " + g.when : "") +
      "  ·  matched " + game.matched + "/" + game.total;
  }

  function advanceGame() {
    if (game.over) return;
    if (game.pos >= game.sans.length) {
      game.over = true;
      game.awaiting = false;
      noteSolved();
      const pct = game.total ? Math.round(100 * game.matched / game.total) : 0;
      const res = game.current && game.current.result ? " (" + game.current.result + ")" : "";
      setPrompt("done", "✓ Game over" + res + ". You matched " + game.matched + " of " + game.total +
        " moves (" + pct + "%). Matching a strong player even half the time is excellent.");
      return;
    }
    const san = game.sans[game.pos];
    if (chess.turn() === game.userColor) {
      const clone = new LIB.Chess(chess.fen());
      const mv = clone.move(san);
      if (!mv) {   // shouldn't happen — moves are build-time validated
        game.over = true;
        setFeedback("bad", "Bad game data at ply " + game.pos + " (" + san + ").");
        return;
      }
      game.expectedMove = { from: mv.from, to: mv.to, promotion: mv.promotion };
      game.expectedSan = san;
      game.awaiting = true;
      const moveNo = Math.floor(game.pos / 2) + 1;
      setPrompt("ask", "Move " + moveNo + " — what did " + masterName() + " play?");
    } else {
      game.awaiting = false;
      const token = ++game.token;
      setTimeout(function () {
        if (token !== game.token || mode !== "games") return;
        chess.move(san);
        board.setPosition(chess.fen(), true);
        renderMoves();
        game.pos++;
        advanceGame();
      }, 500);
    }
  }

  // One guess per ply: ok=true means the guess matched the game move (already
  // applied by the caller); ok=false reveals and auto-plays the game move.
  function onGameGuess(ok, played) {
    game.total++;
    board.removeMarkers();
    noteMove(ok);
    if (ok) {
      game.matched++;
      game.pos++;
      setFeedback("ok", "✓ " + game.expectedSan + " — matched!");
    } else {
      game.awaiting = false;
      setFeedback("bad", "✗ " + (played ? "You tried " + played.san + " — " : "") +
        masterName() + " played " + game.expectedSan + ".");
      const token = ++game.token;
      setTimeout(function () {
        if (token !== game.token || mode !== "games") return;
        chess.move(game.expectedSan);
        board.setPosition(chess.fen(), true);
        renderMoves();
        game.pos++;
        advanceGame();
      }, 1000);
    }
    updateGamesHeader();
  }

  function validateGame(event, target) {
    if (!game.awaiting || !game.expectedMove) return false;
    const exp = game.expectedMove;

    if (target.promotion) {
      promotionPending = true;
      const colorEnum = game.userColor === "w" ? LIB.COLOR.white : LIB.COLOR.black;
      board.showPromotionDialog(event.squareTo, colorEnum, function (result) {
        promotionPending = false;
        const RESULT = LIB.PROMOTION_DIALOG_RESULT_TYPE;
        const promo = result.type === RESULT.pieceSelected ? result.piece.charAt(1) : null;
        if (promo && event.squareFrom === exp.from && event.squareTo === exp.to && promo === exp.promotion) {
          chess.move({ from: exp.from, to: exp.to, promotion: promo });
          onGameGuess(true, null);
          board.setPosition(chess.fen(), true);
          game.awaiting = false;
          advanceGame();
        } else {
          if (promo) onGameGuess(false, null);
          board.setPosition(chess.fen(), true);
        }
      });
      return true;
    }

    if (event.squareFrom === exp.from && event.squareTo === exp.to) {
      chess.move({ from: event.squareFrom, to: event.squareTo });
      onGameGuess(true, null);
      game.justCorrect = true;   // onFinished advances once the board settles
      return true;
    }

    onGameGuess(false, target);
    return false;   // snap back; the game move auto-plays from onGameGuess
  }

  function gamesHint() {
    if (mode !== "games" || !game.awaiting || !game.expectedMove) return;
    board.removeMarkers();
    board.addMarker(LIB.MARKER_TYPE.frame, game.expectedMove.from);
    const pc = chess.get(game.expectedMove.from);
    setPrompt("ask", "Hint: " + masterName() + " moved the " + pieceName(pc) + " on " + game.expectedMove.from + ".");
  }

  function gamesShowMove() {
    if (mode !== "games" || !game.awaiting || !game.expectedMove) return;
    onGameGuess(false, null);   // counts as a miss; reveals and plays the game move
  }

  function wireGamesControls() {
    byId("btn-games-restart").addEventListener("click", function () { startGames(byId("games-pick").value); });
    byId("btn-games-hint").addEventListener("click", gamesHint);
    byId("btn-games-show").addEventListener("click", gamesShowMove);
    byId("games-pick").addEventListener("change", function () { startGames(byId("games-pick").value); });
  }

  function validateReflex(event, target) {
    if (!reflex.awaiting || !reflex.expectedMove) return false;
    const exp = reflex.expectedMove;

    if (target.promotion) {
      promotionPending = true;
      const colorEnum = reflex.userColor === "w" ? LIB.COLOR.white : LIB.COLOR.black;
      board.showPromotionDialog(event.squareTo, colorEnum, function (result) {
        promotionPending = false;
        const RESULT = LIB.PROMOTION_DIALOG_RESULT_TYPE;
        const promo = result.type === RESULT.pieceSelected ? result.piece.charAt(1) : null;
        if (promo && event.squareFrom === exp.from && event.squareTo === exp.to && promo === exp.promotion) {
          chess.move({ from: exp.from, to: exp.to, promotion: promo });
          board.removeMarkers();
          noteMove(true);
          board.setPosition(chess.fen(), true);
          reflex.awaiting = false;
          reflexSolved();
        } else {
          if (promo) onReflexWrong();
          board.setPosition(chess.fen(), true);
        }
      });
      return true;
    }

    if (event.squareFrom === exp.from && event.squareTo === exp.to) {
      chess.move({ from: exp.from, to: exp.to });
      board.removeMarkers();
      noteMove(true);
      reflex.justCorrect = true;   // onFinished reconciles, then calls reflexSolved()
      return true;
    }

    onReflexWrong();
    return false;                  // wrong move snaps back; retry allowed
  }

  function onReflexWrong() {
    reflex.failed = true;
    noteMove(false);
    setFeedback("bad", "✗ Not the shot — look again for a hanging piece or a forcing move.");
  }

  function reflexSolved() {
    reflex.over = true;
    reflex.awaiting = false;
    board.removeMarkers();
    noteSolved();
    if (reflex.current) recordItem("b:" + reflex.current.id, !reflex.failed);
    showReflexOutcome("ok");
  }

  // Reveal the answer without crediting a solve (Show solution button).
  function revealReflex() {
    if (mode !== "reflex" || reflex.over || !reflex.current) return;
    reflex.failed = true;
    reflex.awaiting = false;
    reflex.over = true;
    const exp = reflex.expectedMove;
    chess.move({ from: exp.from, to: exp.to, promotion: exp.promotion });
    board.removeMarkers();
    board.setPosition(chess.fen(), true);
    renderMoves();
    if (reflex.current) recordItem("b:" + reflex.current.id, false);
    showReflexOutcome("");
  }

  function showReflexOutcome(kind) {
    const d = reflex.current;
    const secs = reflex.startedAt ? ((Date.now() - reflex.startedAt) / 1000).toFixed(1) : null;
    const fast = (kind === "ok" && !reflex.failed && secs && parseFloat(secs) <= 5);
    setFeedback(kind || "ok", "✓ " + d.bestSan + " — " + d.theme + " (" + mcp(d.swingCp) + ")." +
      (kind === "ok" && !reflex.failed && secs ? "  " + (fast ? "⚡ " : "") + "solved in " + secs + "s" : ""));
    setPrompt("done",
      (d.pv ? "The shot: " + d.pv + ".  " : "") +
      "From your game (" + d.date + "): " +
      (d.found ? "you spotted this one — nice." : "you missed it then — you played " + d.playedSan + ".") +
      " Press “Next”.");
  }

  function reflexHint() {
    if (mode !== "reflex" || !reflex.awaiting || !reflex.expectedMove) return;
    board.removeMarkers();
    board.addMarker(LIB.MARKER_TYPE.frame, reflex.expectedMove.from);
    const pc = chess.get(reflex.expectedMove.from);
    setPrompt("ask", "Hint: your " + pieceName(pc) + " on " + reflex.expectedMove.from + " has a shot.");
  }

  function wireReflexControls() {
    byId("btn-reflex-next").addEventListener("click", nextReflex);
    byId("btn-reflex-hint").addEventListener("click", reflexHint);
    byId("btn-reflex-solution").addEventListener("click", revealReflex);
    byId("reflex-filter").addEventListener("change", function () { startReflex(byId("reflex-filter").value); });
  }

  function populateReflexFilter() {
    const sel = byId("reflex-filter");
    if (!sel) return;
    sel.innerHTML = "";
    const opts = [["all", "All openings"]];
    const reps = window.REPERTOIRE || {};
    Object.keys(reps).forEach(function (id) { opts.push([id, reps[id].name]); });
    opts.forEach(function (pair) {
      const o = document.createElement("option");
      o.value = pair[0]; o.textContent = pair[1]; sel.appendChild(o);
    });
  }

  // centipawns from your side -> "+1.2" / "-0.8"; clamped mate-ish reads as +M / -M
  function mcp(cp) {
    if (cp >= 2000) return "+M";
    if (cp <= -2000) return "-M";
    return (cp >= 0 ? "+" : "") + (cp / 100).toFixed(1);
  }

  // ---------- tactics: move-by-move review (← / →), available throughout ----------
  // The "spine" = positions from the puzzle's start FEN through the live position
  // (only moves actually played so far — so reviewing never spoils the solution).
  function tacticSpine() {
    if (!puzzle.current) return [];
    const fens = [puzzle.current.fen];
    chess.history({ verbose: true }).forEach(function (m) { fens.push(m.after); });
    return fens;
  }

  // Call after any move is applied: snap review back to the live position, show the bar.
  function syncReviewToLive() {
    if (mode !== "tactics" || !puzzle.current) return;
    const live = chess.history().length;
    puzzle.reviewIndex = live;
    const rv = byId("tactics-review");
    if (rv) rv.classList.toggle("hidden", live < 1);   // show once there's a move to review
    updateReviewLabel();
  }

  function resetReview() {
    puzzle.reviewIndex = 0;
    const rv = byId("tactics-review");
    if (rv) rv.classList.add("hidden");
  }

  function reviewGo(delta) {
    if (mode !== "tactics" || !puzzle.current) return;
    const spine = tacticSpine();
    const live = spine.length - 1;
    if (live < 1) return;
    const i = Math.max(0, Math.min(live, puzzle.reviewIndex + delta));
    if (i === puzzle.reviewIndex) return;
    puzzle.reviewIndex = i;
    board.removeMarkers();
    board.setPosition(spine[i], true);
    if (i > 0) {                                        // highlight the move that led here
      const m = chess.history({ verbose: true })[i - 1];
      if (m) { board.addMarker(LIB.MARKER_TYPE.frame, m.from); board.addMarker(LIB.MARKER_TYPE.frame, m.to); }
    }
    updateReviewLabel();
  }

  function updateReviewLabel() {
    const el = byId("review-label");
    if (!el || mode !== "tactics" || !puzzle.current) return;
    const live = chess.history().length;
    el.textContent = puzzle.reviewIndex === 0 ? "Start" : ("Move " + puzzle.reviewIndex + " / " + live);
  }

  function wireTacticsControls() {
    byId("btn-tactics-next").addEventListener("click", nextPuzzle);
    byId("btn-tactics-hint").addEventListener("click", tacticHint);
    byId("btn-tactics-solution").addEventListener("click", showSolution);
    byId("tactics-filter").addEventListener("change", function () { startTactics(byId("tactics-filter").value); });
    byId("btn-rev-prev").addEventListener("click", function () { reviewGo(-1); });
    byId("btn-rev-next").addEventListener("click", function () { reviewGo(1); });
  }

  // Keyboard shortcuts: ← / → review a tactic's moves; N = new / next item in the
  // current mode (or advances the guided session once the item is done); H = hint.
  function wireKeyboard() {
    const PRIMARY = { play: "btn-new", drill: "btn-drill-new", tactics: "btn-tactics-next", mistakes: "btn-mistakes-next", reflex: "btn-reflex-next" };
    const HINT = { drill: "btn-hint", tactics: "btn-tactics-hint", mistakes: "btn-mistakes-hint", reflex: "btn-reflex-hint", games: "btn-games-hint" };
    document.addEventListener("keydown", function (e) {
      const t = e.target;
      if (t && /^(SELECT|INPUT|TEXTAREA)$/.test(t.tagName)) return; // don't hijack form controls
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        if (mode !== "tactics" || !puzzle.current) return;
        e.preventDefault();
        reviewGo(e.key === "ArrowLeft" ? -1 : 1);
        return;
      }
      const k = e.key.toLowerCase();
      if (k === "n") {
        if (session.active) {   // mid-session, N only advances; never loads off-queue items
          const next = byId("btn-session-next");
          if (!next.disabled) next.click();
          return;
        }
        if (PRIMARY[mode]) byId(PRIMARY[mode]).click();
      } else if (k === "h") {
        if (HINT[mode]) byId(HINT[mode]).click();
      }
    });
  }

  function populateTacticsFilter() {
    const sel = byId("tactics-filter");
    sel.innerHTML = "";
    const opts = [["all", "All openings"]];
    const reps = window.REPERTOIRE || {};
    Object.keys(reps).forEach(function (id) { opts.push([id, reps[id].name]); });
    opts.forEach(function (pair) {
      const o = document.createElement("option");
      o.value = pair[0]; o.textContent = pair[1]; sel.appendChild(o);
    });
  }

  function uci(m) { return { from: m.slice(0, 2), to: m.slice(2, 4), promotion: m.length > 4 ? m[4] : undefined }; }

  function prettyThemes(themes) {
    if (!themes) return "";
    const map = {
      fork: "fork", pin: "pin", skewer: "skewer", mate: "mate", mateIn1: "mate in 1", mateIn2: "mate in 2",
      mateIn3: "mate in 3", mateIn4: "mate in 4", sacrifice: "sacrifice", discoveredAttack: "discovered attack",
      doubleCheck: "double check", hangingPiece: "hanging piece", trappedPiece: "trapped piece", deflection: "deflection",
      attraction: "attraction", clearance: "clearance", interference: "interference", backRankMate: "back-rank mate",
      smotheredMate: "smothered mate", kingsideAttack: "kingside attack", queensideAttack: "queenside attack",
      promotion: "promotion", advancedPawn: "advanced pawn", capturingDefender: "removing the defender", xRayAttack: "x-ray"
    };
    const labels = themes.split(/\s+/).map(function (t) { return map[t]; }).filter(Boolean);
    return Array.from(new Set(labels)).slice(0, 2).join(" · ");
  }

  // ---------- free-play controls ----------
  function wirePlayControls() {
    byId("btn-new").addEventListener("click", function () {
      chess.reset(); board.removeMarkers(); board.setPosition(chess.fen(), true); updateStatus();
    });
    byId("btn-undo").addEventListener("click", function () {
      if (!chess.undo()) return; board.removeMarkers(); board.setPosition(chess.fen(), true); updateStatus();
    });
    byId("btn-flip").addEventListener("click", function () {
      buildBoard(chess.fen(), orientation === LIB.COLOR.white ? LIB.COLOR.black : LIB.COLOR.white);
    });
    byId("btn-fen").addEventListener("click", function () {
      const fen = chess.fen(), btn = byId("btn-fen");
      const flash = function (t) { btn.textContent = t; setTimeout(function () { btn.textContent = "Copy FEN"; }, 1200); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(fen).then(function () { flash("Copied!"); }, function () { window.prompt("Copy this FEN:", fen); });
      } else { window.prompt("Copy this FEN:", fen); }
    });
  }

  function wireTabs() {
    byId("tab-today").addEventListener("click", function () { setMode("today"); });
    byId("tab-play").addEventListener("click", function () { setMode("play"); });
    byId("tab-drill").addEventListener("click", function () { setMode("drill"); });
    byId("tab-tactics").addEventListener("click", function () { setMode("tactics"); });
    byId("tab-mistakes").addEventListener("click", function () { setMode("mistakes"); });
    byId("tab-reflex").addEventListener("click", function () { setMode("reflex"); });
    byId("tab-games").addEventListener("click", function () { setMode("games"); });
    byId("tab-stats").addEventListener("click", function () { setMode("stats"); });
  }

  function wireStatsControls() {
    byId("stats-dash").addEventListener("click", function (ev) {
      const row = ev.target.closest ? ev.target.closest(".weak-row") : null;
      if (row && row.getAttribute("data-key")) trainWeakSpot(row.getAttribute("data-key"));
    });
    byId("btn-stats-reset").addEventListener("click", function () {
      if (window.confirm("Reset all progress? This can't be undone.")) {
        if (window.Progress) Progress.reset();
        renderStats();
        renderStatsView();
      }
    });
  }

  // ---------- stats dashboard (step 4) ----------
  function renderStatsView() {
    const el = byId("stats-dash");
    if (!el || !window.Progress) return;
    const p = Progress.get();
    const acc = p.totals.attempts ? Math.round(100 * p.totals.correct / p.totals.attempts) : 0;

    const cards =
      statCard("Streak", p.streak.current, p.streak.current > 0) +
      statCard("Best", p.streak.best) +
      statCard("Today", Progress.todayCount()) +
      statCard("Solved", p.totals.solved) +
      statCard("Accuracy", acc + "%");

    const reps = window.REPERTOIRE || {};
    let openingBars = "";
    ["ruy_lopez", "accelerated_dragon", "kings_indian"].forEach(function (id) {
      openingBars += bar(reps[id] ? reps[id].name : id, p.byOpening[id]);
    });
    const modeBars = bar("Drills", p.byMode.drill) + bar("Tactics", p.byMode.tactics) +
      bar("Mistakes", p.byMode.mistakes) + bar("Reflex", p.byMode.reflex) +
      bar("Model games", p.byMode.games);

    const note = p.totals.attempts ? "" :
      '<div class="dash-note">Play some drills or tactics — your stats will build up here.</div>';

    el.innerHTML =
      '<div class="dash-title">Your progress</div>' +
      '<div class="dash-cards">' + cards + "</div>" +
      note +
      '<div class="dash-section">Weak spots — what you miss most (click one to train it)</div>' + weakSpotsHtml() +
      '<div class="dash-section">Accuracy by opening</div>' + openingBars +
      '<div class="dash-section">Accuracy by mode</div>' + modeBars;
  }

  function statCard(label, val, hot) {
    return '<div class="dash-card"><div class="dc-val' + (hot ? " hot" : "") + '">' + val +
      '</div><div class="dc-label">' + label + "</div></div>";
  }

  function bar(label, b) {
    const att = b ? b.attempts : 0, cor = b ? b.correct : 0;
    const pct = att ? Math.round(100 * cor / att) : 0;
    return '<div class="bar-row">' +
      '<div class="bar-head"><span>' + label + '</span><span class="bar-num">' +
      (att ? cor + "/" + att + " · " + pct + "%" : "—") + "</span></div>" +
      '<div class="bar-track"><div class="bar-fill" style="width:' + pct + '%"></div></div>' +
      "</div>";
  }

  // ---------- weak spots (#5) ----------
  // A weak spot = an SRS item missed at least once and not yet re-learned (current
  // streak < 3). Records from before the `fails` counter existed still qualify:
  // had every attempt been correct, streak would equal seen, so seen > streak
  // proves at least one miss (shown as "missed before" rather than a count).
  function weakSpots(limit) {
    if (!window.Progress) return [];
    const srs = Progress.get().srs || {};
    const out = [];
    Object.keys(srs).forEach(function (key) {
      const r = srs[key];
      if (!r || !r.seen || r.streak >= 3) return;
      const fails = r.fails || (r.seen > r.streak ? 1 : 0);
      if (!fails) return;
      const info = describeSrsKey(key);
      if (!info) return;   // item no longer in its data file — stale key
      out.push({
        key: key, fails: fails, failsExact: r.fails != null, seen: r.seen, streak: r.streak,
        info: info,
        score: fails * 3 + (r.streak === 0 ? 8 : 0) + (r.seen - r.streak)
      });
    });
    out.sort(function (a, b) { return b.score - a.score; });
    return out.slice(0, limit);
  }

  window.__weakSpots = weakSpots;   // console/debug hook (cf. window.DrillGuardLog)

  // Resolve an SRS key ("d:<op>:<sans>", "t:<id>", "m:<id>", "b:<id>") to a
  // human-readable {kind, title, sub}, or null if the item's data is gone.
  function describeSrsKey(key) {
    const kind = key[0];
    if (kind === "d") {
      const parts = key.split(":");
      const op = window.REPERTOIRE && window.REPERTOIRE[parts[1]];
      if (!op) return null;
      const sans = parts.slice(2).join(":").split(" ");
      return { kind: kind, title: op.name + " — " + drillLineName(op, sans), sub: numberedTail(sans, 8) };
    }
    if (kind === "p") {
      const parts = key.split(":");
      const op = window.REPERTOIRE && window.REPERTOIRE[parts[1]];
      if (!op) return null;
      const sans = parts.slice(2).join(":").split(" ");
      return { kind: kind, title: op.name + " — the plan after " + drillLineName(op, sans), sub: "plan quiz — replay the line and answer again" };
    }
    if (kind === "t") {
      const pz = findById(window.PUZZLES, key.slice(2));
      if (!pz) return null;
      const themes = prettyThemes(pz.themes);
      return {
        kind: kind, title: opName(pz.opening) + " tactic" + (themes ? " — " + themes : ""),
        sub: "puzzle " + pz.id + (pz.rating ? " · rated " + pz.rating : "")
      };
    }
    if (kind === "m") {
      const mz = findById(window.MY_MISTAKES, key.slice(2));
      if (!mz) return null;
      return {
        kind: kind, title: opName(mz.opening) + ", move " + mz.moveNo + " — " + (mz.idea || "find the better move"),
        sub: "you played " + mz.playedSan + "; better was " + mz.bestSan
      };
    }
    if (kind === "b") {
      const bz = findById(window.BLUNDER_DRILLS, key.slice(2));
      if (!bz) return null;
      return {
        kind: kind, title: opName(bz.opening) + ", move " + bz.moveNo + " — " + (bz.theme || "spot the shot"),
        sub: "the shot: " + bz.bestSan + (bz.found === false ? " (you missed it in the game)" : "")
      };
    }
    return null;
  }

  function findById(list, id) {
    return (list || []).find(function (x) { return x.id === id; }) || null;
  }

  function opName(id) {
    const op = window.REPERTOIRE && window.REPERTOIRE[id];
    return op ? op.name : id;
  }

  // Deepest `name` on the line's path (e.g. "Suboptimal: f6"), else "main line".
  function drillLineName(op, sans) {
    let nodes = op.tree, name = null;
    for (let i = 0; i < sans.length; i++) {
      const node = (nodes || []).find(function (n) { return n.san === sans[i]; });
      if (!node) break;
      if (node.name) name = node.name;
      nodes = node.children;
    }
    return name || "main line";
  }

  // Last `maxPlies` moves of a from-the-start SAN list, with move numbers
  // ("… 5.O-O Be7 6.Re1"). Lines always start at move 1 (no custom startFen).
  function numberedTail(sans, maxPlies) {
    const s = Math.max(0, sans.length - maxPlies);
    const bits = [];
    for (let i = s; i < sans.length; i++) {
      const n = Math.floor(i / 2) + 1;
      if (i % 2 === 0) bits.push(n + "." + sans[i]);
      else if (i === s) bits.push(n + "…" + sans[i]);
      else bits.push(sans[i]);
    }
    return (s > 0 ? "… " : "") + bits.join(" ");
  }

  const WEAK_KIND_LABEL = { d: "Drill", t: "Tactic", m: "Mistake", b: "Reflex", p: "Plan" };

  function weakSpotsHtml(limit) {
    const weak = weakSpots(limit || 8);
    if (!weak.length) {
      return '<div class="dash-note">Nothing here yet — items you miss in Drills, Tactics, ' +
        "Mistakes or Reflex collect here until you re-learn them (3 correct in a row).</div>";
    }
    return weak.map(function (w) {
      const missTxt = w.failsExact
        ? "missed " + w.fails + "× · seen " + w.seen
        : "missed before · seen " + w.seen;
      const stateTxt = w.streak === 0 ? "missed last try" : "streak " + w.streak + " of 3";
      return '<div class="weak-row" data-key="' + escHtml(w.key) + '" title="Click to train this now">' +
        '<span class="weak-kind">' + WEAK_KIND_LABEL[w.info.kind] + "</span>" +
        '<div class="weak-main"><div class="weak-title">' + escHtml(w.info.title) + "</div>" +
        '<div class="weak-sub">' + escHtml(w.info.sub) + "</div></div>" +
        '<div class="weak-stats">' + missTxt + "<br>" + stateTxt + "</div>" +
        '<span class="weak-go">›</span>' +
        "</div>";
    }).join("");
  }

  // Click a weak-spot row -> jump straight into training that exact item.
  function trainWeakSpot(key) {
    const kind = key.charAt(0);
    if (kind === "d" || kind === "p") {   // a plan quiz re-runs its drill line
      const opId = key.split(":")[1];
      if (!(window.REPERTOIRE && window.REPERTOIRE[opId])) return;
      byId("drill-opening").value = opId;
      forceKey = "d" + key.slice(1);
      setMode("drill");
    } else if (kind === "t" || kind === "m" || kind === "b") {
      const src = kind === "t" ? window.PUZZLES : kind === "m" ? window.MY_MISTAKES : window.BLUNDER_DRILLS;
      const item = findById(src, key.slice(2));
      if (!item) return;
      byId(kind === "t" ? "tactics-filter" : kind === "m" ? "mistakes-filter" : "reflex-filter").value = item.opening;
      forceKey = key;
      setMode(kind === "t" ? "tactics" : kind === "m" ? "mistakes" : "reflex");
    }
  }

  // ---------- Today's Session (guided daily workout) ----------
  // A queue of SRS keys mixed across all four modes, weighted to due/weak/unseen
  // items. Each queue entry is run via trainWeakSpot(); completion is detected in
  // recordItem() (the single funnel for SRS recording), which enables "Next".
  const session = { active: false, queue: [], idx: 0, results: [], doneCurrent: false, summary: null };
  const SESSION_QUOTAS = { d: 3, t: 4, m: 3, b: 2 };

  // Every SRS record in the app flows through here (replaces direct srsRecord calls).
  function recordItem(key, ok) {
    if (window.Progress) Progress.srsRecord(key, ok);
    if (session.active && !session.doneCurrent && key === session.queue[session.idx]) {
      session.doneCurrent = true;
      session.results.push({ key: key, ok: ok });
      updateSessionBar();
    }
  }

  function sessionPools() {
    const pools = { d: [], t: [], m: [], b: [] };
    const reps = window.REPERTOIRE || {};
    Object.keys(reps).forEach(function (id) {
      const op = reps[id];
      enumerateLines(op.tree).forEach(function (path) {
        if (linePassesEndGuard(op, path)) {
          pools.d.push("d:" + op.id + ":" + path.map(function (n) { return n.san; }).join(" "));
        }
      });
    });
    (window.PUZZLES || []).forEach(function (p) { pools.t.push("t:" + p.id); });
    (window.MY_MISTAKES || []).forEach(function (m) { pools.m.push("m:" + m.id); });
    (window.BLUNDER_DRILLS || []).forEach(function (d) { pools.b.push("b:" + d.id); });
    return pools;
  }

  // Weighted pick of n keys without replacement (SRS bias: missed/due/unseen first).
  function pickWeighted(keys, n) {
    const left = keys.slice(), out = [];
    while (out.length < n && left.length) {
      const k = window.Progress ? Progress.srsPick(left) : left[Math.floor(Math.random() * left.length)];
      out.push(k);
      left.splice(left.indexOf(k), 1);
    }
    return out;
  }

  function buildSessionQueue() {
    const pools = sessionPools();
    const picked = {};
    Object.keys(SESSION_QUOTAS).forEach(function (kind) {
      picked[kind] = pickWeighted(pools[kind], SESSION_QUOTAS[kind]);
    });
    // Round-robin across modes so the session stays varied.
    const order = ["d", "t", "m", "b"], queue = [];
    let added = true;
    while (added) {
      added = false;
      order.forEach(function (kind) {
        if (picked[kind].length) { queue.push(picked[kind].shift()); added = true; }
      });
    }
    return queue;
  }

  function startSession() {
    if (session.active) return;
    const queue = buildSessionQueue();
    if (!queue.length) {
      const el = byId("today-dash");
      if (el) el.innerHTML = '<div class="dash-note">No training data loaded — are lines.js / puzzles.js present?</div>';
      return;
    }
    session.active = true; session.queue = queue; session.idx = 0;
    session.results = []; session.summary = null;
    byId("session-bar").classList.remove("hidden");
    runSessionItem();
  }

  function runSessionItem() {
    session.doneCurrent = false;
    updateSessionBar();
    trainWeakSpot(session.queue[session.idx]);
  }

  function updateSessionBar() {
    const ok = session.results.filter(function (r) { return r.ok === true; }).length;
    const wrong = session.results.filter(function (r) { return r.ok === false; }).length;
    byId("session-progress").textContent =
      "Item " + Math.min(session.idx + 1, session.queue.length) + " of " + session.queue.length +
      (ok || wrong ? " · ✓" + ok + " ✗" + wrong : "");
    const dots = byId("session-dots");
    if (dots) {   // one dot per queue item: green = right, red = wrong, gray = skipped, ring = current
      dots.innerHTML = session.queue.map(function (_, i) {
        const r = session.results[i];
        let cls = "sdot";
        if (r) cls += r.ok === true ? " ok" : r.ok === false ? " bad" : " skip";
        if (i === session.idx) cls += " cur";
        return '<span class="' + cls + '"></span>';
      }).join("");
    }
    const next = byId("btn-session-next");
    next.disabled = !session.doneCurrent;
    next.textContent = session.idx >= session.queue.length - 1 ? "Finish ▸" : "Next ▸";
  }

  function advanceSession(skipped) {
    if (!session.active) return;
    if (!session.doneCurrent && skipped) session.results.push({ key: session.queue[session.idx], ok: null });
    session.idx++;
    if (session.idx >= session.queue.length) { finishSession(); return; }
    runSessionItem();
  }

  function finishSession() {
    const ok = session.results.filter(function (r) { return r.ok === true; }).length;
    const wrong = session.results.filter(function (r) { return r.ok === false; }).length;
    session.summary = {
      total: session.queue.length, ok: ok, wrong: wrong,
      skipped: session.queue.length - ok - wrong
    };
    session.active = false;
    byId("session-bar").classList.add("hidden");
    if (window.Progress) {
      const p = Progress.get();
      p.sessions = p.sessions || { lastDate: "", total: 0 };
      p.sessions.lastDate = localDateStr();
      p.sessions.total++;
      Progress.save();
    }
    setMode("today");
  }

  function endSessionEarly() {
    session.active = false;
    session.queue = []; session.results = [];
    byId("session-bar").classList.add("hidden");
    setMode("today");
  }

  function wireSessionControls() {
    byId("btn-session-start").addEventListener("click", startSession);
    byId("btn-session-next").addEventListener("click", function () { advanceSession(false); });
    byId("btn-session-skip").addEventListener("click", function () { advanceSession(true); });
    byId("btn-session-end").addEventListener("click", endSessionEarly);
    byId("today-dash").addEventListener("click", function (ev) {
      const row = ev.target.closest ? ev.target.closest(".weak-row") : null;
      if (row && row.getAttribute("data-key")) trainWeakSpot(row.getAttribute("data-key"));
    });
  }

  function localDateStr() {
    const d = new Date();
    return d.getFullYear() + "-" +
      String(d.getMonth() + 1).padStart(2, "0") + "-" +
      String(d.getDate()).padStart(2, "0");
  }

  function renderTodayView() {
    const el = byId("today-dash");
    if (!el) return;
    const p = window.Progress ? Progress.get() : null;
    const sess = (p && p.sessions) || { lastDate: "", total: 0 };
    const doneToday = sess.lastDate === localDateStr();

    let html = '<div class="dash-title">Today’s training</div>';
    if (session.summary) {
      const s = session.summary;
      html += '<div class="dash-cards">' +
        statCard("Items", s.total) +
        statCard("Correct", s.ok, s.total > 0 && s.ok === s.total) +
        statCard("Missed", s.wrong) +
        (s.skipped ? statCard("Skipped", s.skipped) : "") +
        "</div>" +
        '<div class="dash-note">Missed items come back sooner — the next session picks them up automatically.</div>';
    }
    if (session.active) {
      html += '<div class="dash-note">Session in progress — item ' + (session.idx + 1) +
        " of " + session.queue.length + ". Jump back via the bar above.</div>";
    } else {
      html += '<div class="dash-note">' + (doneToday
        ? "✓ Session done today — nice. Another one never hurts."
        : "One guided session a day: ~12 quick items mixing repertoire lines, tactics, your own mistakes and reflex shots — picked by what’s due and what you miss.") +
        (sess.total ? " (" + sess.total + " session" + (sess.total === 1 ? "" : "s") + " completed so far.)" : "") +
        "</div>";
    }
    const weak = weakSpots(3);
    if (weak.length && !session.active) {
      html += '<div class="dash-section">Or hit your worst spots directly</div>' + weakSpotsHtml(3);
    }
    el.innerHTML = html;
    byId("btn-session-start").disabled = session.active;
    byId("btn-session-start").textContent = doneToday ? "Start another session" : "Start today’s session";
  }

  function escHtml(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  // ---------- status / move list ----------
  function updateStatus() {
    const toMove = chess.turn() === "w" ? "White" : "Black";
    const other = chess.turn() === "w" ? "Black" : "White";
    let state = " ", cls = "state";
    if (chess.isCheckmate()) { state = "Checkmate — " + other + " wins"; cls = "state over"; }
    else if (chess.isStalemate()) { state = "Stalemate — draw"; cls = "state over"; }
    else if (chess.isInsufficientMaterial()) { state = "Draw — insufficient material"; cls = "state over"; }
    else if (chess.isThreefoldRepetition()) { state = "Draw — threefold repetition"; cls = "state over"; }
    else if (chess.isDraw()) { state = "Draw — 50-move rule"; cls = "state over"; }
    else if (chess.isCheck()) { state = toMove + " is in check"; cls = "state check"; }

    byId("turn").textContent = chess.isGameOver() ? "Game over" : (toMove + " to move");
    const stateEl = byId("state");
    stateEl.textContent = state;
    stateEl.className = cls;
    renderMoves();
  }

  function renderMoves() {
    const verbose = chess.history({ verbose: true });
    const el = byId("moves");
    if (!verbose.length) { el.textContent = "No moves yet."; return; }
    // Build move-number rows using each move's real fullmove number + color, so
    // positions that start mid-game (tactics) are numbered correctly.
    const rows = [];
    let cur = null;
    for (const mv of verbose) {
      const num = mv.before.split(" ")[5];
      if (mv.color === "w") {
        if (cur) rows.push(cur);
        cur = { num: num, w: mv.san, b: "" };
      } else if (cur && cur.num === num && cur.w && !cur.b) {
        cur.b = mv.san;
      } else {
        if (cur) rows.push(cur);
        cur = { num: num, w: "", b: mv.san };
      }
    }
    if (cur) rows.push(cur);
    el.innerHTML = rows.map(function (r) {
      return '<div class="mv-row"><span class="mvn">' + r.num + (r.w ? "." : "…") + "</span>" +
        '<span class="mv">' + (r.w || "") + '</span><span class="mv">' + (r.b || "") + "</span></div>";
    }).join("");
    el.scrollTop = el.scrollHeight;
  }

  // ---------- progress recording + live readout ----------
  function noteMove(correct) {
    if (!window.Progress) return;
    const opening = mode === "drill" ? (drill.opening && drill.opening.id)
      : mode === "tactics" ? (puzzle.current && puzzle.current.opening)
      : mode === "mistakes" ? (mist.current && mist.current.opening)
      : mode === "reflex" ? (reflex.current && reflex.current.opening)
      : mode === "games" ? (game.current && game.current.opening)
      : null;
    Progress.recordMove(correct, opening, mode);
    renderStats();
  }
  function noteSolved() { if (window.Progress) { Progress.recordSolved(); renderStats(); } }

  function renderStats() {
    const el = byId("stats-strip");
    if (!el || !window.Progress) return;
    const p = Progress.get();
    const acc = p.totals.attempts ? Math.round(100 * p.totals.correct / p.totals.attempts) : 0;
    const streakVal = '<span' + (p.streak.current > 0 ? ' class="hot"' : "") + ">" + p.streak.current + "</span>";
    el.innerHTML =
      chip("Streak", streakVal) +
      chip("Best", p.streak.best) +
      chip("Today", Progress.todayCount()) +
      chip("Total", p.totals.solved) +
      chip("Accuracy", acc + "%");
  }

  function chip(label, val) {
    return '<span class="stat-chip"><span class="sc-label">' + label + '</span><span class="sc-val">' + val + "</span></span>";
  }

  // ---------- small UI helpers ----------
  function setFeedback(kind, text) {
    const pre = (mode === "tactics" || mode === "mistakes" || mode === "reflex" || mode === "games") ? mode : "drill";
    const el = byId(pre + "-feedback");
    el.textContent = text || "";
    el.className = "feedback" + (kind ? " " + kind : "") + (text ? "" : " empty");
  }

  function setPrompt(kind, text) {
    const pre = (mode === "tactics" || mode === "mistakes" || mode === "reflex" || mode === "games") ? mode : "drill";
    const el = byId(pre + "-prompt");
    el.textContent = text || "";
    el.className = "drill-prompt" + (kind ? " " + kind : "");
  }

  function pieceName(pc) {
    if (!pc) return "piece";
    return { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" }[pc.type] || "piece";
  }

  function byId(id) { return document.getElementById(id); }

  // Build (or rebuild) the board. Recreating it for orientation changes avoids
  // cm-chessboard's async setOrientation "turn", whose nested animation can race a
  // following setPosition and blank the board. The constructor renders synchronously.
  function buildBoard(fen, color) {
    if (board) { try { board.destroy(); } catch (e) { /* ignore */ } }
    orientation = color;
    board = new LIB.Chessboard(byId("board"), {
      position: fen,
      assetsUrl: LIB.assetsUrl,
      orientation: color,
      style: {
        cssClass: "default",
        borderType: LIB.BORDER_TYPE.frame,
        showCoordinates: true,
        pieces: { file: "pieces/staunty.svg" },
        animationDuration: 250,
      },
      extensions: [
        { class: LIB.Markers, props: { autoMarkers: LIB.MARKER_TYPE.frame } },
        { class: LIB.PromotionDialog },
      ],
    });
    board.enableMoveInput(inputHandler);
  }

  // Same orientation -> just move the pieces; different orientation -> rebuild.
  function setBoardState(fen, color) {
    if (!board || board.getOrientation() !== color) buildBoard(fen, color);
    else board.setPosition(fen, false);
  }

  function hideLoading() { const el = byId("loading"); if (el) el.classList.add("hidden"); }

  function showLibError(err) {
    const el = byId("loading");
    if (!el) return;
    el.classList.remove("hidden");
    el.innerHTML =
      '<div class="load-error">' +
      "<strong>Couldn't load the chess libraries</strong>" +
      "<p>This app pulls the board library from a CDN (jsDelivr) the first time it " +
      "runs, so it needs an internet connection. Check your connection and refresh.</p>" +
      (err && err.message ? '<p class="err-detail">' + String(err.message) + "</p>" : "") +
      "</div>";
  }
})();
