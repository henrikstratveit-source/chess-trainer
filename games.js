"use strict";

/*
 * games.js — the games you have played: here against Stockfish, and on chess.com.
 *
 *   Games.list                newest first; Games.get(id), Games.add(game), Games.remove(id), Games.save()
 *   Games.fetch(name, anew)   new games from chess.com -> { games, acc }: how many came, and how many we had that
 *                             now have chess.com's accuracy; throws an Error to be shown as it is.
 *                             anew: another player than last time, whose games go out
 *   Games.review(ids, now)    go through these with the engine, one at a time, in the background; now: before the rest
 *   Games.busy                { id, part 0..1, left } while that is going on, else null
 *   Games.mistakes()          every turning point found so far, shaped like the entries in my-mistakes.js
 *   Games.onchange            called when any of this has changed
 *
 *   game = { id, src: "c" chess.com | "s" Stockfish, at: ms, color, opp, elo: [you, them], level,
 *            res: "w" | "d" | "l", how, tc, url, sans: "e4 e5 ...", fen (if it began somewhere else),
 *            sec: [seconds you spent], name, op, end: "<final position> <last move>", rev, acc }
 *   rev  = what Coach.review() found; rev.v 2: with accuracy on chess.com's scale
 *   acc  = [you, them] as chess.com has it, once someone has had the game reviewed there; null: not when we last asked
 *
 * Everything stays on the device (localStorage "cpt_games"). chess.com is asked for nothing but the
 * public list of games of the name you typed in.
 */
