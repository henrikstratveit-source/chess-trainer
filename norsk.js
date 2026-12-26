"use strict";

/*
 * norsk.js — how things read on screen: moves, evaluations, dates and the fixed
 * English phrases in the generated data files (my-mistakes.js, blunder-drills.js,
 * puzzles.js), which are translated here so those files can be regenerated freely.
 * A phrase that is not listed is shown as it stands.
 *
 * Moves are stored in SAN with English piece letters and shown with figurines
 * ("Nf3" -> knight + "f3"), so nobody has to think about N versus S.
 */
(function () {
  const FIGURE = { K: "\u265A", Q: "\u265B", R: "\u265C", B: "\u265D", N: "\u265E" };

  const PIECE = {                       // indefinite, definite
    p: ["bonde", "bonden"], n: ["springer", "springeren"], b: ["løper", "løperen"],
    r: ["tårn", "tårnet"], q: ["dronning", "dronningen"], k: ["konge", "kongen"],
  };

  const THEME = {
    mateIn1: "matt i 1", mateIn2: "matt i 2", mateIn3: "matt i 3", mateIn4: "matt i 4", mateIn5: "matt i 5",
    smotheredMate: "kvelematt", backRankMate: "matt på bakerste rad", operaMate: "operamatt",
    swallowstailMate: "svalehalematt", cornerMate: "hjørnematt", mate: "matt",
    fork: "gaffel", pin: "binding", skewer: "spidding", discoveredAttack: "avdekkerangrep",
    discoveredCheck: "avdekkersjakk", doubleCheck: "dobbeltsjakk", hangingPiece: "udekket brikke",
    trappedPiece: "innestengt brikke", deflection: "avledning", attraction: "lokking",
    clearance: "rydding", interference: "avskjæring", intermezzo: "mellomtrekk", sacrifice: "offer",
    capturingDefender: "slå forsvareren", xRayAttack: "røntgenangrep", promotion: "bondeforvandling",
    advancedPawn: "fremskutt bonde", kingsideAttack: "angrep på kongefløyen", queensideAttack: "angrep på dronningfløyen",
  };

  const PHRASE = {                      // reads on from the move: "<move> vinner en bonde"
    "wins a pawn": "vinner en bonde",
    "wins a piece": "vinner en offiser",
    "wins material": "vinner materiale",
    "wins decisive material": "vinner avgjørende materiale",
    "forces checkmate": "tvinger fram matt",
    "keeps your advantage and the better position": "holder på fordelen din",
    "a strong check that keeps the initiative": "er en sterk sjakk som holder på initiativet",
  };

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function figure(p) { return '<i class="fg">' + FIGURE[p] + "</i>"; }
  function whole(html) { return '<span class="nb">' + html + "</span>"; }   // never broken across lines

  // Plain text in, HTML out: every move in it gets its figurine.
  function text(s) {
    return esc(s)
      .replace(/\.\.\./g, "…")
      .replace(/O-O-O|0-0-0/g, whole("0-0-0"))
      .replace(/O-O|(^|[^-\d])0-0(?!-)/g, function (m, pre) { return (pre || "") + whole("0-0"); })
      .replace(/((?:[a-h]x)?[a-h][18]=)([QRBN])([+#]?)/g, function (m, pawn, p, end) { return whole(pawn + figure(p) + end); })
      .replace(/(^|[^A-Za-zÆØÅæøå])(…|\d+\.)?([KQRBN])([a-h]?[1-8]?x?[a-h][1-8][+#]?)/g,
        function (m, pre, lead, p, rest) { return pre + whole((lead || "") + figure(p) + rest); });
  }

  // An evaluation the way chess.com and the broadcasts write it, always seen from white: "+1,2" when white is
  // ahead, "−0,8" when black is, "M3" / "−M3" for mate in three. A mate counts as 10000 minus the moves to it.
  function ev(cp) {
    const a = Math.abs(cp), sign = a < 5 ? "" : cp < 0 ? "−" : "+";
    if (a >= 9000) return (cp < 0 ? "−" : "") + "M" + (10000 - a);
    return sign + (a < 995 ? (a / 100).toFixed(1).replace(".", ",") : Math.round(a / 100));
  }
  // The same in words: "Hvit står litt bedre".
  function stands(cp) {
    const a = Math.abs(cp), who = cp > 0 ? "Hvit" : "Svart";
    if (a >= 9000) return who + " setter matt i " + (10000 - a);
    return a < 40 ? "Det står likt" : who + " står " + (a < 100 ? "litt bedre" : a < 250 ? "bedre" : a < 600 ? "klart best" : "til gevinst");
  }

  function date(iso) {                  // "2026-06-02" -> "2. juni 2026"
    const p = String(iso).split("-");
    if (p.length !== 3) return String(iso);
    return new Date(+p[0], p[1] - 1, +p[2]).toLocaleDateString("nb-NO", { day: "numeric", month: "long", year: "numeric" });
  }

  function themes(list) {               // the two most telling themes, "gaffel og matt i 2"
    const have = String(list || "").split(/\s+/);
    const out = Object.keys(THEME).filter(function (t) { return have.indexOf(t) >= 0; });
    const mate = out.some(function (t) { return /^mateIn/.test(t); });
    return out.filter(function (t) { return !(mate && t === "mate"); }).slice(0, 2)
      .map(function (t) { return THEME[t]; }).join(" og ");
  }

  window.Norsk = {
    esc: esc, text: text, ev: ev, stands: stands, date: date, themes: themes,
    phrase: function (s) { return PHRASE[s] || s || ""; },
    piece: function (type, definite) { return (PIECE[type] || ["brikke", "brikken"])[definite ? 1 : 0]; },
    square: function (sq, piece) {      // for screen readers: "e4, hvit bonde"
      return sq + (piece ? ", " + (piece[0] === "w" ? "hvit " : "svart ") + PIECE[piece[1]][0] : ", tomt felt");
    },
  };
})();
