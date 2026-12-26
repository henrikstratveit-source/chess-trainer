# Chess Trainer

Personlig sjakktrener på norsk: åpninger, taktikk, egne feil, refleks og mesterpartier. En ren
nettside uten byggesteg. GitHub Pages viser `main` akkurat som den er, så alt som havner på `main`,
er hos brukeren neste gang appen åpnes.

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

## Når noe skal ut

- Gi `?v=` samme nye tall overalt i `index.html`, og i `V` og `CACHE` i `sw.js`. Ellers kan en telefon
  blande gamle og nye filer.
- Prøv det i mobil- og PC-størrelse, lyst og mørkt: løs en oppgave av hver type på brettet, og åpne
  siden på nytt uten nett.

## Filene

- `app.js`: skjermene og treningen. Kommentaren øverst forklarer oppgavetypene og nøklene deres.
- `board.js`: brettet. `norsk.js`: trekk, tall, datoer og faste fraser på norsk.
- `storage.js`: fremgang og repetisjon. Behold formatet, ellers går fremgangen tapt.
- `sw.js`: gjør at appen virker uten nett.
- `lines.js`: åpningsvariantene, skrevet for hånd. Trekkrekken er nøkkelen i fremgangen, så en
  variant som får endret et trekk, mister historikken sin.
- `puzzles.js`, `my-mistakes.js`, `blunder-drills.js`, `line-evals.js`, `model-games.js`: laget av
  verktøy på brukerens PC, som ikke ligger her. De engelske tekstene oversettes i `norsk.js`.
- `lib/`: sjakkregler, brikker og skrifter. Lisensene står i `lib/LICENSES`.

## Nevnt, men ikke bestilt

Spille mot Stockfish i appen, hente nye partier fra chess.com, eksport og import av fremgang.