(function () {
  const KEY = "cpt_games", API = "https://api.chess.com/pub/player/", KEEP = 250, FIRST = 20;
  const Games = window.Games = { list: [], busy: null, onchange: function () {} };

  function load() {
    let all = null;
    try { all = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* none, or storage off */ }
    Games.list = Array.isArray(all) ? all.filter(function (g) { return g && g.id && g.sans; }) : [];
    const old = Games.list.filter(function (g) { return g.rev && g.rev.v !== 2; });
    old.forEach(function (g) {          // reviewed when the accuracy was still worked out another way
      try { g.rev.acc = window.Coach.rate(g); g.rev.v = 2; } catch (e) { /* left as it is */ }
    });
    if (old.length) save();
  }
  function save() {
    Games.list.sort(function (a, b) { return b.at - a.at; });
    Games.list.splice(KEEP);
    try { localStorage.setItem(KEY, JSON.stringify(Games.list)); } catch (e) { /* full or off: they live until the app closes */ }
  }
  Games.load = load;
  Games.save = save;
  Games.get = function (id) { return Games.list.find(function (g) { return g.id === id; }) || null; };
  Games.add = function (g) {
    const sans = g.sans.split(" "), o = window.Coach.opening(g.fen ? [] : sans, g.color);
    const c = new window.Chess(g.fen || undefined);
    let m = null;
    sans.forEach(function (san) { m = c.move(san); });
    g.name = g.fen ? "Egen stilling" : o.name;
    g.op = o.id;
    g.end = c.fen().split(" ")[0] + " " + m.from + m.to;
    Games.list = Games.list.filter(function (x) { return x.id !== g.id; });
    Games.list.unshift(g);
  };
  Games.remove = function (id) {
    Games.list = Games.list.filter(function (g) { return g.id !== id; });
    save();
  };

  // ==================== chess.com ====================

  const DRAWN = /^(agreed|repetition|stalemate|insufficient|50move|timevsinsufficient)$/;

  // Moves and thinking time out of a PGN: "1. e4 {[%clk 0:09:58]} 1... e5 {[%clk 0:09:57]} 2. ..."
  function parse(pgn) {
    const sans = [], clocks = [];
    pgn.replace(/^\[.*$/gm, " ").replace(/\{([^}]*)\}|\d+\.+|\$\d+|(1-0|0-1|1\/2-1\/2|\*)|([^\s{}]+)/g, function (all, note, end, san) {
      if (note) {
        const c = /%clk (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(note);
        if (c && sans.length) clocks[sans.length - 1] = c[1] * 3600 + c[2] * 60 + +c[3];
      } else if (san) sans.push(san);
      return "";
    });
    return { sans: sans, clocks: clocks };
  }
  function spent(clocks, n, control, color) {      // seconds for each of your moves
    const tc = /^(\d+)(?:\+(\d+))?$/.exec(control || "");
    if (!tc || clocks.length < n - 1) return undefined;
    const out = [];
    for (let i = color === "w" ? 0 : 1; i < n; i += 2) {
      const before = i < 2 ? +tc[1] : clocks[i - 2];
      out.push(Math.max(0, Math.round(before - clocks[i] + (+tc[2] || 0))) || 0);
    }
    return out;
  }
  function convert(x, name) {           // one game from the API, or null if it is not one to learn from
    if (x.rules !== "chess" || !x.pgn || !/^(rapid|blitz|daily)$/.test(x.time_class) || /\[SetUp "1"\]/.test(x.pgn)) return null;
    const color = x.white.username.toLowerCase() === name ? "w" : x.black.username.toLowerCase() === name ? "b" : null;
    if (!color) return null;
    const me = color === "w" ? x.white : x.black, they = color === "w" ? x.black : x.white, p = parse(x.pgn), a = x.accuracies;
    if (p.sans.length < 12) return null;
    return {
      id: "c" + String(x.url).split("/").pop(), src: "c", at: x.end_time * 1000, color: color, opp: they.username, elo: [me.rating, they.rating],
      res: me.result === "win" ? "w" : DRAWN.test(me.result) ? "d" : "l", how: me.result === "win" ? they.result : me.result,
      tc: x.time_class, url: x.url, sans: p.sans.join(" "), sec: spent(p.clocks, p.sans.length, x.time_control, color),
      acc: a && a.white >= 0 && a.black >= 0 ? (color === "w" ? [a.white, a.black] : [a.black, a.white]) : null,
    };
  }

  async function ask(url, name) {
    const stop = new AbortController(), timer = setTimeout(function () { stop.abort(); }, 20000);
    let r;
    try { r = await fetch(url, { cache: "no-cache", signal: stop.signal }); } catch (e) {
      throw new Error("Fikk ikke kontakt med chess.com" + (navigator.onLine === false ? ". Du er uten nett akkurat nå." : " akkurat nå. Prøv igjen om litt."));
    } finally { clearTimeout(timer); }
    if (r.status === 404) throw new Error("Fant ingen «" + name + "» på chess.com. Sjekk at navnet er riktig skrevet.");
    if (!r.ok) throw new Error("chess.com svarer ikke som det skal akkurat nå. Prøv igjen om litt.");
    return r.json();
  }

  function monthOf(g) {                 // "2026/11": the archive a game is in goes by the time in California
    return new Date(g.at).toLocaleDateString("sv-SE", { timeZone: "America/Los_Angeles" }).slice(0, 7).replace("-", "/");
  }

  Games.fetch = async function (name, anew) {
    const id = name.trim().toLowerCase();
    if (!/^[\w-]{2,40}$/.test(id)) throw new Error("Skriv brukernavnet slik det står på chess.com.");
    const months = (await ask(API + id + "/games/archives", name)).archives || [];
    const known = new Map(anew ? [] : Games.list.filter(function (g) { return g.src === "c"; }).map(function (g) { return [g.id, g]; }));
    const fresh = [], first = !known.size;
    // The accuracy comes when someone has the game reviewed on chess.com, so ask again for a month or so.
    const lacks = function (g) { return !g.acc && (g.acc === undefined || Date.now() - g.at < 35 * 864e5); };
    let seen = false, accs = 0;         // seen: we have come to the games we already have, so older ones were left out on purpose
    for (let i = months.length - 1; i >= 0 && i >= months.length - 4; i--) {              // newest month first
      if (!/^https:\/\/api\.chess\.com\//.test(months[i])) break;
      const want = Array.from(known.values()).filter(function (g) { return lacks(g) && months[i].slice(-7) === monthOf(g); });
      if ((seen || fresh.length >= FIRST) && !want.length) continue;
      const games = (await ask(months[i], name)).games || [];
      for (let k = games.length - 1; k >= 0; k--) {
        const g = convert(games[k], id), had = g && known.get(g.id);
        if (had) {
          seen = true;
          if (g.acc && lacks(had)) { had.acc = g.acc; accs++; }
        } else if (g && !seen && fresh.length < (first ? FIRST : 60)) fresh.push(g);
      }
    }
    known.forEach(function (g) { g.acc = g.acc || null; });
    if (anew) Games.list = Games.list.filter(function (g) { return g.src !== "c"; });
    const n = Games.list.length;
    fresh.reverse().forEach(function (g) { try { Games.add(g); } catch (e) { /* a game chess.js cannot follow */ } });
    const added = Games.list.length - n;
    save();
    return { games: added, acc: accs };
  };

  // ==================== the review, in the background ====================

  let wanted = [], hop = false;
  Games.review = function (ids, now) {
    ids = ids.filter(function (id) { return !(Games.busy && Games.busy.id === id); });
    const rest = wanted.filter(function (id) { return ids.indexOf(id) < 0; });
    wanted = now ? ids.concat(rest) : rest.concat(ids);
    if (!Games.busy) work();
    else if (now && ids.length) {       // the one going on now can wait
      wanted.splice(ids.length, 0, Games.busy.id);
      hop = true;
      window.Engine.drop("review");
    }
  };
  Games.waiting = function (id) { return wanted.indexOf(id) >= 0; };

  async function work() {
    while (wanted.length) {
      const g = Games.get(wanted.shift());
      if (!g || g.rev) continue;
      const busy = Games.busy = { id: g.id, part: 0, left: wanted.length };
      Games.onchange();
      const rev = await window.Coach.review(window.Engine.look, { sans: g.sans.split(" "), color: g.color, fen: g.fen }, {
        tag: "review",
        progress: function (p) { busy.part = p; busy.left = wanted.length; Games.onchange("part"); },
      });
      Games.busy = null;
      if (!rev && !hop) break;          // no engine: try again another time
      hop = false;
      if (rev && Games.get(g.id)) { g.rev = rev; save(); }
      Games.onchange();
    }
    wanted = [];
    Games.onchange();
  }

  // ==================== your mistakes, as exercises ====================

  Games.day = function (at) {
    const d = new Date(at);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  };
  Games.mistakes = function () {
    const out = [];
    Games.list.forEach(function (g) {
      if (g.rev) g.rev.bad.forEach(function (b) {
        out.push({
          id: g.id + "-" + b.i, opening: g.op, name: g.name, color: g.color, fen: b.fen, best: b.best, bestSan: b.bestSan, also: b.also,
          played: b.uci, playedSan: b.san, pv: b.pv, idea: b.idea, cpBefore: b.cp0, cpAfter: b.cp1, lossCp: b.cp0 - b.cp1,
          moveNo: +b.fen.split(" ")[5], date: Games.day(g.at), url: g.url, game: g.id, ply: b.i,
        });
      });
    });
    return out;
  };

  load();
})();
