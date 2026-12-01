# Sharpline code map (Dec 1 2026, written before the review fixes)

Static PWA on GitHub Pages. Most of the NBA app is the inline script in `index.html`, which starts around line 1085. Line numbers below are from before the fixes.

## Data fetching
| What | Where |
|---|---|
| ESPN scoreboard, odds, prop bets (DraftKings via ESPN core API), rosters, game logs, box scores | `live.js` (`SharpLive.*`: `scoreboard`, `propBets`, `rosterIds`, `gamelog`, `summary`) |
| Startup board | `data.json` (researched board, `BOARD`, `TOP`, `SNAP`), loaded in `boot()` / `applyData()` in `index.html` |
| Refresh loop | `refreshAll()`, `mapEvents()`, `applyLiveOdds()`, `applyInjuries()`, `loadProps()`, `loadRosters()`, `loadLogs()` in `index.html` |
| Builds the prop list from live DraftKings rows | `buildProps()` |
| NFL | `nfl.js` (`loadStatic`, `loadProps`, `loadInj`, `getJSON`), data from `data/nfl/*.json` built by `scripts/build-nfl.mjs` |
| Server collectors (GitHub Actions) | `scripts/collect-props.mjs` → `data/props-history.json`; `scripts/snapshot-pregame.mjs` → `data/pregame/DATE.json`; `scripts/build-nba-games.mjs` → `data/nba/games.json` |

## Prop models (two existed)
1. **Client model in `index.html`**
   - `projTonight()` and `projMean()` build the averages projection.
   - `propModel()` is the market-anchored MOVE model, using `model.json` from `scripts/props-model/fit.mjs`.
   - `applyProjections()` writes `SUG[i]` (side, chance, best price, projection, why text).
   - Used by the Top List and Props tabs.
2. **Independent engine**
   - `engine.js` plus `market.js`, run server-side by `scripts/engine/daily.mjs`, which writes `data/engine/lines/latest.json`.
   - Used by the AI Lines tab (`ailines.js`) and by player profiles.

The two disagree on the same prop (the review's Hayes and Thomas examples).

## Game model
`scripts/game-model.mjs` writes `data/<sport>/gamemodel.json`, which `gamemodel.js` renders inside the Lines cards (`renderLines` in `index.html`, `nfl.js`). Team keys are ESPN abbreviations (`NY`, `GS`, `UTAH`, `WSH`). `index.html` `team()` gives a different set (`NYK`, `GSW`, `LA`...). The mismatch drops games silently.

## Grading and EV
- `rank.js`:
  - `gradeBet` gives tiers on the conservative EV.
  - `selectTop` picks the Top List.
  - `near50` is the 50/50 band.
- `index.html`:
  - `gradeOf`, `gradeFor` and `gradeNow` give the value grade.
  - `computeRel` and `relTag` give the slate grade letter (S = top 3% of the slate, whatever the EV).
  - `needFor` and `needAm` give the price needed for a grade.
  - `topItems`, `propCand` and `slateReport` build the Top List, the watch list and the coverage counts.
- `market.js`: the engine's grade, a third scheme.

## Backtests (three, inconsistent)
1. **Top List copy (`renderTop`)**: hardcoded "S +24.5% (99 bets), A +21.3% ...". These came from `scripts/props-model/review.mjs` on stale lines.
2. **Tracker "Is Sharpline accurate?" (`renderDash`, `calib`)** and `data/nba/review.json` / `grades.json` / `audit.json`:
   - built by `scripts/props-model/{review,grades,audit}.mjs`
   - scored the MOVE model, which equals DraftKings' price
   - used half-season cross-fitting, which lets future games into the fit
3. **Engine `scripts/engine/backtest.mjs`**: walk-forward. Writes `data/engine/backtest.json`, shown in AI Lines → Model.

## Tabs
| Tab | Code |
|---|---|
| Top List | `renderTop` / `topCard` / `coverageHTML` |
| AI Lines | `ailines.js` |
| Props | `renderProps`, `propRowHTML`, `propGroup` |
| Lines | `renderLines` (+ `gamemodel.js`) |
| Live | `livegame.js` (`LiveUI`) |
| Tracker | `renderTrack`, `renderDash` (+ `tracker2.js`) |
| Settings | `renderSettings` (sheet) |
| Fantasy | `fantasy.js` |
| NFL | everything in `nfl.js`; the header is `renderLiveBar` / `setWhen` in `index.html` |

## Tests
`tests/*.test.js` run under plain node. No DOM tests existed before this change.
