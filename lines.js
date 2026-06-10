/*
 * Repertoire data for the Opening Puzzle Trainer (Mode 1: Repertoire Drills).
 *
 * Loaded as a CLASSIC <script> (no fetch / no .json) so it works from file://.
 * It defines the global window.REPERTOIRE.
 *
 * SHAPE — a move TREE so sidelines branch naturally and it's easy to extend:
 *   REPERTOIRE[openingId] = {
 *     id, name, userColor: "w"|"b", startFen,
 *     tree: [ ply, ... ]            // candidate first moves
 *   }
 *   ply = {
 *     san:   "e4",                  // the move in Standard Algebraic Notation
 *     idea:  "...",                 // ONE-LINE plan — set on the USER's moves; shown
 *                                   //   as teaching text (and when the user is wrong)
 *     name:  "Berlin Defence",      // optional label for a branch (opponent choices)
 *     children: [ ply, ... ]        // replies (empty array = end of line)
 *   }
 *
 * DRILL CONVENTION:
 *   - The user always has exactly ONE correct move at their turn (children length 1
 *     on the node the user must find — i.e. the node IS that move).
 *   - The opponent's nodes may branch (several children); the trainer picks one at
 *     random so you face the different tries over repeated reps.
 *
 * CORRECTNESS: every line below is validated move-by-move with chess.js before use.
 *
 * SUBOPTIMAL ("Suboptimal: ...") LINES — NATURAL MISTAKES, ENGINE-VERIFIED:
 *   These model the mistakes a ~900-rated opponent ACTUALLY makes — passive moves,
 *   wrong move order, premature attacks, greedy pawn-grabs — NOT one-move blunders or
 *   weird engine-only tries. The punishment is the engine's best reply, trimmed to the
 *   key 2–4 natural, principled moves, and it ends with YOU comfortably better (a clear
 *   positional/material plus), not necessarily winning a piece. Verified with
 *   analyze-lines.ps1 at depth 18. The current set:
 *     Ruy   3...f6?! (passive, over-defends e5)        -> White ≈ +1.0
 *     Ruy   3...d5?! (Spanish Countergambit, drops e5)  -> White ≈ +2.0
 *     Ruy   5...Bc5?! (active-looking but a target)     -> White ≈ +1.4
 *     Ruy   5...d5?! (drops e5, Morphy)                 -> White ≈ +2.4
 *     Ruy   4...d5?! (drops e5, Berlin)                 -> White ≈ +2.7
 *     Ruy   6...exd4?! (greedy pawn-grab, Open Ruy)     -> White ≈ +1.3
 *     Dragon 6.e5?! (premature space-grab, Exchange)    -> Black ≈ +1.4
 *   The four ...d5/...Bc5 Ruy lines (added 2026-06-10) were sourced by build-deepen.ps1
 *   from real chess.com opponents and Stockfish-verified at depth 18.
 *   The King's Indian has none: it's a sound but slightly passive Black opening, so
 *   White's natural inaccuracies only equalize — there's no honest "you end clearly
 *   better" line without a White blunder, so the KID just drills its main theory.
 *
 *   Each such line's LEAF node carries `evalCp` — the verified terminal evaluation in
 *   centipawns from your side (e.g. +130 = +1.3 for you). app.js reads this and enforces
 *   a runtime guard: a line that would END on your move in an equal-or-worse position
 *   (evalCp <= 0) is hidden from the drill pool and logged, so a drill can never leave
 *   you worse off.
 */

