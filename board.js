"use strict";

/*
 * board.js — the chessboard: a small view with no dependencies.
 *
 *   const b = new Board(el, { canPick, targets, onMove, describe });
 *   b.set(fen, { flip, last, check, animate });   the only way a position changes
 *   b.reject(from, to);                           show a wrong move, then put the piece back
 *   b.mark([[square, kind], ...]);                "hint" | "ok" | "bad" squares
 *   b.badge(square, "ok" | "bad");                the round tick / cross on a square
 *   b.arrows([[from, to, kind], ...]);            arrows, in the same kinds as the marks
 *   b.hold(from, to);                             leave a piece on its new square while the move is judged
 *   Board.mini(fen, { flip, last, label });       a still thumbnail, as an SVG string
 *
 * The board never decides what is legal or right. It asks canPick(square) and
 * targets(square) -> [{ to, capture }], reports onMove(from, to, promotion), and then
 * waits for set() or reject(). Pieces come from lib/pieces.js (#p-wk ... #p-bp).
 */
(function () {
  const FILES = "abcdefgh";

  let DARK = "";   // all 32 dark squares as one path; the pattern is the same from both sides
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) if ((x + y) % 2) DARK += "M" + x + " " + y + "h1v1h-1z";
  }

  function xy(sq, flip) {
    const f = FILES.indexOf(sq[0]), r = +sq[1];
    return flip ? [7 - f, r - 1] : [f, 8 - r];
  }

  function squareAt(x, y, flip) {
    return flip ? FILES[7 - x] + (y + 1) : FILES[x] + (8 - y);
  }

  function shift(sq, flip) {
    const p = xy(sq, flip);
    return "translate(" + p[0] * 100 + "%," + p[1] * 100 + "%)";
  }

  function parse(fen) {            // -> { e4: "wp", ... }
    const out = {};
    let x = 0, y = 0;
    for (const c of fen.split(" ")[0]) {
      if (c === "/") { y++; x = 0; }
      else if (c >= "1" && c <= "8") x += +c;
      else {
        const low = c.toLowerCase();
        out[squareAt(x, y, false)] = (c === low ? "b" : "w") + low;
        x++;
      }
    }
    return out;
  }

  function keyboardFocus(el) {     // older browsers throw on the selector itself
    try { return el.matches(":focus-visible"); } catch (e) { return false; }
  }

  function distance(a, b) {
    return Math.abs(FILES.indexOf(a[0]) - FILES.indexOf(b[0])) + Math.abs(a[1] - b[1]);
  }

  class Board {
    constructor(el, opts) {
      this.el = el;
      this.o = opts;
      this.flip = false;
      this.pos = {};               // square -> "wn"
      this.els = new Map();        // square -> piece element
      this.sel = null;             // selected square
      this.tgt = new Map();        // legal target -> is it a capture?
      this.last = [];
      this.check = null;
      this.marks = [];
      this.over = null;            // square under a dragged piece
      this.cursor = "e2";          // keyboard cursor
      this.drag = null;
      this.settle = null;          // set while a rejected move is on display
      this.held = null;            // the square a held piece belongs to

      el.classList.add("bd");
      el.tabIndex = 0;
      el.setAttribute("role", "group");
      el.setAttribute("aria-label", "Sjakkbrett. Flytt med piltastene, velg med Enter.");
      el.innerHTML =
        '<svg class="bd-sq" viewBox="0 0 8 8" aria-hidden="true"><path d="' + DARK + '"/></svg>' +
        '<div class="bd-hl"></div><div class="bd-co" aria-hidden="true"></div>' +
        '<div class="bd-pc" aria-hidden="true"></div><div class="bd-fx"></div>' +
        '<span class="sr" aria-live="polite"></span>';
      this.hl = el.children[1];
      this.co = el.children[2];
      this.pc = el.children[3];
      this.fx = el.children[4];
      this.live = el.children[5];
      this.coords();

      el.addEventListener("pointerdown", (e) => this.down(e));
      el.addEventListener("pointermove", (e) => this.move(e));
      el.addEventListener("pointerup", (e) => this.up(e));
      el.addEventListener("pointercancel", () => this.cancel());
      el.addEventListener("keydown", (e) => this.key(e));
      el.addEventListener("blur", () => this.draw());
      el.addEventListener("contextmenu", (e) => e.preventDefault());
      // Mouse clicks must not focus the board (arrow keys then belong to the move list).
      el.addEventListener("mousedown", (e) => { if (!e.target.closest(".promo")) e.preventDefault(); });
      // iOS: a drag that starts on the edge file must not turn into "swipe back".
      el.addEventListener("touchstart", (e) => {
        if (e.cancelable && !e.target.closest(".promo")) e.preventDefault();
      }, { passive: false });
    }

    // ---------- position ----------
    set(fen, o) {
      o = o || {};
      if (this.settle) this.settle();
      this.cancel();
      this.closePromo();
      this.release();
      const flip = o.flip === undefined ? this.flip : !!o.flip;
      const still = o.animate === false || flip !== this.flip;
      if (still) this.el.classList.add("still");
      if (flip !== this.flip) {
        this.flip = flip;
        this.coords();
        this.els.forEach((el, sq) => this.place(el, sq));
      }

      // Diff the two positions so only what changed moves.
      const old = this.pos, next = parse(fen), lifted = new Map(), fresh = [];
      Object.keys(old).forEach((s) => {
        if (next[s] !== old[s]) { lifted.set(s, this.els.get(s)); this.els.delete(s); }
      });
      Object.keys(next).forEach((s) => { if (next[s] !== old[s]) fresh.push(s); });
      fresh.forEach((to) => {
        let from = null;
        lifted.forEach((_, s) => {
          if (old[s] === next[to] && (!from || distance(s, to) < distance(from, to))) from = s;
        });
        let el;
        if (from) {
          el = lifted.get(from);
          lifted.delete(from);
          this.raise(el);
          this.place(el, to);
        } else {
          el = document.createElement("div");
          el.className = "pc";
          el.innerHTML = '<svg viewBox="0 0 40 40"><use href="#p-' + next[to] + '"/></svg>';
          this.place(el, to);
          this.pc.appendChild(el);
        }
        this.els.set(to, el);
      });
      lifted.forEach((el) => {
        if (still) { el.remove(); return; }
        el.classList.add("gone");
        setTimeout(() => el.remove(), 200);
      });

      this.pos = next;
      this.last = o.last || [];
      this.check = o.check || null;
      this.marks = [];
      this.badge(null);
      this.arrows(null);
      this.draw();
      if (still) { void this.el.offsetWidth; this.el.classList.remove("still"); }
    }

    // A wrong try: let the piece stand on its square for a moment, then slide it home.
    reject(from, to) {
      const el = this.els.get(from);
      if (!el) return;
      this.held = null;
      this.raise(el);
      this.place(el, to);
      this.marks = [[to, "bad"]];
      this.badge(to, "bad");
      this.draw();
      const timer = setTimeout(() => this.settle && this.settle(), 700);
      this.settle = () => {
        clearTimeout(timer);
        this.settle = null;
        this.place(el, from);
        this.marks = this.marks.filter((m) => m[1] !== "bad");
        this.badge(null);
        this.draw();
      };
    }

    hold(from, to) {
      const el = this.els.get(from);
      if (!el) return;
      this.held = from;
      this.raise(el);
      this.place(el, to);
    }
    release() {
      if (this.held) this.place(this.els.get(this.held), this.held);
      this.held = null;
    }

    place(el, sq) { el.style.transform = shift(sq, this.flip); }

    raise(el) {                    // a moving piece passes above the others
      if (this.lifted) this.lifted.classList.remove("raised");
      this.lifted = el;
      el.classList.add("raised");
    }

    // ---------- decoration ----------
    mark(list) { this.marks = list || []; this.draw(); }

    badge(sq, kind) {
      const old = this.fx.querySelector(".badge");
      if (old) old.remove();
      if (!sq) return;
      const p = xy(sq, this.flip), b = document.createElement("div");
      b.className = "badge " + kind + (p[0] === 7 ? " at-right" : "") + (p[1] === 0 ? " at-top" : "");
      b.style.transform = shift(sq, this.flip);
      b.innerHTML = '<svg viewBox="0 0 24 24"><use href="#i-' + (kind === "ok" ? "check" : "cross") + '"/></svg>';
      this.fx.appendChild(b);
    }

    arrows(list) {
      const old = this.fx.querySelector(".arrows");
      if (old) old.remove();
      if (!list || !list.length) return;
      const box = document.createElement("div");
      box.className = "arrows";
      box.innerHTML = '<svg viewBox="0 0 8 8">' + list.map((a) => {
        const p = xy(a[0], this.flip), q = xy(a[1], this.flip);
        const x = q[0] - p[0], y = q[1] - p[1], len = Math.hypot(x, y), turn = Math.atan2(y, x) * 180 / Math.PI;
        return '<path class="' + a[2] + '" transform="translate(' + (p[0] + .5) + " " + (p[1] + .5) + ") rotate(" + turn.toFixed(2) + ')" d="M.12-.085H' +
          (len - .42).toFixed(2) + "V-.25L" + (len - .06).toFixed(2) + " 0L" + (len - .42).toFixed(2) + " .25V.085H.12z\"/>";
      }).join("") + "</svg>";
      this.fx.appendChild(box);
    }

    draw() {
      const out = [];
      const put = (sq, cls) => {
        if (sq) out.push('<i class="' + cls + '" style="transform:' + shift(sq, this.flip) + '"></i>');
      };
      this.last.forEach((s) => put(s, "last"));
      put(this.check, "check");
      this.marks.forEach((m) => put(m[0], m[1]));
      put(this.sel, "sel");
      this.tgt.forEach((capture, s) => put(s, capture ? "cap" : "dot"));
      put(this.over, "over");
      if (keyboardFocus(this.el)) put(this.cursor, "cur");
      this.hl.innerHTML = out.join("");
    }

    coords() {
      let s = "";
      for (let i = 0; i < 8; i++) {
        const dark = i % 2 === 0;  // the bottom-left square is dark from both sides
        s += '<b class="f' + (dark ? " on-d" : "") + '" style="left:' + i * 12.5 + '%">' + squareAt(i, 7, this.flip)[0] + "</b>";
        s += '<b class="r' + (dark ? " on-d" : "") + '" style="top:' + (7 - i) * 12.5 + '%">' + squareAt(0, 7 - i, this.flip)[1] + "</b>";
      }
      this.co.innerHTML = s;
    }

    // ---------- moving a piece ----------
    pick(sq) {
      const list = this.pos[sq] && this.o.canPick(sq) ? this.o.targets(sq) : [];
      if (!list.length) { this.unpick(); return false; }
      this.sel = sq;
      this.tgt = new Map(list.map((t) => [t.to, t.capture]));
      this.draw();
      return true;
    }

    unpick() {
      if (!this.sel && !this.over) return;
      this.sel = null;
      this.over = null;
      this.tgt = new Map();
      this.draw();
    }

    under(e) {
      const b = this.el.getBoundingClientRect();
      const x = Math.floor((e.clientX - b.left) / b.width * 8);
      const y = Math.floor((e.clientY - b.top) / b.height * 8);
      return x < 0 || y < 0 || x > 7 || y > 7 ? null : squareAt(x, y, this.flip);
    }

    down(e) {
      if (e.button || this.drag || e.target.closest(".promo")) return;
      if (this.promo) { this.closePromo(); return; }
      if (this.settle) this.settle();
      const sq = this.under(e);
      if (!sq) return;
      if (this.sel && this.tgt.has(sq)) { this.commit(this.sel, sq); return; }
      const again = this.sel === sq;
      if (!this.pick(sq)) return;
      try { this.el.setPointerCapture(e.pointerId); } catch (err) { /* pointer already gone */ }
      this.drag = {
        id: e.pointerId, sq: sq, el: this.els.get(sq), again: again, on: false,
        x: e.clientX, y: e.clientY, touch: e.pointerType !== "mouse", box: this.el.getBoundingClientRect(),
      };
    }

    move(e) {
      const d = this.drag;
      if (!d || e.pointerId !== d.id) return;
      if (!d.on) {
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
        d.on = true;
        this.raise(d.el);
        d.el.classList.add("drag");
        d.el.classList.toggle("touch", d.touch);
      }
      const half = d.box.width / 16;
      d.el.style.transform = "translate(" + (e.clientX - d.box.left - half) + "px," + (e.clientY - d.box.top - half) + "px)";
      const over = this.under(e);
      if (over !== this.over) { this.over = over; this.draw(); }
    }

    up(e) {
      const d = this.drag;
      if (!d || e.pointerId !== d.id) return;
      this.drag = null;
      if (!d.on) { if (d.again) this.unpick(); return; }   // a tap selects, a second tap lets go
      d.el.classList.remove("drag", "touch");
      const to = this.under(e);
      this.over = null;
      if (to && this.tgt.has(to)) { this.place(d.el, to); this.commit(d.sq, to); return; }
      this.place(d.el, d.sq);
      if (to === d.sq) this.draw(); else this.unpick();
    }

    cancel() {
      const d = this.drag;
      this.drag = null;
      if (d && d.on) { d.el.classList.remove("drag", "touch"); this.place(d.el, d.sq); }
      this.unpick();
    }

    commit(from, to) {
      const piece = this.pos[from], el = this.els.get(from);
      this.unpick();
      if (piece[1] === "p" && (to[1] === "8" || to[1] === "1")) {
        this.raise(el);
        this.place(el, to);
        this.askPromo(to, piece[0], (p) => {
          if (p) this.o.onMove(from, to, p);
          else this.place(el, from);
        });
        return;
      }
      this.o.onMove(from, to);
    }

    askPromo(sq, color, done) {
      const p = xy(sq, this.flip), box = document.createElement("div");
      box.className = "promo" + (p[1] ? " up" : "");
      box.style.left = p[0] * 12.5 + "%";
      box.setAttribute("role", "group");
      box.setAttribute("aria-label", "Velg brikke");
      [["q", "Dronning"], ["n", "Springer"], ["r", "Tårn"], ["b", "Løper"]].forEach((t) => {
        const b = document.createElement("button");
        b.type = "button";
        b.setAttribute("aria-label", t[1]);
        b.innerHTML = '<svg viewBox="0 0 40 40"><use href="#p-' + color + t[0] + '"/></svg>';
        b.addEventListener("click", () => { const d = this.promo; this.promo = null; box.remove(); d(t[0]); });
        box.appendChild(b);
      });
      this.fx.appendChild(box);
      this.promo = done;
      this.promoBox = box;
      box.firstChild.focus({ preventScroll: true });
    }

    closePromo() {
      if (!this.promo) return;
      const d = this.promo;
      this.promo = null;
      this.promoBox.remove();
      d(null);
    }

    // ---------- keyboard ----------
    key(e) {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (this.promo) {
        if (e.key === "Escape") { this.closePromo(); e.stopPropagation(); }
        return;
      }
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (step) {
        const p = xy(this.cursor, this.flip);
        const x = Math.max(0, Math.min(7, p[0] + step[0])), y = Math.max(0, Math.min(7, p[1] + step[1]));
        this.cursor = squareAt(x, y, this.flip);
        this.live.textContent = this.o.describe ? this.o.describe(this.cursor, this.pos[this.cursor]) : this.cursor;
        this.draw();
      } else if (e.key === "Enter" || e.key === " ") {
        if (this.settle) this.settle();
        if (this.sel && this.tgt.has(this.cursor)) this.commit(this.sel, this.cursor);
        else if (this.sel === this.cursor) this.unpick();
        else this.pick(this.cursor);
      } else if (e.key === "Escape" && this.sel) {
        this.unpick();
      } else return;
      e.preventDefault();
      e.stopPropagation();
    }
  }

  Board.mini = function (fen, o) {
    o = o || {};
    const pos = parse(fen);
    const rects = (o.last || []).map((s) => {
      const p = xy(s, o.flip);
      return '<rect class="mh" x="' + p[0] + '" y="' + p[1] + '" width="1" height="1"/>';
    });
    const uses = Object.keys(pos).map((s) => {
      const p = xy(s, o.flip);
      return '<use href="#p-' + pos[s] + '" x="' + p[0] + '" y="' + p[1] + '" width="1" height="1"/>';
    });
    return '<svg class="mini" viewBox="0 0 8 8" ' +
      (o.label ? 'role="img" aria-label="' + o.label + '"' : 'aria-hidden="true"') + ">" +
      '<rect class="ml" width="8" height="8"/><path class="md" d="' + DARK + '"/>' +
      rects.join("") + uses.join("") + "</svg>";
  };

  window.Board = Board;
})();
