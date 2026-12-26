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
    name: "Spansk",
    userColor: "w",
    startFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    tree: [
      { san: "e4", idea: "Ta sentrum og åpne linjer for løperen og dronningen.", children: [
        { san: "e5", children: [
          { san: "Nf3", idea: "Utvikle med tempo og angrip bonden på e5.", children: [
            { san: "Nc6", children: [
              { san: "Bb5", idea: "Dette er spansk: legg press på springeren som dekker e5.", children: [

                /* ============== Morphy Defence: 3...a6 ============== */
                { san: "a6", name: "Morphy-forsvaret", children: [
                  { san: "Ba4", idea: "Behold løperen på diagonalen a4–e8 i stedet for å bytte på c6.", children: [
                    { san: "Nf6", children: [
                      { san: "O-O", idea: "Roker. Bonden på e4 er forgiftet: 5...Nxe4 6.d4! river opp sentrum.", children: [

                        /* 5...Be7 — Closed Ruy */
                        { san: "Be7", name: "Lukket spansk", children: [
                          { san: "Re1", idea: "Dekk e4 og gjør klart for sentrum med c3 og d4.", children: [
                            { san: "b5", children: [
                              { san: "Bb3", idea: "Sett løperen på diagonalen a2–g8, med blikk mot f7.", children: [
                                { san: "d6", children: [
                                  { san: "c3", idea: "Bygg et stort bondesentrum. Den klassiske planen er c3 fulgt av d4.", children: [
                                    { san: "O-O", children: [
                                      { san: "h3", idea: "Stopp ...Bg4 før du spiller d4. Dette er hovedstillingen i lukket spansk.", plan: { structure: "Lukket spansk: ditt store sentrum mot svarts plass på dronningfløyen med ...b5 og ...d6.", play: "Flytt springeren Nb1–d2–f1–g3 over mot kongefløyen, og gjør klart for d4. Brikkene dine sikter mot f5 og h5.", break: "d4 i sentrum, nå som ...Bg4 er stoppet.", watch: "Svart slår tilbake med ...Na5, som jager løperen din, og ...c5. Svar med d4 og Nf1–g3." }, children: [] }
                                    ] }
                                  ] }
                                ] }
                              ] }
                            ] }
                          ] }
                        ] },

                        /* 5...Nxe4 — Open Ruy */
                        { san: "Nxe4", name: "Åpen spansk", children: [
                          { san: "d4", idea: "Åpne sentrum mens springeren på e4 står løst. Ikke ha det travelt med å vinne bonden tilbake.", children: [
                            { san: "b5", children: [
                              { san: "Bb3", idea: "Behold den sterke løperen. Presset mot f7 kommer.", children: [
                                { san: "d5", children: [
                                  { san: "dxe5", idea: "Avklar sentrum. Bonden på e5 tar plass fra svart, og d-linjen åpnes.", children: [
                                    { san: "Be6", children: [
                                      { san: "c3", idea: "Sikre sentrum og gjør klart for Nbd2, som utfordrer springeren på e4.", plan: { structure: "Åpen spansk: du har en sterk bonde på e5. Svart har en aktiv springer på e4 og en bonde på d5.", play: "Spill Nbd2 for å utfordre springeren på e4. Løperen på b3 ser mot d5 og f7, og a4 åpner dronningfløyen.", break: "f3 for å utfordre springeren på e4, eller a4 mot ...b5.", watch: "Springeren på e4 står godt. Ha respekt for ...Bc5 og ...f5 før du prøver å vinne den." }, children: [] }
                                    ] }
                                  ] }
                                ] }
                              ] }
                            ] },

                            /* 6...exd4?! — the greedy pawn-grab. Black snatches the centre pawn while
                               still uncastled; the open e-file with the king on e8 is fatal to the
                               whole idea (engine: White ≈ +1.3) */
                            { san: "exd4", name: "Straff 6...exd4", children: [
                              { san: "Re1", idea: "Svart tok bonden, men kongen står igjen på e8. Re1 binder springeren på e4 i den åpne e-linjen, så svart må dekke med ...d5.", children: [
                                { san: "d5", children: [
                                  { san: "Nxd4", idea: "Ta bonden rolig tilbake. Du har rokert og ligger foran i utvikling, og springeren på e4 er fortsatt et mål. En klar og behagelig fordel. (Stockfish: ca. +1,3.)", evalCp: 132, children: [] }
                                ] }
                              ] }
                            ] }
                          ] }
                        ] },

                        /* 5...Bc5?! — the bishop looks active but it's a target. White builds
                           the c3/d4 centre, hits the bishop, and ends with a clear space edge
                           (engine: White ≈ +1.4). Played by real opponents in your games. */
                        { san: "Bc5", name: "Straff 5...Bc5", children: [
                          { san: "c3", idea: "Gjør klart for d4. Løperen på c5 står utsatt, så ta sentrum og jag den.", children: [
                            { san: "d6", children: [
                              { san: "d4", idea: "Slå til i sentrum. Bonden på d4 angriper løperen på c5 og tar plass.", children: [
                                { san: "exd4", children: [
                                  { san: "cxd4", idea: "Slå tilbake mot sentrum. Bonden på d4 angriper løperen, og du har et sterkt sentrum med e4 og d4, mer plass og forsprang i utvikling. (Stockfish: ca. +1,4.)", evalCp: 139, children: [] }
                                ] }
                              ] }
                            ] }
                          ] }
                        ] },

                        /* 5...d5?! — strikes the centre but simply drops the e5-pawn. White
                           grabs it and, with Black's king stuck in the middle, keeps winning
                           material and time (engine: White ≈ +2.4). From your real games. */
                        { san: "d5", name: "Straff 5...d5", children: [
                          { san: "Nxe5", idea: "Ta den gratis bonden. Etter ...d5 er springeren på c6 bundet, så e5 står udekket, og springeren din kommer dypt inn i svarts stilling.", children: [
                            { san: "Bd7", children: [
                              { san: "Nxd7", idea: "Slå løperen mens svarts konge fortsatt står i sentrum. Du beholder merbonden og initiativet.", children: [
                                { san: "Qxd7", children: [
                                  { san: "e5", idea: "Jag springeren på f6 og ta grep om sentrum. Du er en sunn bonde opp, har løperparet og ligger foran i utvikling. (Stockfish: ca. +2,4.)", evalCp: 243, children: [] }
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
                    { san: "b5", name: "Arkhangelsk-oppsett", children: [
                      { san: "Bb3", idea: "Trekk tilbake til b3 på diagonalen a2–g8, med blikk mot f7. Svarts tidlige ...b5 har svekket dronningfløyen.", children: [
                        { san: "Bb7", children: [
                          { san: "O-O", idea: "Roker. Løperen på b7 sikter mot e4 bak springeren på c6, så du støtter e4 med d3.", children: [
                            { san: "Nf6", children: [
                              { san: "d3", idea: "Dekk e4 i ro og mak og gjør klart for Nbd2, Re1, c3 og d4. Et solid oppsett mot tidlig ...b5 og ...Bb7.", plan: { structure: "Arkhangelsk-oppsett: svart har spilt tidlig ...b5 og ...Bb7, og løperen sikter mot e4 bak springeren på c6.", play: "Dekk e4 med d3, utvikle Nbd2 og Re1, legg til c3 og a3, og utvid med d4 når alt er på plass.", break: "d4 i sentrum når du er klar. Spill a3 først hvis svart prøver ...b4.", watch: "Se opp for ...Na5 mot løperen på b3 og ideer med ...Nd4 og ...Bc5. Hold e4 solid." }, children: [] }
                            ] }
                          ] }
                        ] }
                      ] }
                    ] }
                  ] }
                ] },

                /* ============== Berlin Defence: 3...Nf6 ============== */
                { san: "Nf6", name: "Berlinerforsvaret", children: [
                  { san: "O-O", idea: "Hovedvarianten. Du tilbyr bonden på e4. Tar svart den, ender det ofte i et litt passivt sluttspill for svart.", children: [
                    { san: "Nxe4", children: [
                      { san: "d4", idea: "Slå til i sentrum med en gang, før svart får samlet seg.", children: [
                        { san: "Nd6", children: [
                          { san: "Bxc6", idea: "Ødelegg bondestrukturen til svart og styr mot Berlin-sluttspillet.", children: [
                            { san: "dxc6", children: [
                              { san: "dxe5", idea: "Ta plass. Springeren på d6 står klønete, og bonden på e5 klemmer svart.", children: [
                                { san: "Nf5", children: [
                                  { san: "Qxd8+", idea: "Bytt dronninger. Dette er Berlin-sluttspillet, der bondestrukturen din veier opp for svarts løperpar.", children: [
                                    { san: "Kxd8", children: [
                                      { san: "Nc3", idea: "Utvikle og støtt deg på bondeflertallet på kongefløyen.", plan: { structure: "Berlin-sluttspillet: dronningene er borte. Du har fire bønder mot tre på kongefløyen. Svart har løperparet, men dobbeltbonde på c-linjen.", play: "Spill h3, Be3 eller Bf4 og Rd1, før kongen til e2, hold løperne nede og rull fram bøndene på kongefløyen.", break: "f4–f5 (eller e6) for å gjøre flertallet til en fribonde.", watch: "Ikke la løperne til svart våkne med ...Bf5 eller ...Bg4. Blir de aktive, begynner løperparet å bite." }, children: [] }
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
                    { san: "d5", name: "Straff 4...d5", children: [
                      { san: "Nxe5", idea: "Ta bonden. Etter ...d5 er springeren på c6 bundet, så e5 står udekket, og springeren din står sterkt på svarts halvdel.", children: [
                        { san: "Bd7", children: [
                          { san: "Nxd7", idea: "Ta løperen også. Svart slår tilbake, men du har vunnet en ren bonde, har løperparet og ligger foran i utvikling. (Stockfish: ca. +2,7.)", evalCp: 269, children: [] }
                        ] }
                      ] }
                    ] }
                  ] }
                ] },

                /* ============== Classical (Cordel) Defence: 3...Bc5 ============== */
                { san: "Bc5", name: "Klassisk forsvar", children: [
                  { san: "c3", idea: "Gjør klart for d4, som angriper løperen og tar sentrum.", children: [
                    { san: "Nf6", children: [
                      { san: "O-O", idea: "Få kongen i sikkerhet før stillingen åpnes.", children: [
                        { san: "O-O", children: [
                          { san: "d4", idea: "Slå til i sentrum og jag løperen på c5.", children: [
                            { san: "Bb6", children: [
                              { san: "Re1", idea: "Gi e4 ekstra dekning og samle kraft på e-linjen.", plan: { structure: "Klassisk spansk: du har bygget sentrum med c3 og d4. Svarts løper står på b6.", play: "Utvikle Nbd2 og Bc2, behold det sterke sentrumet og press e5 langs e-linjen. Flytt så springeren Nf1–g3 mot kongefløyen.", break: "d5 for å ta plass, eller hold d4 og press på e5.", watch: "Løperen på b6 ser mot f2. Se opp for taktikk med ...Ng4 før du har samlet deg." }, children: [] }
                            ] }
                          ] }
                        ] }
                      ] }
                    ] }
                  ] }
                ] },

                /* ============== Steinitz Defence: 3...d6 ============== */
                { san: "d6", name: "Steinitz-forsvaret", children: [
                  { san: "d4", idea: "Utfordre sentrum med en gang. Svarts oppsett er passivt.", children: [
                    { san: "Bd7", children: [
                      { san: "Nc3", idea: "Utvikle og behold de sterke bøndene på d4 og e4.", children: [
                        { san: "Nf6", children: [
                          { san: "O-O", idea: "Roker før du avklarer spenningen i sentrum.", children: [
                            { san: "Be7", children: [
                              { san: "Re1", idea: "Samle kraft på e-linjen. Ideer med Bxc6 og d5 ligger i luften.", plan: { structure: "Steinitz: du har mer plass. Svart står solid, men trangt.", play: "Bruk e-linjen, trekk løperen til f1 eller bytt med Bxc6, og se etter Nd5 for å ta kontroll over sentrum.", break: "d5, som klemmer svart og gir deg varig plass.", watch: "Ikke gi svart et behagelig, frigjørende bytte med ...exd4. Behold spenningen i sentrum på dine premisser." }, children: [] }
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
                { san: "f6", name: "Straff 3...f6", children: [
                  { san: "d4", idea: "Straff det passive ...f6 ved å slå til i sentrum med en gang. Svart har brukt et trekk på å svekke sin egen konge i stedet for å utvikle.", children: [
                    { san: "exd4", children: [
                      { san: "Nxd4", idea: "Slå tilbake og sentraliser. Etter ...f6 er svarts stilling løs, og svart ligger etter i utvikling.", children: [
                        { san: "Nxd4", children: [
                          { san: "Qxd4", idea: "Dronningen din dominerer sentrum og er ikke lett å jage. Svart er uutviklet, og kongen står luftig etter ...f6. En klar og behagelig fordel. (Stockfish: ca. +1,0.)", evalCp: 105, children: [] }
                        ] }
                      ] }
                    ] }
                  ] }
                ] },

                /* 3...d5?! — the Spanish Countergambit. Black strikes the centre but just
                   drops the e5-pawn; with the c6-knight loose and the king stuck in the
                   middle, White rounds up the material with a big lead (engine: White ≈ +2.0).
                   Real opponents played this in your games. */
                { san: "d5", name: "Straff 3...d5", children: [
                  { san: "Nxe5", idea: "Bare ta den. Etter ...d5 er springeren på c6 bundet, så e5 står udekket, og springeren din lander sterkt på svarts halvdel.", children: [
                    { san: "Qd6", children: [
                      { san: "d4", idea: "Støtt den sterke springeren på e5 med bonden i stedet for å trekke den. Du beholder sentrum og ligger foran i utvikling.", children: [
                        { san: "dxe4", children: [
                          { san: "Nc3", idea: "Utvikle, og hent den løse bonden på e4 med Nxe4 neste gang. Du har en sterk springer på e5, og svarts dronning og konge står utsatt. (Stockfish: ca. +2,0.)", evalCp: 197, children: [] }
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
    name: "Akselerert drage",
    userColor: "b",
    startFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    tree: [
      { san: "e4", children: [
        { san: "c5", idea: "Siciliansk. Skap ubalanse og spill for seier med svart.", children: [
          { san: "Nf3", children: [
            { san: "Nc6", idea: "Utvikle og press d4. Denne trekkrekkefølgen holder bruddet ...d5 i reserve.", children: [
              { san: "d4", children: [
                { san: "cxd4", idea: "Åpne c-linjen for motspillet ditt.", children: [
                  { san: "Nxd4", children: [
                    { san: "g6", idea: "Akselerert drage: gjør klart for løperen på g7 raskt, og sikt på å frigjøre deg med ...d5 i ett trekk.", children: [

                      /* ===== Maróczy Bind (PRIORITY line): 5.c4 ===== */
                      { san: "c4", name: "Maróczy-bindingen", children: [
                        { san: "Nf6", idea: "Angrip e4 og fremprovoser Nc3. Mot Maróczy bytter du et par springere for å få bedre plass.", children: [
                          { san: "Nc3", children: [
                            { san: "d6", idea: "Dekk c5 og e5, og gjør klart for ...Nxd4 med planen ...Be6 og ...Qa5.", children: [
                              { san: "Be2", children: [
                                { san: "Nxd4", idea: "Bytt et par springere. Det er standardmåten å få luft på mot Maróczy.", children: [
                                  { san: "Qxd4", children: [
                                    { san: "Bg7", idea: "Sett løperen på den lange diagonalen. Springeren på f6 stenger, så dronningen kan ikke angripes ennå.", children: [
                                      { san: "Be3", children: [
                                        { san: "O-O", idea: "Roker, og sikt deretter på ...Be6 og press mot bindingen.", children: [
                                          { san: "Qd2", children: [
                                            { san: "Be6", idea: "Sikt på c4. Neste er ...Qa5 og ...Rfc8, som legger press før ...b5 eller ...Nd7–c5.", plan: { structure: "Maróczy: hvits bønder på c4 og e4 tar plassen din. Du har byttet en springer for å få luft, og løperen på g7 er trumfen din på sikt.", play: "Press c4 og c3 med ...Qa5 og ...Rfc8. Bryt så med ...a6 og ...b5, eller flytt springeren ...Nd7–c5. Bytt brikker for å få luft.", break: "...b5 (etter ...a6 og ...Rfc8), eller ...d5 hvis hvit slipper taket.", watch: "Ikke bli passiv. Uten et bondebrudd blir du bare klemt. Hold hvit opptatt med å dekke c4." }, children: [] }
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
                      { san: "Nc3", name: "Åpen med 5.Nc3", children: [
                        { san: "Bg7", idea: "Løperen på den lange diagonalen. Uten bonden på c4 kan du senere slå til med ...d5.", children: [
                          { san: "Be3", children: [
                            { san: "Nf6", idea: "Utvikle og angrip e4, så hvit må bestemme seg.", children: [
                              { san: "Bc4", children: [
                                { san: "Qa5", idea: "Press c3 og gjør hvits angrep med Qd2 og 0-0-0 vanskeligere. Den viktigste finessen i den akselererte dragen.", children: [
                                  { san: "O-O", children: [
                                    { san: "O-O", idea: "Roker. Når hvit har rokert kort, er det ingen bondestorm å frykte.", children: [
                                      { san: "Bb3", children: [
                                        { san: "d6", idea: "Gjør stillingen solid. Spill så ...Bd7, ...Rfc8 og ...a6 med ...b5 på dronningfløyen.", plan: { structure: "Åpen drage uten binding: begge har rokert kort, så det er ingen bondestorm å frykte.", play: "Spill ...Bd7, ...Rfc8 og ...a6 med ...b5 for angrep på dronningfløyen. Løperen på g7 og c-linjen er våpnene dine.", break: "...b5–b4 mot springeren på c3, eller ...d5 hvis hvits sentrum løsner.", watch: "Pass på når hvit hopper til d5 eller bytter på f6 for å fjerne forsvareren din. Behold løperen på g7." }, children: [] }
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
                      { san: "Nxc6", name: "Avbytte med 5.Nxc6", children: [
                        { san: "bxc6", idea: "Slå tilbake mot sentrum. Du får åpen b-linje og en bred bondefront.", children: [
                          { san: "Bd3", children: [
                            { san: "Bg7", idea: "Løperen på den lange diagonalen. Med ...d5 og ...0-0 får du lett og aktivt spill.", children: [
                              { san: "O-O", children: [
                                { san: "Nf6", idea: "Utvikle, og gjør klart for ...0-0 og det frigjørende bruddet ...d5.", plan: { structure: "Avbyttedrage: du har åpen b-linje og en bred bondefront. Hvit håper at a-bonden din blir svak.", play: "Roker, og spill ...d5 for å frigjøre sentrum og åpne linjer for løperne. ...Qc7 og ...Rb8 legger press på b2.", break: "...d5, det frigjørende bruddet som vekker løperne og sentrum.", watch: "Få inn ...d5 før hvit låser med c4 og Nc3. Løperne dine trenger åpne linjer." }, children: [] }
                              ] }
                            ] }
                          ] },

                          /* ====== Suboptimal try — engine-verified natural mistake to punish ====== */
                          /* 6.e5?! — a premature space-grab. With no Black knight on f6 to chase, the
                             pawn just overextends and hangs to a check (engine: Black ≈ +1.4) */
                          { san: "e5", name: "Straff 6.e5", children: [
                            { san: "Qa5+", idea: "Sjakk før du utvikler! ...Qa5+ angriper den løse bonden på e5 langs femte rad og tvinger hvit til å dekke sjakken.", children: [
                              { san: "Nd2", children: [
                                { san: "Qxe5+", idea: "Ta den fremrykkede bonden med sjakk. Du har en ren merbonde og fritt spill mens hvit er uutviklet. (Stockfish: ca. +1,4.)", evalCp: 145, children: [] }
                              ] }
                            ] }
                          ] }
                        ] }
                      ] },

                      /* ===== Open, 5.Be3 (transposes to the 5.Nc3 main line) ===== */
                      /* 40% of your Dragon opponents play 5.Be3; it usually just transposes.
                         Engine-built past your own games via Stockfish (≈ a normal Dragon). */
                      { san: "Be3", name: "Åpen med 5.Be3", children: [
                        { san: "Nf6", idea: "Utvikle og angrip e4, så hvit må bestemme seg. Det går som regel rett over i hovedvariantene med 5.Nc3.", children: [
                          { san: "Nc3", children: [
                            { san: "Bg7", idea: "Sett løperen på den lange diagonalen. Du er nå i hovedvarianten av åpen drage.", children: [
                              { san: "Bc4", children: [
                                { san: "Qa5", idea: "Press c3 og gjør hvits angrep med Qd2 og 0-0-0 vanskeligere. Den viktigste finessen i den akselererte dragen.", plan: { structure: "Åpen drage uten binding (via 5.Be3): begge går mot kort rokade, så det er ingen bondestorm å frykte.", play: "Roker, og spill så ...d6, ...Bd7, ...Rfc8 og ...a6 med ...b5 for angrep på dronningfløyen. Løperen på g7 og c-linjen er våpnene dine.", break: "...b5–b4 mot springeren på c3, eller ...d5 hvis hvits sentrum løsner.", watch: "Pass på når hvit hopper til d5 eller bytter på f6 for å fjerne forsvareren din. Behold løperen på g7." }, children: [] }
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
    name: "Kongeindisk",
    userColor: "b",
    startFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    tree: [
      { san: "d4", children: [
        { san: "Nf6", idea: "Kontroller e4 og vær fleksibel. Kongeindisk frister hvit til å strekke seg for langt.", children: [
          { san: "c4", children: [
            { san: "g6", idea: "Gjør plass til løperen på g7. Den skal presse hvits sentrum på avstand.", children: [

              /* ===== 3.Nc3: the e4 systems ===== */
              { san: "Nc3", children: [
                { san: "Bg7", idea: "Løperen på plass. Du rokerer, og bryter så med ...e5 eller ...c5.", children: [
                  { san: "e4", children: [
                    { san: "d6", idea: "Hold igjen e5 og gjør klart for ...0-0 og ...e5, det klassiske kongeindiske oppsettet.", children: [

                      /* Classical: 5.Nf3 */
                      { san: "Nf3", name: "Klassisk", children: [
                        { san: "O-O", idea: "Roker først, og utfordre så sentrum med ...e5.", children: [
                          { san: "Be2", children: [
                            { san: "e5", idea: "Det typiske bruddet. Lukker hvit med d5, får du angrep på kongefløyen.", children: [
                              { san: "O-O", children: [
                                { san: "Nc6", idea: "Legg press på d4 for å fremprovosere d5. Da flytter springeren seg og støtter ...f5.", children: [
                                  { san: "d5", children: [
                                    { san: "Ne7", idea: "Flytt springeren. Neste er ...Ne8 eller ...Nd7, og så storm på kongefløyen med ...f5.", plan: { structure: "Klassisk kongeindisk med lukket sentrum: hvit angriper på dronningfløyen, du på kongefløyen. Det er et kappløp.", play: "Flytt springeren med ...Ne8 eller ...Nd7 og spill ...f5. Så kommer ...f4 og ...g5–g4 mot kongen. Sving tårnet over via f6 ved behov.", break: "...f5, det typiske bruddet som åpner angrepet ditt på kongefløyen.", watch: "Du må være raskere enn hvits c4–c5 på dronningfløyen. Fortsett å angripe, og ikke gli over i passivt forsvar." }, children: [] }
                                  ] }
                                ] }
                              ] }
                            ] }
                          ] }
                        ] }
                      ] },

                      /* Sämisch: 5.f3 */
                      { san: "f3", name: "Sämisch-varianten", children: [
                        { san: "O-O", idea: "Roker, og møt det store sentrumet med ...e5 eller ...c5.", children: [
                          { san: "Be3", children: [
                            { san: "e5", idea: "Slå til med en gang. Det langsomme f3 lar deg utfordre sentrum nå.", children: [
                              { san: "Nge2", children: [
                                { san: "c6", idea: "Gjør klart for ...Nbd7 og ...a6 med ...b5 på dronningfløyen, eller ...exd4 og ...d5.", children: [
                                  { san: "Qd2", children: [
                                    { san: "Nbd7", idea: "Utvikle fleksibelt, og sikt på ...a6 og ...b5 for å åpne dronningfløyen.", plan: { structure: "Sämisch: hvits langsomme oppsett med f3, ofte med 0-0-0, gir deg tid til å velge hvor du vil slå til.", play: "Sikt på ...a6 og ...b5 for å åpne dronningfløyen mot hvits konge, eller ...exd4 og så ...d5 mot sentrum. ...c6 støtter begge deler.", break: "...b5 på dronningfløyen eller ...d5 i sentrum. Velg ut fra hvor hvit rokerer.", watch: "Rokerer hvit langt, løper du om kapp med ...b5 og ...a5–a4. Rokerer hvit kort, må du ikke gi bort en gratis bondestorm på kongefløyen." }, children: [] }
                                  ] }
                                ] }
                              ] }
                            ] }
                          ] }
                        ] }
                      ] },

                      /* Four Pawns Attack: 5.f4 */
                      { san: "f4", name: "Firebondeangrepet", children: [
                        { san: "O-O", idea: "Roker, og slå så mot det brede sentrumet før det begynner å rulle.", children: [
                          { san: "Nf3", children: [
                            { san: "c5", idea: "Nøkkeltrekket. Utfordre d4 med en gang i stedet for å la hvit utvide.", children: [
                              { san: "d5", children: [
                                { san: "e6", idea: "Undergrav bonden på d5 og åpne linjer mens hvit ikke har rokert.", children: [
                                  { san: "Be2", children: [
                                    { san: "exd5", idea: "Åpne sentrum. Hvits brede bondefront blir et mål.", children: [
                                      { san: "cxd5", children: [
                                        { san: "Bg4", idea: "Utvikle og press springeren på f3, som holder det overstrakte sentrumet sammen.", plan: { structure: "Firebondeangrepet: hvits enorme sentrum er strukket for langt. Slå til før det ruller.", play: "Press f3 med ...Bg4, legg på med ...Re8 og ...Nbd7, og angrip e4 og d5. Etter ...Bxf3 mister sentrum en viktig støtte.", break: "...Re8 og press mot e4. Gjør hvits store bønder til svakheter.", watch: "Ikke la hvit få spille e5 med tempo og samle seg. Fortsett å presse sentrum." }, children: [] }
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
                { san: "Bg7", idea: "Løperen på plass. Mot det rolige oppsettet går du for ...d6, ...Nbd7 og ...e5.", children: [
                  { san: "g3", name: "Fianchetto-varianten", children: [
                    { san: "O-O", idea: "Roker, og bygg det klassiske oppsettet ...d6, ...Nbd7 og ...e5.", children: [
                      { san: "Bg2", children: [
                        { san: "d6", idea: "Støtt det kommende ...e5 og kjemp om den lange diagonalen.", children: [
                          { san: "O-O", children: [
                            { san: "Nbd7", idea: "Utvikle mot e5. Springeren støtter bruddet og ser mot c5 og e5.", children: [
                              { san: "Nc3", children: [
                                { san: "e5", idea: "Standardbruddet. Møt d5 med ...Nc5 og ...a5, eller slå på d4 og få aktive brikker.", plan: { structure: "Fianchetto-varianten: en roligere kamp, der hvits løper på g2 ser mot dronningfløyen din.", play: "Møt d5 med ...Nc5 og ...a5 for spill på dronningfløyen, eller slå ...exd4 og få aktive brikker. Senere utfordrer ...c6 sentrum.", break: "...exd4 for åpent brikkespill, eller ...c6 for å undergrave d5.", watch: "Vær tålmodig. Ikke kast inn ...f5 når sentrum er åpent, for løperen på g2 elsker åpne diagonaler." }, children: [] }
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