window.REPERTOIRE = {
  ruy_lopez: {
    id: "ruy_lopez",
    name: "Ruy Lopez",
    userColor: "w",
    startFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    tree: [
      { san: "e4", idea: "Grab the center and open lines for the bishop and queen.", children: [
        { san: "e5", children: [
          { san: "Nf3", idea: "Develop with tempo, attacking the e5-pawn.", children: [
            { san: "Nc6", children: [
              { san: "Bb5", idea: "The Ruy Lopez — pressure the knight that guards e5.", children: [

                /* ============== Morphy Defence: 3...a6 ============== */
                { san: "a6", name: "Morphy Defence", children: [
                  { san: "Ba4", idea: "Keep the bishop on the a4–e8 line rather than trading on c6.", children: [
                    { san: "Nf6", children: [
                      { san: "O-O", idea: "Castle; e4 is poisoned — 5...Nxe4 6.d4! rips open the center.", children: [

                        /* 5...Be7 — Closed Ruy */
                        { san: "Be7", name: "Closed Ruy", children: [
                          { san: "Re1", idea: "Defend e4 and prepare the c3–d4 center.", children: [
                            { san: "b5", children: [
                              { san: "Bb3", idea: "Park the bishop on the a2–g8 diagonal, eyeing f7.", children: [
                                { san: "d6", children: [
                                  { san: "c3", idea: "Build the big pawn center; the classic Closed Ruy plan with d4.", children: [
                                    { san: "O-O", children: [
                                      { san: "h3", idea: "Stop ...Bg4 before playing d4 — the main Closed Ruy tabiya.", plan: { structure: "Closed Ruy: your big e4 centre vs Black's ...b5/...d6 queenside space.", play: "Reroute the knight Nb1–d2–f1–g3 toward the kingside, then prepare d4; your pieces aim at f5/h5 for a kingside build-up.", break: "d4 in the centre — now that ...Bg4 is ruled out.", watch: "Black hits back with ...Na5 (chasing your bishop) and ...c5 — answer with d4 and Nf1–g3." }, children: [] }
                                    ] }
                                  ] }
                                ] }
                              ] }
                            ] }
                          ] }
                        ] },

                        /* 5...Nxe4 — Open Ruy */
                        { san: "Nxe4", name: "Open Ruy", children: [
                          { san: "d4", idea: "Open the center while the e4-knight is loose — don't rush to win it back.", children: [
                            { san: "b5", children: [
                              { san: "Bb3", idea: "Keep the strong bishop; pressure on f7 is coming.", children: [
                                { san: "d5", children: [
                                  { san: "dxe5", idea: "Fix Black's center; the e5-pawn cramps and the d-file opens.", children: [
                                    { san: "Be6", children: [
                                      { san: "c3", idea: "Solidify the center and prepare Nbd2–b3 to challenge the e4-knight.", plan: { structure: "Open Ruy: you hold the e5 wedge and the bishop pair; Black has an active e4-knight and a ...d5 pawn.", play: "Play Nbd2–b3 to pressure the e4-knight and d5; the b3-bishop eyes f7, and a4 pries open the queenside.", break: "f3 to challenge the e4-knight, or a4 against ...b5.", watch: "The e4-knight is well placed — respect ...Bc5 and ...f5 ideas before trying to win it." }, children: [] }
                                    ] }
                                  ] }
                                ] }
                              ] }
                            ] },

                            /* 6...exd4?! — the greedy pawn-grab. Black snatches the centre pawn while
                               still uncastled; the open e-file with the king on e8 is fatal to the
                               whole idea (engine: White ≈ +1.3) */
                            { san: "exd4", name: "Suboptimal: 6...exd4", children: [
                              { san: "Re1", idea: "Black took the pawn but left his king on e8 — Re1 pins the e4-knight down the open e-file, so Black is forced to block with ...d5.", children: [
                                { san: "d5", children: [
                                  { san: "Nxd4", idea: "Calmly take the pawn back. You're castled and fully developed, Black is neither, and the e4-knight is still a target — a clear, comfortable edge. (Stockfish: about +1.3.)", evalCp: 132, children: [] }
                                ] }
                              ] }
                            ] }
                          ] }
                        ] },

                        /* 5...Bc5?! — the bishop looks active but it's a target. White builds
                           the c3/d4 centre, hits the bishop, and ends with a clear space edge
                           (engine: White ≈ +1.4). Played by real opponents in your games. */
                        { san: "Bc5", name: "Suboptimal: 5...Bc5", children: [
                          { san: "c3", idea: "Prepare d4 — the c5-bishop is exposed, so take the centre and kick it.", children: [
                            { san: "d6", children: [
                              { san: "d4", idea: "Strike the centre; the d4-pawn hits the c5-bishop and grabs space.", children: [
                                { san: "exd4", children: [
                                  { san: "cxd4", idea: "Recapture toward the centre — d4 attacks the bishop and you have a powerful e4/d4 duo with a clear space and development lead. (Stockfish: about +1.4.)", evalCp: 139, children: [] }
                                ] }
                              ] }
                            ] }
                          ] }
                        ] },

                        /* 5...d5?! — strikes the centre but simply drops the e5-pawn. White
                           grabs it and, with Black's king stuck in the middle, keeps winning
                           material and time (engine: White ≈ +2.4). From your real games. */
                        { san: "d5", name: "Suboptimal: 5...d5", children: [
                          { san: "Nxe5", idea: "Take the free pawn — ...d5 hangs e5, and your knight sits deep in Black's position with the c6-knight loose.", children: [
                            { san: "Bd7", children: [
                              { san: "Nxd7", idea: "Snap off the bishop while Black's king is still stuck in the centre — you stay up material with the initiative.", children: [
                                { san: "Qxd7", children: [
                                  { san: "e5", idea: "Kick the f6-knight and clamp the centre — a healthy pawn up with the bishop pair and a big development lead. (Stockfish: about +2.4.)", evalCp: 243, children: [] }
                                ] }
                              ] }
                            ] }
                          ] }
                        ] }

                      ] }
                    ] },

                    /* 4...b5 — an early ...b5/...Bb7 (Archangelsk-style). A real main line your
                       opponents reach here; play a solid d3 setup and keep e4 defended.
                       From your real games (engine ≈ +0.4, a normal Ruy edge). */
                    { san: "b5", name: "Archangelsk-style", children: [
                      { san: "Bb3", idea: "Retreat to b3 onto the a2–g8 diagonal, eyeing f7; Black's early ...b5 has loosened the queenside.", children: [
                        { san: "Bb7", children: [
                          { san: "O-O", idea: "Castle; Black's ...Bb7 aims at e4 from behind the c6-knight, so you'll prop e4 up with d3.", children: [
                            { san: "Nf6", children: [
                              { san: "d3", idea: "Quietly defend e4 and prepare Nbd2, Re1, c3 and d4 — a solid, comfortable setup against the early ...b5/...Bb7.", plan: { structure: "Archangelsk-style Ruy: Black has played an early ...b5 and ...Bb7, the bishop aiming at e4 from behind the c6-knight.", play: "Defend e4 with d3, develop Nbd2 and Re1, add c3 and a3, then expand with d4 once you're fully coordinated.", break: "d4 in the centre when ready — play a3 first if Black tries ...b4.", watch: "Mind ...Na5 hitting your b3-bishop and ...Nd4 / ...Bc5 ideas; keep e4 solid." }, children: [] }
                            ] }
                          ] }
                        ] }
                      ] }
                    ] }
                  ] }
                ] },

                /* ============== Berlin Defence: 3...Nf6 ============== */
                { san: "Nf6", name: "Berlin Defence", children: [
                  { san: "O-O", idea: "Main line — offer e4; grabbing it drops Black into a passive endgame.", children: [
                    { san: "Nxe4", children: [
                      { san: "d4", idea: "Strike the center at once before Black consolidates.", children: [
                        { san: "Nd6", children: [
                          { san: "Bxc6", idea: "Wreck Black's pawns and steer into the Berlin endgame.", children: [
                            { san: "dxc6", children: [
                              { san: "dxe5", idea: "Gain space; the d6-knight is clumsy and e5 cramps Black.", children: [
                                { san: "Nf5", children: [
                                  { san: "Qxd8+", idea: "Trade queens — the Berlin endgame, where structure beats the bishops.", children: [
                                    { san: "Kxd8", children: [
                                      { san: "Nc3", idea: "Develop and lean on your kingside pawn majority.", plan: { structure: "Berlin endgame: queens are off; you have a 4-v-3 kingside majority, Black the bishop pair and doubled c-pawns.", play: "Play h3, Be3/Bf4 and Rd1, march the king to e2 to centralise, restrain the bishops and roll the kingside pawns.", break: "f4–f5 (or e6) to mobilise the majority into a passed pawn.", watch: "Keep ...Bf5/...Bg4 passive — if Black's bishops get active, the bishop pair starts to bite." }, children: [] }
                                    ] }
                                  ] }
                                ] }
                              ] }
                            ] }
                          ] }
                        ] }
                      ] }
                    ] },

                    /* 4...d5?! — a Berlin sideline that just drops the e5-pawn. Take it; with
                       Black's king in the centre you stay up a clean pawn with the bishop pair
                       (engine: White ≈ +2.7). Played by real opponents in your games. */
                    { san: "d5", name: "Suboptimal: 4...d5", children: [
                      { san: "Nxe5", idea: "Grab the pawn — ...d5 hangs e5, the knight is strong in Black's half and the c6-knight is loose.", children: [
                        { san: "Bd7", children: [
                          { san: "Nxd7", idea: "Take the bishop too — Black recaptures, but you've won a clean pawn with the bishop pair and a big lead in development. (Stockfish: about +2.7.)", evalCp: 269, children: [] }
                        ] }
                      ] }
                    ] }
                  ] }
                ] },

                /* ============== Classical (Cordel) Defence: 3...Bc5 ============== */
                { san: "Bc5", name: "Classical Defence", children: [
                  { san: "c3", idea: "Prepare d4 to hit the bishop and seize the center.", children: [
                    { san: "Nf6", children: [
                      { san: "O-O", idea: "Tuck the king away before opening the position.", children: [
                        { san: "O-O", children: [
                          { san: "d4", idea: "Strike the center and kick the c5-bishop.", children: [
                            { san: "Bb6", children: [
                              { san: "Re1", idea: "Overprotect e4 and load up the e-file.", plan: { structure: "Classical Ruy: you've built the c3/d4 centre; Black's bishop sits on b6.", play: "Develop Nbd2 and Bc2, keep the strong centre and pressure e5 down the e-file; reroute Nf1–g3 toward the kingside.", break: "d5 to grab space, or hold d4 and pile on e5.", watch: "The b6-bishop eyes f2 — beware ...Ng4 tactics before you've consolidated." }, children: [] }
                            ] }
                          ] }
                        ] }
                      ] }
                    ] }
                  ] }
                ] },

                /* ============== Steinitz Defence: 3...d6 ============== */
                { san: "d6", name: "Steinitz Defence", children: [
                  { san: "d4", idea: "Challenge the center immediately — Black's setup is passive.", children: [
                    { san: "Bd7", children: [
                      { san: "Nc3", idea: "Develop and keep the strong d4/e4 pawn duo.", children: [
                        { san: "Nf6", children: [
                          { san: "O-O", idea: "Castle before resolving the central tension.", children: [
                            { san: "Be7", children: [
                              { san: "Re1", idea: "Pile onto the e-file; ideas of Bxc6 and d5 loom.", plan: { structure: "Steinitz Ruy: you have more space; Black is solid but cramped.", play: "Stack the e-file, develop Bf1–c2 toward the kingside, and look for Bxc6 then Nd5 to seize the light squares.", break: "d5, clamping Black and gaining lasting space.", watch: "Don't allow a comfortable ...exd4 freeing trade — keep the central tension on your terms." }, children: [] }
                            ] }
                          ] }
                        ] }
                      ] }
                    ] }
                  ] }
                ] },

                /* ====== Suboptimal try — engine-verified natural mistake to punish ====== */

                /* 3...f6?! — the classic club move "over-defending e5". It blocks the g8-knight's
                   best square, weakens the king and the a2–g8 diagonal, and develops nothing
                   (engine: White ≈ +1.0) */
                { san: "f6", name: "Suboptimal: 3...f6", children: [
                  { san: "d4", idea: "Punish the passive ...f6 by hitting the centre at once — Black has spent a move weakening his own king instead of developing.", children: [
                    { san: "exd4", children: [
                      { san: "Nxd4", idea: "Recapture and centralise; with ...f6 played, Black's position is loose and behind.", children: [
                        { san: "Nxd4", children: [
                          { san: "Qxd4", idea: "Your queen dominates the centre and can't be chased, Black is undeveloped and his king is airy after ...f6. A clear, comfortable edge. (Stockfish: about +1.0.)", evalCp: 105, children: [] }
                        ] }
                      ] }
                    ] }
                  ] }
                ] },

                /* 3...d5?! — the Spanish Countergambit. Black strikes the centre but just
                   drops the e5-pawn; with the c6-knight loose and the king stuck in the
                   middle, White rounds up the material with a big lead (engine: White ≈ +2.0).
                   Real opponents played this in your games. */
                { san: "d5", name: "Suboptimal: 3...d5", children: [
                  { san: "Nxe5", idea: "Just take it — ...d5 hangs the e5-pawn, and the knight lands powerfully in Black's half while the c6-knight is loose.", children: [
                    { san: "Qd6", children: [
                      { san: "d4", idea: "Support the strong e5-knight with the pawn instead of retreating; you keep the centre and a big lead in development.", children: [
                        { san: "dxe4", children: [
                          { san: "Nc3", idea: "Develop and round up the loose e4-pawn next with Nxe4 — a dominant knight on e5, a big development lead, and Black's queen and king both exposed. (Stockfish: about +2.0.)", evalCp: 197, children: [] }
                        ] }
                      ] }
                    ] }
                  ] }
                ] }

              ] }
            ] }
          ] }
        ] }
      ] }
    ]
  },

  accelerated_dragon: {
    id: "accelerated_dragon",
    name: "Accelerated Dragon",
    userColor: "b",
    startFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    tree: [
      { san: "e4", children: [
        { san: "c5", idea: "The Sicilian — unbalance the game and play for a win as Black.", children: [
          { san: "Nf3", children: [
            { san: "Nc6", idea: "Develop and hit d4; the accelerated move order keeps the ...d5 break in reserve.", children: [
              { san: "d4", children: [
                { san: "cxd4", idea: "Open the c-file for your counterplay.", children: [
                  { san: "Nxd4", children: [
                    { san: "g6", idea: "The Accelerated Dragon — fianchetto fast and aim to free the game with ...d5 in one move.", children: [

                      /* ===== Maróczy Bind (PRIORITY line): 5.c4 ===== */
                      { san: "c4", name: "Maróczy Bind", children: [
                        { san: "Nf6", idea: "Hit e4 and provoke Nc3; in the Bind you'll trade a knight to ease the cramp.", children: [
                          { san: "Nc3", children: [
                            { san: "d6", idea: "Cover c5/e5 and prepare ...Nxd4 with the ...Be6/...Qa5 plan.", children: [
                              { san: "Be2", children: [
                                { san: "Nxd4", idea: "Trade a pair of knights — the standard way to relieve the cramped Maróczy.", children: [
                                  { san: "Qxd4", children: [
                                    { san: "Bg7", idea: "Complete the fianchetto; your f6-knight blocks the long diagonal, so the queen can't be hit yet.", children: [
                                      { san: "Be3", children: [
                                        { san: "O-O", idea: "Castle, then aim for ...Be6 and pressure against the bind.", children: [
                                          { san: "Qd2", children: [
                                            { san: "Be6", idea: "Eye c4; next ...Qa5 and ...Rfc8 pressure the bind, aiming for ...b5 or ...Nd7–c5.", plan: { structure: "Maróczy Bind: White's c4+e4 cramp you; you've traded a knight to ease it, and the bishop pair is your long-term trump.", play: "Pressure the bind with ...Qa5 and ...Rfc8 on c4/c3, then break with ...a6 and ...b5, or reroute ...Nd7–c5. Trade pieces to relieve the cramp.", break: "...b5 (after ...a6/...Rfc8), or ...d5 if White ever loosens.", watch: "Don't sit passively — with no break the bind just squeezes you; keep White busy defending c4." }, children: [] }
                                          ] }
                                        ] }
                                      ] }
                                    ] }
                                  ] }
                                ] }
                              ] }
                            ] }
                          ] }
                        ] }
                      ] },

                      /* ===== Open, no bind: 5.Nc3 ===== */
                      { san: "Nc3", name: "Open, 5.Nc3", children: [
                        { san: "Bg7", idea: "Fianchetto; with no c4 clamp you can later strike with ...d5.", children: [
                          { san: "Be3", children: [
                            { san: "Nf6", idea: "Develop and hit e4, making White commit.", children: [
                              { san: "Bc4", children: [
                                { san: "Qa5", idea: "Pressure c3 and discourage White's Qd2/O-O-O attack — the key accelerated finesse.", children: [
                                  { san: "O-O", children: [
                                    { san: "O-O", idea: "Castle; with White committed to short castling, there's no pawn storm to fear.", children: [
                                      { san: "Bb3", children: [
                                        { san: "d6", idea: "Solidify, then play ...Bd7, ...Rfc8 and ...a6/...b5 for queenside play.", plan: { structure: "Open Dragon, no bind: both sides castled short, so there's no opposite-side pawn storm to fear.", play: "Play ...Bd7, ...Rfc8 and ...a6/...b5 for a queenside attack; your g7-bishop and the c-file are the weapons (...Qa5 already curbs White's Qd2/0-0-0).", break: "...b5–b4 against the white king, or ...d5 if White's centre loosens.", watch: "Watch White's Nd5 jumps and Bxf6 trying to trade your defender — recapture sensibly and keep the g7-bishop." }, children: [] }
                                      ] }
                                    ] }
                                  ] }
                                ] }
                              ] }
                            ] }
                          ] }
                        ] }
                      ] },

                      /* ===== Exchange: 5.Nxc6 ===== */
                      { san: "Nxc6", name: "Exchange, 5.Nxc6", children: [
                        { san: "bxc6", idea: "Recapture toward the center; you get the bishop pair and a broad pawn front.", children: [
                          { san: "Bd3", children: [
                            { san: "Bg7", idea: "Fianchetto onto the long diagonal; ...d5 and ...O-O give easy, active play.", children: [
                              { san: "O-O", children: [
                                { san: "Nf6", idea: "Develop and prepare ...O-O and the freeing ...d5 break.", plan: { structure: "Exchange Dragon: you have the bishop pair and a broad pawn front; White hopes your doubled c-pawns tell.", play: "Castle, then play ...d5 to free the centre and open lines for the bishops; ...Qc7/...Rb8 leans on b2 and the queenside.", break: "...d5 — the freeing break that activates your bishops and centre.", watch: "Get ...d5 in before White clamps with c4/Nc3; the bishop pair needs open lines." }, children: [] }
                              ] }
                            ] }
                          ] },

                          /* ====== Suboptimal try — engine-verified natural mistake to punish ====== */
                          /* 6.e5?! — a premature space-grab. With no Black knight on f6 to chase, the
                             pawn just overextends and hangs to a check (engine: Black ≈ +1.4) */
                          { san: "e5", name: "Suboptimal: 6.e5", children: [
                            { san: "Qa5+", idea: "Before developing, check! ...Qa5+ hits the loose e5-pawn along the 5th rank and forces White to block the check.", children: [
                              { san: "Nd2", children: [
                                { san: "Qxe5+", idea: "Take the overextended pawn with check — a clean extra pawn, the bishop pair and a free game while White is undeveloped. (Stockfish: about +1.4.)", evalCp: 145, children: [] }
                              ] }
                            ] }
                          ] }
                        ] }
                      ] },

                      /* ===== Open, 5.Be3 (transposes to the 5.Nc3 main line) ===== */
                      /* 40% of your Dragon opponents play 5.Be3; it usually just transposes.
                         Engine-built past your own games via Stockfish (≈ a normal Dragon). */
                      { san: "Be3", name: "Open, 5.Be3", children: [
                        { san: "Nf6", idea: "Develop and hit e4, making White commit — this usually transposes straight into the 5.Nc3 main lines.", children: [
                          { san: "Nc3", children: [
                            { san: "Bg7", idea: "Complete the fianchetto; you've transposed into the main Open Dragon.", children: [
                              { san: "Bc4", children: [
                                { san: "Qa5", idea: "Pressure c3 and discourage White's Qd2/0-0-0 attack — the key accelerated finesse.", plan: { structure: "Open Dragon, no bind (via 5.Be3): both sides head for short castling, so there's no opposite-side pawn storm to fear.", play: "Castle, then ...d6, ...Bd7, ...Rfc8 and ...a6/...b5 for a queenside attack; your g7-bishop and the c-file are the weapons (...Qa5 already curbs White's Qd2/0-0-0).", break: "...b5-b4 against the white king, or ...d5 if White's centre loosens.", watch: "Watch White's Nd5 jumps and Bxf6 trying to trade your defender — recapture sensibly and keep the g7-bishop." }, children: [] }
                              ] }
                            ] }
                          ] }
                        ] }
                      ] }

                    ] }
                  ] }
                ] }
              ] }
            ] }
          ] }
        ] }
      ] }
    ]
  },

  kings_indian: {
    id: "kings_indian",
    name: "King's Indian Defense",
    userColor: "b",
    startFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    tree: [
      { san: "d4", children: [
        { san: "Nf6", idea: "Control e4 and stay flexible — the King's Indian invites White to overextend.", children: [
          { san: "c4", children: [
            { san: "g6", idea: "Prepare the fianchetto; the g7-bishop will pressure White's center from afar.", children: [

              /* ===== 3.Nc3: the e4 systems ===== */
              { san: "Nc3", children: [
                { san: "Bg7", idea: "Fianchetto the bishop; you'll castle and then break with ...e5 or ...c5.", children: [
                  { san: "e4", children: [
                    { san: "d6", idea: "Restrain e5 and prepare ...O-O and ...e5 — the classic KID structure.", children: [

                      /* Classical: 5.Nf3 */
                      { san: "Nf3", name: "Classical", children: [
                        { san: "O-O", idea: "Castle first, then challenge the center with ...e5.", children: [
                          { san: "Be2", children: [
                            { san: "e5", idea: "The thematic break; if White closes with d5 you get a kingside attack.", children: [
                              { san: "O-O", children: [
                                { san: "Nc6", idea: "Pile on d4 to provoke d5, so the knight reroutes for the ...f5 push.", children: [
                                  { san: "d5", children: [
                                    { san: "Ne7", idea: "Reroute the knight; next ...Ne8/...Nd7 and ...f5 storm the kingside.", plan: { structure: "Classical KID, closed centre: White attacks on the queenside, you attack on the kingside — it's a race.", play: "Reroute ...Ne8 (or ...Nd7) and play ...f5, then ...f4 and ...g5–g4 storming the king; swing a rook via ...Rf6–g6/h6 if needed.", break: "...f5 — the thematic break that opens your kingside attack.", watch: "You must out-race White's c4–c5 queenside play — keep attacking, don't drift into passive defence." }, children: [] }
                                  ] }
                                ] }
                              ] }
                            ] }
                          ] }
                        ] }
                      ] },

                      /* Sämisch: 5.f3 */
                      { san: "f3", name: "Sämisch Variation", children: [
                        { san: "O-O", idea: "Castle into the Sämisch; meet the big center with ...e5 or ...c5.", children: [
                          { san: "Be3", children: [
                            { san: "e5", idea: "Strike at once — the slow f3 lets you contest the center immediately.", children: [
                              { san: "Nge2", children: [
                                { san: "c6", idea: "Prepare ...Nbd7 and ...a6/...b5 for queenside play, or ...exd4 and ...d5.", children: [
                                  { san: "Qd2", children: [
                                    { san: "Nbd7", idea: "Develop flexibly and aim for ...a6 and ...b5 to open the queenside.", plan: { structure: "Sämisch KID: White's slow f3 setup (often 0-0-0) gives you time to choose your front.", play: "Aim for ...a6 and ...b5 to open the queenside against White's king, or ...exd4 then ...d5 to hit the centre; ...c6 supports both.", break: "...b5 on the queenside, or ...d5 in the centre — choose by where White castles.", watch: "If White castles long, race with ...b5/...a5–a4; if short, don't hand him a free kingside pawn storm." }, children: [] }
                                  ] }
                                ] }
                              ] }
                            ] }
                          ] }
                        ] }
                      ] },

                      /* Four Pawns Attack: 5.f4 */
                      { san: "f4", name: "Four Pawns Attack", children: [
                        { san: "O-O", idea: "Castle, then hit the broad center before it becomes a steamroller.", children: [
                          { san: "Nf3", children: [
                            { san: "c5", idea: "The key strike — challenge d4 at once instead of letting White expand.", children: [
                              { san: "d5", children: [
                                { san: "e6", idea: "Undermine the d5-spearhead and open lines while White is uncastled.", children: [
                                  { san: "Be2", children: [
                                    { san: "exd5", idea: "Crack open the center; White's wide pawn front becomes a target.", children: [
                                      { san: "cxd5", children: [
                                        { san: "Bg4", idea: "Develop with tempo, pin the f3-knight and lean on the overextended center.", plan: { structure: "Four Pawns Attack: White's huge centre is overextended — hit it before it rolls.", play: "Pin with ...Bg4, pile up with ...Re8 and ...Nbd7, and pressure e4/d5; ...Bxf3 weakens the centre so the pawns become targets.", break: "...Re8 and pressure on e4 — turn White's big pawns into weaknesses.", watch: "Don't let White play e5 with tempo and consolidate — keep piling on the centre." }, children: [] }
                                      ] }
                                    ] }
                                  ] }
                                ] }
                              ] }
                            ] }
                          ] }
                        ] }
                      ] }

                    ] }
                  ] }
                ] }
              ] },

              /* ===== 3.Nf3: the Fianchetto ===== */
              { san: "Nf3", children: [
                { san: "Bg7", idea: "Fianchetto; against the quiet setup head for ...d6, ...Nbd7 and ...e5.", children: [
                  { san: "g3", name: "Fianchetto Variation", children: [
                    { san: "O-O", idea: "Castle; set up the classic ...d6/...Nbd7/...e5 center break.", children: [
                      { san: "Bg2", children: [
                        { san: "d6", idea: "Support the coming ...e5 and keep the long diagonal contested.", children: [
                          { san: "O-O", children: [
                            { san: "Nbd7", idea: "Develop toward e5; the knight backs the break and eyes c5/e5.", children: [
                              { san: "Nc3", children: [
                                { san: "e5", idea: "The standard break; meet d5 with ...Nc5/...a5, or take on d4 for piece play.", plan: { structure: "Fianchetto KID: a calmer, positional fight — White's g2-bishop eyes your queenside.", play: "Meet d5 with ...Nc5/...a5 for queenside play, or take ...exd4 for active pieces; rooks to e8/c8 and ...c6 to challenge the centre.", break: "...exd4 for open piece play, or ...c6 to undermine d5.", watch: "Be patient — don't throw in ...f5 when the centre is open; the g2-bishop loves open diagonals." }, children: [] }
                              ] }
                            ] }
                          ] }
                        ] }
                      ] }
                    ] }
                  ] }
                ] }
              ] }

            ] }
          ] }
        ] }
      ] }
    ]
  }
};
