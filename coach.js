"use strict";

/*
 * coach.js — what the engine's numbers mean to a person.
 *
 *   Coach.LEVELS, Coach.reply(look, game, level)    an opponent that errs the way people do
 *   Coach.why({ fen, move, reply, cp, mate })       what a move costs, in one or two sentences
 *   Coach.point({ fen, pv, cp, mate })              what a good move does: "vinner en springer"
 *   Coach.compare(look, fen, move)                  is this move as good as the best one?
 *   Coach.review(look, game, options)               a whole game: the curve, the turning points
 *   Coach.opening(sans)                             "Italiensk", from the first moves
 *
 * look(fen, options) is Engine.look, or anything that answers the same way. Nothing here touches
 * the page, and every text is plain Norwegian with moves in SAN, for Norsk.text() to dress up.
 */
(function () {
  const Chess = window.Chess;
  const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  const DEF = { p: "bonden", n: "springeren", b: "løperen", r: "tårnet", q: "dronningen", k: "kongen" };
  const ONE = { p: "en bonde", n: "en springer", b: "en løper", r: "et tårn", q: "dronningen" };
  const MANY = { p: "bønder", n: "springere", b: "løpere", r: "tårn", q: "dronninger" };
  const COUNT = ["", "", "to", "tre", "fire", "fem"];

  const other = function (c) { return c === "w" ? "b" : "w"; };
  const side = function (c) { return c === "w" ? "hvit" : "svart"; };
  const cap = function (s) { return s.charAt(0).toUpperCase() + s.slice(1); };

  // Winning chance in percent for an evaluation in centipawns (the curve Lichess uses).
  function chance(cp) { return 100 / (1 + Math.exp(-0.00368208 * cp)); }

  function play(g, uci) {               // null when the move does not fit the position
    try { return g.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch (e) { return null; }
  }
  function follow(fen, ucis, max) {     // a line of moves, as far as it is legal
    const g = new Chess(fen), out = [];
    ucis.slice(0, max || 10).every(function (u) { const m = play(g, u); if (m) out.push(m); return !!m; });
    return out;
  }

  // ==================== an opponent of your own strength ====================
  //
  // Some moves are played with care (looking `depth` moves ahead), the others at a glance (only what
  // can be taken right now). `noise` is how much worse a move it settles for, in points of winning
  // chance, and `slip` how often it plays a natural-looking move without seeing what it costs.
  // The steps were tuned by letting the levels play each other: each one beats the one below in
  // about two games of three. The number of big mistakes is measured the same way.

  const LEVELS = [
    { care: 0, depth: 4, noise: 14, slip: .45, text: "Har nettopp lært reglene. Lar ofte brikker stå i slag." },
    { care: 0, depth: 4, noise: 11, slip: .34, text: "Tar det den ser, men glemmer å passe på sine egne." },
    { care: 0, depth: 4, noise: 9, slip: .26, text: "Spiller fornuftig, men gjør rundt fire store feil i et parti." },
    { care: .05, depth: 4, noise: 8, slip: .19, text: "Tar det du setter bort, men ser sjelden mer enn ett trekk fram." },
    { care: .15, depth: 5, noise: 6.5, slip: .13, text: "Straffer enkle feil. Kan lures med gafler og bindinger." },
    { care: .3, depth: 5, noise: 5.5, slip: .085, text: "Ser de fleste truslene dine. Gjør et par store feil." },
    { care: .5, depth: 6, noise: 4.2, slip: .05, text: "En god klubbspiller. Gjør én stor feil, sjelden flere." },
    { care: .68, depth: 7, noise: 3.3, slip: .025, text: "Regner flere trekk fram og utnytter små feil." },
    { care: .95, depth: 9, noise: 1.7, slip: .005, text: "Nesten feilfri. Her må du spille ditt aller beste." },
    { care: 1, depth: 18, noise: 0, slip: 0, ms: 900, text: "Stockfish uten bremser. Ingen mennesker slår den." },
  ];

  function worth(l) {                   // never quite flat, so that a won game is still played forward
    if (l.mate !== null) return l.mate > 0 ? 160 - l.mate : -160 - l.mate;
    return chance(l.cp) + Math.max(-1500, Math.min(1500, l.cp)) / 40;
  }
  function gauss(rnd) { return Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd()); }
  function natural(m, late) {           // how much a move catches the eye
    let v = 1;
    if (m.captured) v += 3;
    if (/\+/.test(m.san)) v += 2;
    if (/^O/.test(m.san)) v += 3;
    if (!late && (m.piece === "n" || m.piece === "b") && m.from[1] === (m.color === "w" ? "1" : "8")) v += 2;
    if (/[de][45]/.test(m.to)) v += 1;
    if (!late && m.piece === "k" && !/^O/.test(m.san)) v = .25;
    if (m.piece === "q" && !m.captured) v *= .7;
    return v;
  }

  // -> the move as "e2e4", or null if the engine cannot answer
  async function reply(look, game, level, o) {
    const L = LEVELS[level - 1], fen = game.fen(), late = fen.split(" ")[0].replace(/[^a-z]/gi, "").length <= 12;
    const rnd = (o && o.rnd) || Math.random, opts = Object.assign({ rank: 2 }, o && o.look);
    if (L.slip && rnd() < L.slip) {
      const moves = game.moves({ verbose: true }), w = moves.map(function (m) { return natural(m, late); });
      let x = rnd() * w.reduce(function (a, b) { return a + b; }, 0);
      const i = Math.max(0, w.findIndex(function (v) { x -= v; return x < 0; }));
      return moves[i].from + moves[i].to + (moves[i].promotion || "");
    }
    const careful = rnd() < L.care;
    let r = await look(fen, Object.assign({ depth: careful ? L.depth : 1, lines: L.noise ? 60 : 1, ms: L.ms }, opts));
    if (r && !careful && late && r.lines[0].cp > 600) {                   // it does know how to finish
      r = await look(fen, Object.assign({ depth: Math.max(5, L.depth) }, opts));
      return r && (r.lines[0].pv[0] || null);
    }
    if (!r) return null;
    let best = null, top = -Infinity;
    r.lines.forEach(function (l) {
      const v = worth(l) + (L.noise ? gauss(rnd) * L.noise : 0);
      if (l.pv.length && v > top) { top = v; best = l; }
    });
    return best && best.pv[0];
  }

  // ==================== why ====================

  function named(list) {                // ["n", "p", "p"] -> "en springer og to bønder"
    const parts = ["q", "r", "b", "n", "p"].map(function (t) {
      const n = list.filter(function (x) { return x === t; }).length;
      return !n ? "" : n === 1 ? ONE[t] : (COUNT[n] || n) + " " + MANY[t];
    }).filter(Boolean);
    return parts.length > 1 ? parts.slice(0, -1).join(", ") + " og " + parts[parts.length - 1] : parts[0] || "";
  }

  // What one side has given away along a line once the exchanges are over and equal trades have
  // been struck out. null when it has given away nothing.
  function ledger(line, who, from) {
    const net = [], LIMIT = 9;
    let sum = 0;
    line = line.slice(0, LIMIT);
    line.forEach(function (m) {
      const v = (m.captured ? VALUE[m.captured] : 0) + (m.promotion ? VALUE[m.promotion] - 1 : 0);
      sum += m.color === who ? -v : v;
      net.push(sum);
    });
    const loud = function (m) { return !!m && !!(m.captured || m.promotion); };
    const settled = function (i) {      // nobody is about to take back
      if (line[i + 1]) return !loud(line[i + 1]);
      return !line[i].captured || !new Chess(line[i].after).moves({ verbose: true }).some(function (m) { return m.to === line[i].to; });
    };
    let end = line.length - 1;
    while (end >= from && !settled(end)) end--;
    if (end < from || net[end] < 1) return null;
    let at = from;                      // the point where the main part of it is gone
    while (at < end && !(settled(at) && net[at] >= Math.max(1, net[end] - 1))) at++;

    const lost = [], won = [];
    line.slice(0, at + 1).forEach(function (m, i) {
      if (m.captured) (m.color === who ? won : lost).push({ type: m.captured, i: i, sq: m.flags.indexOf("e") >= 0 ? m.to[0] + m.from[1] : m.to });
      if (m.promotion) (m.color === who ? won : lost).push({ type: m.promotion, i: i, sq: m.to, made: true });
    });
    const strike = function (same) {
      won.slice().forEach(function (w) {
        const l = lost.findIndex(function (x) { return !x.made && !w.made && same(x.type, w.type); });
        if (l >= 0) { lost.splice(l, 1); won.splice(won.indexOf(w), 1); }
      });
    };
    strike(function (a, b) { return a === b; });
    strike(function (a, b) { return VALUE[a] === VALUE[b]; });
    if (!lost.length) return null;
    const types = function (l) { return l.map(function (x) { return x.type; }); };
    const main = lost.slice().sort(function (a, b) { return VALUE[b.type] - VALUE[a.type] || a.i - b.i; })[0];
    const text = lost.length + won.length > 4 ? "mye materiale" : named(types(lost)) + (won.length ? " for " + named(types(won)) : "");
    return { net: net[end], at: at, main: main, lost: types(lost), won: types(won), text: text };
  }

  function enPrise(g, sq, owner) {      // can it be taken for less than it is worth?
    const p = g.get(sq), by = g.attackers(sq, other(owner));
    if (!p || !by.length) return false;
    const cheapest = Math.min.apply(null, by.map(function (s) { return VALUE[g.get(s).type] || 99; }));
    return !g.attackers(sq, owner).length || cheapest < VALUE[p.type];
  }

  function forked(g, sq, victim) {      // what a piece on sq hits at once, if it hits two things worth having
    const hunter = VALUE[g.get(sq).type] || 99, hit = [];
    g.board().forEach(function (row) {
      row.forEach(function (p) {
        if (!p || p.color !== victim || g.attackers(p.square, other(victim)).indexOf(sq) < 0) return;
        if (p.type === "k" || VALUE[p.type] > hunter || (p.type !== "p" && !g.attackers(p.square, victim).length)) hit.push(p);
      });
    });
    return hit.length > 1 ? hit.sort(function (a, b) { return (VALUE[b.type] || 99) - (VALUE[a.type] || 99); }) : null;
  }

  // Nothing is lost at once, but the position is: how it stands after the best answer.
  function drift(cp, was, they, back) {
    if (cp >= 150) return "Du står fortsatt godt, men her fantes det noe mye bedre.";
    if (!back) return "Da er det remis.";
    const lead = was >= 150 ? "Fordelen din er borte. " + cap(they) : back.captured || cp > -60 ? cap(they) : "Du mister ingenting med en gang, men " + they;
    return lead + " svarer " + back.san + (cp > 60 ? ", og du står bare litt bedre." : cp > -60 ? ", og det står omtrent likt."
      : cp > -150 ? " og står litt bedre." : cp > -600 ? " og står klart best." : " og har så godt som vunnet.");
  }

  // o: fen and move, the opponent's best line after it, and the verdict seen from you (cp, mate).
  //    was: the same verdict before the move, if known.
  // -> { kind, text, line, cost } with kind: mate | hang | threat | trick | drift
  //    line: the moves that show it on a board, beginning with yours
  function why(o) {
    const g = new Chess(o.fen), me = g.turn(), they = side(other(me));
    const line = follow(o.fen, [o.move].concat(o.reply || []), 12), mine = line[0], back = line[1];
    if (!mine) return null;
    let cost = 0, upTo = 4;             // what goes in material, in pawns; how much of the line it takes to see it
    const out = function (kind, text) { return { kind: kind, text: text, line: line.slice(0, upTo), cost: cost }; };
    if (o.mate !== null && o.mate !== undefined && o.mate < 0) {
      const n = -o.mate;
      upTo = 12;
      if (!back) return out("mate", "Da er det matt.");
      return out("mate", n <= 1 ? cap(they) + " setter matt med " + back.san + "."
        : cap(they) + " setter matt i " + n + " trekk, og begynner med " + back.san + ".");
    }
    const loss = back && ledger(line, me, 1);
    if (!loss || (o.was !== undefined && chance(o.was) - chance(o.cp) < 4)) {
      return out("drift", drift(o.cp, o.was, they, back));
    }

    cost = loss.net;
    upTo = loss.at + 1;
    const prey = loss.main, rest = loss.won.length ? " Du får bare " + named(loss.won) + " igjen." : "";
    const it = prey.type === "r" ? "det" : "den";
    // More is wrong than the pawn that goes first.
    const worse = loss.net > 2 || o.cp > -250 ? "" : " " + cap(they) + (o.cp > -600 ? " står klart best." : " har så godt som vunnet.");
    if (prey.made) {
      return out("trick", cap(they) + (prey.i === 1 ? " svarer " + back.san + " og" : " får en bonde helt fram og") + " får ny " + (prey.type === "q" ? "dronning" : "brikke") + ".");
    }
    if (prey.i === 1) {                 // taken at once
      const small = prey.type === "p", what = DEF[prey.type];
      const end = rest || (small || loss.lost.length > 1 ? "" : " Du får ingenting igjen.");
      const more = (loss.lost.length > 1 ? " Til sammen taper du " + loss.text + "." : end) + worse;
      if (prey.sq === mine.to) {
        return out("hang", (small ? "Bonden kan slås på " + prey.sq + ": " + back.san + "." : cap(what) + " kan slås på " + prey.sq + ". " + cap(they) + " tar " + it + " med " + back.san + ".") + more);
      }
      const seat = what + " på " + prey.sq;
      if (enPrise(g, prey.sq, me)) return out("threat", cap(seat) + " sto i slag. " + cap(they) + " tar " + it + " med " + back.san + "." + more);
      if (g.attackers(prey.sq, me).indexOf(mine.from) >= 0) {
        return out("hang", cap(DEF[mine.piece]) + " passet på " + seat + ". Nå tar " + they + " " + it + " med " + back.san + "." + more);
      }
      return out("hang", cap(they) + " tar " + seat + " med " + back.san + "." + more);
    }
    const after = new Chess(back.after), hits = back.captured && back.to === mine.to ? null : forked(after, back.to, me);
    if (hits && loss.at <= 5 && hits.some(function (p) { return p.type === prey.type; })) {
      return out("trick", cap(they) + " svarer " + back.san + " og angriper " + DEF[hits[0].type] + " og " + DEF[hits[1].type] + " samtidig. Du taper " + loss.text + "." + worse);
    }
    return out("trick", cap(they) + " svarer " + back.san + ", og " + (loss.at <= 4 ? "da taper du " : "noen trekk senere har du tapt ") + loss.text + "." + worse);
  }

  // What a good move does, to be read on from the move itself.
  function gain(o) {
    const line = follow(o.fen, o.pv, 10);
    return line.length ? ledger(line, other(line[0].color), 0) : null;
  }
  function point(o) {
    if (o.mate > 0) return o.mate === 1 ? "setter matt" : "setter matt i " + o.mate;
    const g = gain(o);
    if (g) return g.main.made ? "får bonden helt fram" : "vinner " + g.text.replace("mye ", "");
    return o.cp >= 150 ? "holder på fordelen din" : "";
  }

  // The moves of a line in SAN, for showing.
  function sans(fen, ucis, max) { return follow(fen, ucis, max).map(function (m) { return m.san; }).join(" "); }

  // Is this move as good as the best one? -> { ok, best, tried, drop, reply } or null without an engine.
  async function compare(look, fen, move, o) {
    const opts = Object.assign({ depth: 14, ms: 900 }, o), g = new Chess(fen), m = play(g, move);
    if (!m) return null;
    if (g.isCheckmate()) return { ok: true, drop: 0 };
    const top = await look(fen, opts);
    const next = g.isGameOver() ? { lines: [{ cp: 0, mate: null, pv: [] }] } : top && await look(m.after, opts);
    if (!top || !next) return null;
    const b = top.lines[0], a = next.lines[0], cp = -a.cp;
    const drop = b.pv[0] === move ? 0 : chance(b.cp) - chance(cp);
    return { ok: drop < 4 && !(b.mate > 0 && !(a.mate < 0)), drop: drop, best: b, cp: cp, mate: a.mate === null ? null : -a.mate, reply: a.pv };
  }

  // ==================== a whole game ====================

  function mean(a) { return a.reduce(function (x, y) { return x + y; }, 0) / a.length; }

  // Accuracy on chess.com's scale. Their formula is not public, so this one was fitted to the numbers they gave
  // both players in 229 public games. On 105 other games it came within 5 points of theirs eight times out of
  // ten, and was 2.8 points away on average. Each move counts by how much it gave away; when there was only one
  // legal move, it does not count.
  function accuracy(ev, first, forced) {        // ev: centipawns for white after 0, 1, 2 ... moves
    const hold = function (cp) { return 100 / (1 + Math.exp(-0.0025 * Math.max(-1500, Math.min(1500, cp)))); };
    const acc = { w: [], b: [] }, had = { w: 0, b: 0 };
    for (let i = 0; i < ev.length - 1; i++) {
      const c = (i % 2 === 0) === (first === "w") ? "w" : "b", gave = (hold(ev[i]) - hold(ev[i + 1])) * (c === "w" ? 1 : -1);
      had[c]++;
      if (!forced[i]) acc[c].push(Math.exp(-0.05 * Math.max(0, gave)));
    }
    const total = function (c) { return !had[c] ? null : !acc[c].length ? 100 : Math.round(Math.max(0, Math.min(100, 229 * mean(acc[c]) - 127))); };
    return { w: total("w"), b: total("b") };
  }
  function only(fen) { return new Chess(fen).moves().length === 1; }

  // The same for a game that has been reviewed before: g as in games.js, with g.rev -> [you, them]
  function rate(g) {
    const c = new Chess(g.fen || START), first = c.turn(), sign = g.color === "w" ? 1 : -1;
    const forced = g.sans.split(" ").map(function (s) { const one = c.moves().length === 1; c.move(s); return one; });
    const acc = accuracy(g.rev.ev.map(function (cp) { return cp * sign; }), first, forced);
    return [acc[g.color], acc[other(g.color)]];
  }

  // g: { sans: [...], color, fen (if it did not start from the beginning) }
  // o: { rank, tag, progress(0..1) }
  // -> { ev, acc, sum, bad } or null if it was called off.
  //    ev    the evaluation after 0, 1, 2 ... moves, for you, in centipawns; a mate counts as 10000 minus the moves to it
  //    acc   [you, them]; sum: { b, m, i } big mistakes, mistakes, inaccuracies as [you, them], after the quick look only
  //    bad   your turning points: { i, fen, uci, san, best, bestSan, also, pv, re, cp0, cp1, mate0, mate1, kind, idea }
  //          kind as in why(), or "miss" when the point is what you did not take
  const BIG = 15, PLAIN = 10, SMALL = 5, LOOKS = 7, KEEP = 5;

  // Your moves that seem to have given something away, worst first
  function suspects(ev, first, me) {
    const out = [];
    for (let i = first === me ? 0 : 1; i < ev.length - 1; i += 2) {
      const drop = chance(ev[i]) - chance(ev[i + 1]);
      if (drop >= PLAIN - 2) out.push({ i: i, drop: drop });
    }
    return out.sort(function (a, b) { return b.drop - a.drop; });
  }

  // Your mistakes in a reviewed game -> { big, small }. Where a move got the longer look, that is the one that counts.
  function count(g) {
    const n = { big: 0, small: 0 }, bad = g.rev.bad, all = suspects(g.rev.ev, (g.fen || START).split(" ")[1], g.color);
    const add = function (drop) { if (drop >= BIG) n.big++; else if (drop >= PLAIN) n.small++; };
    bad.forEach(function (b) { add(chance(b.cp0) - chance(b.cp1)); });
    let looks = LOOKS;                          // it ends sooner when enough of them are found
    if (bad.length === KEEP) for (looks = all.length; looks && !bad.some(function (b) { return b.i === all[looks - 1].i; });) looks--;
    all.slice(looks).forEach(function (s) { add(s.drop); });
    return n;
  }

  async function review(look, g, o) {
    o = o || {};
    const c = new Chess(g.fen || START), line = [], first = c.turn(), base = { rank: o.rank || 0, tag: o.tag };
    try { g.sans.forEach(function (s) { line.push(c.move(s)); }); } catch (e) { return null; }
    const n = line.length, at = [];
    if (!n) return null;
    const view = async function (fen, opts) {     // seen from the side to move
      const p = new Chess(fen);
      if (p.isCheckmate()) return { lines: [{ cp: -10000, mate: 0, pv: [] }] };
      if (p.isStalemate() || p.isInsufficientMaterial()) return { lines: [{ cp: 0, mate: null, pv: [] }] };
      return look(fen, Object.assign({}, base, opts));
    };
    for (let i = 0; i <= n; i++) {
      const r = await view(i < n ? line[i].before : line[n - 1].after, { depth: 12, ms: 600 });
      if (!r) return null;
      at.push(r.lines[0].cp * ((i % 2 === 0) === (first === "w") ? 1 : -1));       // for white
      if (o.progress) o.progress(.8 * (i + 1) / (n + 1));
    }
    const me = g.color, sign = me === "w" ? 1 : -1, curve = at.map(chance), sum = { b: [0, 0], m: [0, 0], i: [0, 0] };
    const ev = at.map(function (cp) { return sign * (Math.abs(cp) >= 9000 ? cp : Math.max(-1500, Math.min(1500, cp))); });
    line.forEach(function (m, i) {
      const drop = m.color === "w" ? curve[i] - curve[i + 1] : curve[i + 1] - curve[i], who = m.color === g.color ? 0 : 1;
      if (drop >= BIG) sum.b[who]++; else if (drop >= PLAIN) sum.m[who]++; else if (drop >= SMALL) sum.i[who]++;
    });
    // A second, longer look at the moments that seem to matter, worst first.
    const bad = [], worst = suspects(ev, first, me).slice(0, LOOKS);
    for (let k = 0; k < worst.length && bad.length < KEEP; k++) {
      const m = line[worst[k].i], uci = m.from + m.to + (m.promotion || "");
      const b = await view(m.before, { depth: 16, lines: 4, ms: 1500 }), a = b && await view(m.after, { depth: 15, ms: 1200 });
      if (!b || !a) return null;
      if (o.progress) o.progress(.8 + .2 * (k + 1) / worst.length);
      const top = b.lines[0], ans = a.lines[0], cp1 = -ans.cp, drop = chance(top.cp) - chance(cp1);
      if (drop < PLAIN || top.pv[0] === uci) continue;
      const mate1 = ans.mate === null ? null : -ans.mate;
      const w = why({ fen: m.before, move: uci, reply: ans.pv, cp: cp1, mate: mate1, was: top.cp });
      const good = { fen: m.before, pv: top.pv, cp: top.cp, mate: top.mate }, won = gain(good);
      const missed = w.kind !== "mate" && (top.mate > 0 || (won ? won.net : 0) >= Math.max(3, w.cost + 1));
      bad.push({
        i: worst[k].i, fen: m.before, uci: uci, san: m.san, best: top.pv[0], bestSan: sans(m.before, top.pv, 1),
        also: b.lines.slice(1).filter(function (l) { return chance(top.cp) - chance(l.cp) < 3 && !(top.mate > 0 && !(l.mate > 0)); }).map(function (l) { return l.pv[0]; }),
        pv: sans(m.before, top.pv, 6), re: ans.pv.slice(0, 9).join(" "), cp0: top.cp, cp1: cp1, mate0: top.mate, mate1: mate1,
        kind: missed ? "miss" : w.kind, idea: point(good),
      });
    }
    bad.sort(function (a, b) { return a.i - b.i; });
    const acc = accuracy(at, first, line.map(function (m) { return only(m.before); }));
    return { ev: ev, acc: [acc[me], acc[other(me)]], sum: sum, bad: bad, v: 2 };
  }

  // ==================== openings by name ====================
  // Longest match wins. id: the same opening in lines.js, when you have that side of it.

  const BOOK = [
    ["e4 e5 Nf3 Nc6 Bb5", "Spansk", "ruy_lopez", "w"], ["e4 e5 Nf3 Nc6 Bc4", "Italiensk"], ["e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5", "Tospringerspill"],
    ["e4 e5 Nf3 Nc6 d4", "Skotsk"], ["e4 e5 Nf3 Nc6 Nc3", "Firspringerspill"], ["e4 e5 Nf3 Nf6", "Russisk"], ["e4 e5 Nf3 d6", "Philidor"],
    ["e4 e5 f4", "Kongegambit"], ["e4 e5 Nc3", "Wienerparti"], ["e4 e5 Bc4", "Løperspill"], ["e4 e5 d4", "Midtgambit"], ["e4 e5 Qh5", "Tidlig dronning"],
    ["e4 e5", "Åpent spill"], ["e4 c5", "Siciliansk"], ["e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6", "Akselerert drage", "accelerated_dragon", "b"],
    ["e4 c5 c3", "Siciliansk, Alapin"], ["e4 c5 d4", "Siciliansk, Morra"], ["e4 c5 Nc3", "Lukket siciliansk"],
    ["e4 e6", "Fransk"], ["e4 c6", "Caro-Kann"], ["e4 d5", "Skandinavisk"], ["e4 d6", "Pirc"], ["e4 g6", "Moderne forsvar"], ["e4 Nf6", "Aljechin"],
    ["e4 Nc6", "Nimzowitsch-forsvaret"], ["e4 b6", "Owens forsvar"], ["e4", "Kongebonde"],
    ["d4 d5 c4", "Dronninggambit"], ["d4 d5 c4 dxc4", "Mottatt dronninggambit"], ["d4 d5 c4 c6", "Slavisk"], ["d4 d5 Bf4", "London"], ["d4 Nf6 Bf4", "London"],
    ["d4 d5 Nf3 Nf6 Bf4", "London"], ["d4 Nf6 Nf3 g6 Bf4", "London"], ["d4 Nf6 Nf3 e6 Bf4", "London"], ["d4 d5", "Dronningbonde"],
    ["d4 Nf6 c4 g6", "Kongeindisk", "kings_indian", "b"], ["d4 Nf6 c4 g6 Nc3 d5", "Grünfeld"], ["d4 Nf6 c4 e6 Nc3 Bb4", "Nimzoindisk"], ["d4 Nf6 c4 e6 Nf3 b6", "Dronningindisk"],
    ["d4 Nf6 c4 e5", "Budapestgambit"], ["d4 Nf6 c4 c5", "Benoni"], ["d4 Nf6", "Indisk"], ["d4 f5", "Hollandsk"], ["d4 e5", "Englundgambit"], ["d4", "Dronningbonde"],
    ["c4", "Engelsk"], ["Nf3", "Réti"], ["f4", "Birds åpning"], ["b3", "Larsens åpning"], ["g3", "Benkös åpning"],
  ];
  function opening(moves, color) {      // -> { name, id }
    const all = moves.slice(0, 12).join(" ") + " ";
    let hit = null;
    BOOK.forEach(function (b) { if (all.indexOf(b[0] + " ") === 0 && (!hit || b[0].length > hit[0].length)) hit = b; });
    return { name: hit ? hit[1] : "Uvanlig åpning", id: hit && hit[2] && hit[3] === color ? hit[2] : null };
  }

  window.Coach = {
    LEVELS: LEVELS, reply: reply, chance: chance, why: why, point: point, compare: compare, review: review,
    count: count, accuracy: accuracy, rate: rate, opening: opening, line: follow, sans: sans, START: START,
  };
})();
