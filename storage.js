"use strict";

/*
 * storage.js — progress persistence for the trainer (Stage 4, step 1: storage core).
 *
 * A tiny wrapper around localStorage. Loaded as a classic <script> BEFORE app.js so
 * window.Progress is ready at boot. This step is ONLY the load/save core + schema;
 * recording (streaks/accuracy), the stats view, and spaced repetition come next and
 * just write into the slots defined here.
 *
 * Console test:
 *   Progress.get()                       // see the current data
 *   Progress.data.totals.attempts = 5; Progress.save();   // then reload the page...
 *   Progress.get().totals.attempts       // ...should still be 5
 *   Progress.reset()                     // back to defaults
 *
 * Note: on file:// Chrome scopes localStorage to the local-file origin, so progress
 * persists across reloads of the app.
 */
(function () {
  var KEY = "cpt_progress";   // chess puzzle trainer
  var BACKUP = "cpt_progress_backup"; // a copy of the first progress this version finds (written once): the way back
  var VERSION = 1;

  // The full progress schema. Slots that later steps fill are created up front so
  // older saves transparently gain new fields (see load()'s merge).
  function defaults() {
    return {
      version: VERSION,
      streak: { current: 0, best: 0 },           // step 2
      totals: { attempts: 0, correct: 0, solved: 0 }, // step 2/3
      today: { date: "", solved: 0 },            // step 2 (date = YYYY-MM-DD, rolls over)
      byOpening: {},                             // step 3: { ruy_lopez:{attempts,correct}, ... }
      byMode: {},                                // step 3: { drill:{attempts,correct}, tactics:{...} }
      srs: {},                                   // step 5: { "<key>": {seen,streak,due,fails?} }
      srsClock: 0,                               // step 5: global scheduler tick
      sessions: { lastDate: "", total: 0 }       // guided daily sessions (Today tab)
    };
  }

  var data = defaults();

  // Ensure every top-level key from defaults() exists on `obj` (shallow). Keeps a
  // user's existing values while adding any newly-introduced slots.
  function fillDefaults(obj) {
    var def = defaults();
    Object.keys(def).forEach(function (k) {
      if (obj[k] === undefined) obj[k] = def[k];
    });
    obj.version = VERSION;
    return obj;
  }

  function load() {
    var stored = null;
    try {
      var raw = localStorage.getItem(KEY);
      if (raw && !localStorage.getItem(BACKUP)) localStorage.setItem(BACKUP, raw);
      stored = JSON.parse(raw);
    } catch (e) { stored = null; }
    data = (stored && typeof stored === "object") ? fillDefaults(stored) : defaults();
    return data;
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(data)); return true; }
    catch (e) { return false; }  // e.g. storage disabled / quota — fail quietly
  }

  function reset() { data = defaults(); save(); return data; }

  // ---- recording (step 2) ----
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + "-" +
      String(d.getMonth() + 1).padStart(2, "0") + "-" +
      String(d.getDate()).padStart(2, "0");
  }

  function rolloverToday() {
    var ds = todayStr();
    if (data.today.date !== ds) { data.today = { date: ds, solved: 0 }; }
  }

  function bump(bucket, key, correct) {
    if (!key) return;
    var b = bucket[key] || (bucket[key] = { attempts: 0, correct: 0 });
    b.attempts++;
    if (correct) b.correct++;
  }

  // One move attempt by the user. `opening` (e.g. "ruy_lopez") and `mode`
  // ("drill" | "tactics") are optional and feed the per-opening / per-mode breakdown.
  function recordMove(correct, opening, mode) {
    data.totals.attempts++;
    if (correct) {
      data.totals.correct++;
      data.streak.current++;
      if (data.streak.current > data.streak.best) data.streak.best = data.streak.current;
    } else {
      data.streak.current = 0;
    }
    bump(data.byOpening, opening, correct);
    bump(data.byMode, mode, correct);
    save();
  }

  // One completed unit (a drill line finished or a puzzle fully solved).
  function recordSolved() {
    rolloverToday();
    data.totals.solved++;
    data.today.solved++;
    save();
  }

  // Today's solved count, rolled over for display (non-mutating).
  function todayCount() { return data.today.date === todayStr() ? data.today.solved : 0; }

  // ---- spaced repetition (step 5) ----
  // Scheduled with a session "clock" (one tick per attempt) rather than wall-clock
  // dates, so it behaves the same whenever you open the app.
  var SRS_INTERVALS = [2, 4, 8, 16, 32]; // ticks until due again, indexed by consecutive-correct

  function srsRecord(key, success) {
    if (!key) return;
    var r = data.srs[key] || (data.srs[key] = { seen: 0, streak: 0, due: 0 });
    r.seen++;
    if (success) {
      r.streak++;
      r.due = data.srsClock + SRS_INTERVALS[Math.min(r.streak, SRS_INTERVALS.length) - 1];
    } else {
      r.streak = 0;
      r.fails = (r.fails || 0) + 1; // lifetime miss count (feeds the Stats weak-spots view)
      r.due = data.srsClock + 1;    // resurface almost immediately
    }
    data.srsClock++;
    save();
  }

  function srsWeight(key) {
    var r = data.srs[key];
    if (!r) return 8;                                    // unseen -> introduce new material
    if (r.streak === 0) return 20;                       // recently missed -> resurface hard
    var overdue = data.srsClock - r.due;
    if (overdue >= 0) return 6 + Math.min(overdue, 10);  // due / overdue
    return 1;                                            // not due yet -> only occasionally
  }

  // Weighted-random pick from candidate keys: biases to missed/overdue/unseen items,
  // while still mixing in the rest so reviews stay varied.
  function srsPick(keys) {
    if (!keys || !keys.length) return null;
    var weights = keys.map(srsWeight);
    var total = 0, i;
    for (i = 0; i < weights.length; i++) total += weights[i];
    var r = Math.random() * total;
    for (i = 0; i < keys.length; i++) { r -= weights[i]; if (r < 0) return keys[i]; }
    return keys[keys.length - 1];
  }

  window.Progress = {
    KEY: KEY,
    VERSION: VERSION,
    get data() { return data; },
    get: function () { return data; },
    defaults: defaults,
    load: load,
    save: save,
    reset: reset,
    recordMove: recordMove,
    recordSolved: recordSolved,
    todayCount: todayCount,
    srsRecord: srsRecord,
    srsWeight: srsWeight,
    srsPick: srsPick
  };

  load();  // initialize from storage immediately
})();
