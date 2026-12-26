# Chess Trainer

Personlig sjakktrener på norsk: åpninger, taktikk, egne feil, refleks, mesterpartier og partier mot
Stockfish som blir gjennomgått etterpå. En ren nettside uten byggesteg. GitHub Pages viser `main`
akkurat som den er, så alt som havner på `main`, er hos brukeren neste gang appen åpnes.

Svar på norsk, kort og uten fagspråk. Spør før du setter i gang noe nytt, og før du legger noe ut.

## «Gjenopprett»

Sier brukeren «gjenopprett», vil de ha tilbake den gamle appen. Den ligger i commit `980b444`: det
engelske utseendet fra juni 2026, med én feil rettet. Ikke bruk `6a97de4`, for den blir stående på
«Loading board…» når den åpnes på nytt.

```
git fetch origin main && git switch -C gjenopprett origin/main
git rm -rq . && git checkout 980b444 -- . && git checkout origin/main -- CLAUDE.md
git commit -m "Restore the previous look"
```

Legg det ut på `main` som en vanlig ny commit. Ikke skriv om historikken, så kan det nye hentes frem
igjen like lett.

Fremgangen følger med begge veier: begge versjonene bruker `cpt_progress` i localStorage, i samme
format. `cpt_progress_backup` er en kopi fra rett før den nye versjonen ble åpnet første gang. Den
finnes bare på brukerens enhet og kan bare leses av appen selv.

Versjonen fra før partiene og Stockfish kom (norsk, nytt utseende) er commit `f826dd1`, og den fra før
søylen med +1,2 er `cc1e5d3`. Vil brukeren bare dit og ikke helt tilbake, bruk samme oppskrift med den.

## Når noe skal ut

- Gi `?v=` samme nye tall overalt i `index.html`, og i `V` og `CACHE` i `sw.js`. Ellers kan en telefon
  blande gamle og nye filer.
- Prøv det i mobil- og PC-størrelse, lyst og mørkt: løs en oppgave av hver type på brettet, spill noen
  trekk mot Stockfish, og åpne siden på nytt uten nett.
- Henting fra chess.com prøves med eksempelspilleren deres, `erik`, aldri med brukerens navn. Automatiske
  forespørsler slipper bare gjennom når de sier hva de er i User-Agent; en vanlig testnettleser stoppes.

## Filene

- `app.js`: I dag, Tren, Fremgang og treningen. Kommentaren øverst forklarer oppgavetypene og nøklene.
- `play.js`: alt under Spill: partiet, gjennomgangen, chess.com og det frie brettet. Lastes sist og
  starter appen.
- `engine.js`: Stockfish i en egen tråd. `coach.js`: det som gjør svarene til noe nyttig: nivåene,
  hvorfor et trekk er feil, gjennomgangen og nøyaktigheten. `games.js`: partiene, og hentingen fra chess.com.
- `board.js`: brettet. `norsk.js`: trekk, tall, datoer og faste fraser på norsk.
- `storage.js`: fremgang og repetisjon. Behold formatet, ellers går fremgangen tapt.
- `sw.js`: gjør at appen virker uten nett. Motoren ligger i et eget lager og hentes bare én gang; får
  den nytt filnavn, må `ENGINE` og `PARTS` endres også.
- `lines.js`: åpningsvariantene, skrevet for hånd. Trekkrekken er nøkkelen i fremgangen, så en
  variant som får endret et trekk, mister historikken sin.
- `puzzles.js`, `my-mistakes.js`, `blunder-drills.js`, `line-evals.js`, `model-games.js`: laget av
  verktøy på brukerens PC, som ikke ligger her. De engelske tekstene oversettes i `norsk.js`.
- `lib/`: sjakkregler, brikker og skrifter. Lisensene står i `lib/LICENSES`.

## Tallene

- Vurderinger vises som på chess.com, alltid sett fra hvit: +1,2 er bra for hvit, −0,8 for svart. I dataene
  er de lagret fra brukerens side. `Norsk.ev()` og `App.bar()` vil ha dem fra hvit.
- Nøyaktigheten: har chess.com regnet den ut, vises tallet deres (`acc` på partiet, kommer med hentingen).
  Ellers regner appen selv, med en formel som er tilpasset 229 partier der tallet deres er kjent. På 105 andre
  partier bommet den med 2,8 poeng i snitt, så for partier derfra står det «ca.». Mer avanserte formler og
  dypere regning ble prøvd og traff ikke bedre.

## På brukerens enhet

Alt ligger i localStorage: `cpt_progress` (fremgangen), `cpt_session` (dagens økt), `cpt_games`
(partiene med gjennomgang), `cpt_game` (partiet i gang), `cpt_prefs`, `cpt_user` (navnet på chess.com),
`cpt_play` (det frie brettet) og `trainer-theme`. «Lagre en kopi» i innstillingene tar med alle. Navnet
på chess.com skal ikke inn i filene her, for de er åpne for alle.

## Ideer som ikke er bestilt

Øve på sluttspill mot Stockfish.
