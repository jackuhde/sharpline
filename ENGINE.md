# Sharpline independent engine: audit, architecture and status (Dec 1 2026)

## 1. Audit of the app before the remodel

**Front end.** One static PWA on GitHub Pages: index.html plus plain scripts. Each file and what it does:

- `scanner.js`, `layout.js`, `betparse.js`, `ocrparse.js`, `vision.js`: screenshot scanner. Tesseract on the device; Gemini is optional, with the user's own key.
- `live.js`, `livegame.js`: ESPN scoreboard, live box scores and the live game panel.
- `profile.js`: NBA player profiles.
- `nfl.js`, `nfl-model.js`, `nfl-profile.js`: NFL.
- `tracker2.js`: tracker and parlays.
- `recs.js`, `corr.js`, `gamemodel.js`, `rank.js`: ranking math, correlation and game lines.
- `fantasy.js`: fantasy football.
- `follow.js`: followed players.
- `sync.js`: optional Supabase sign-in.

**User data.** Stored on the phone in localStorage: `sl_bets`, `sl_set`, `sl_saved`, `sl_cust`, `sl_ff`, `sl_lhist` and others. It is optionally synced to the user's own Supabase row (`supabase/setup.sql`, row-level security). The remodel does not read, migrate or change any of it.

**Server data.** GitHub Actions commit JSON files:

| Workflow | What it does |
|---|---|
| props-history | Box scores plus DraftKings opening and closing prop prices for every game (`data/props-history.json`). |
| pregame | DraftKings snapshots before tip-off (`data/pregame/`). |
| games | Team game model. |
| dvp | Defense vs position. |
| nfl | NFL data, every 3 hours. |

**APIs.** All free and keyless: ESPN site, core and fantasy APIs (scoreboard, summary, props, injuries, game logs, news).

**Previous NBA prop method.** `scripts/props-model/fit.mjs` uses the DraftKings no-vig price as its main input and adjusts it with player features. Its predictions come out close to the market.

## 2. New architecture

```
props-history.json ──buildGames() strips every line/price──► engine.js (independent)
                                                              Model A history · B matchup · C opportunity · D boosted · F ensemble
                                                              minutes-mixture negative binomial distributions, Monte Carlo joint
                                                                         │ AI lines (fair line, chances, fair odds, confidence)
DraftKings snapshot ───────────────────────────────────────► market.js (separate): no-vig, AI chance at the book's line,
                                                              validated blend weight k, EV with vig, grade S-F
```

**Independence is enforced in code.** The engine only ever receives `buildGames()` output. `tests/engine.test.js` scrambles every spread, total and prop price and checks that the projections and fitted models stay identical, byte for byte.

**Walk-forward everywhere.** Each player-game is projected only from earlier dates. Model D, the ensemble weights, the dispersion and the blend weight k for a week are all fitted on earlier weeks only.

**Distributions.**
- Minutes uncertainty uses a player-specific normal spread, integrated with 7-point Gauss-Hermite quadrature.
- Given minutes, each stat is negative binomial, fitted out of sample.
- Combos get their own fitted dispersion, which carries the correlation between their parts.
- `simulate()` runs 10,000 draws with shared minutes and a shared game factor for joint (parlay) chances. A test checks that it matches the exact marginals.

**Market check.**
- The market's chance is moved toward the AI's chance by k: `p = market + k × (AI - market)`.
- k is chosen per stat on earlier weeks only, and only if the improvement in log loss is significant at z ≥ 2. Otherwise k is 0 and the grade is capped at C.
- S needs all of: k ≥ 0.4 on 500+ lines, high confidence, a near-50/50 side and no injury question.

## 3. Scheduled jobs

These run in the existing GitHub Actions workflows; the browser does not need to be open.

**Pregame workflow** (several times a day): `scripts/engine/daily.mjs`
- Writes the current AI lines for the slate to `data/engine/lines/latest.json`.
- Writes the permanent pick ledger to `data/engine/picks/DATE.json`. Each game is frozen the first time its lines are seen before tip; later changes go into `updates`.
- Writes the Pregame Top 10 to `data/engine/top10/DATE.json`. It is frozen 3 hours before the first tip, and later changes go into `revisions`.
- Reads the ESPN injury report. If the report can't be read, every projection says so and loses confidence.

**Nightly props-history workflow:**
- `grade.mjs` grades the ledger and Top 10 and explains each result:
  - void for players who don't play
  - error, direction and closing-line value
  - a cause category: random variance, data quality, projection methodology or incorrect contextual assumption
- The same script writes postgame reports to `data/engine/reports/DATE.json`.
- It also writes the rolling audit to `data/engine/audit.json`: windows, breakdowns, calibration, per-model error, diagnostics, a trend label, and a version comparison against shadow predictions from the parent version.
- `improve.mjs` runs on Mondays. It does a coordinate search over the engine's parameters, chosen on validation weeks only, then scores the winner once on the untouched last week. A change is promoted to a new version only if it shows:
  - a significant improvement on validation
  - no loss on the test week
  - no stat significantly worse
- `improve.mjs` also reverts to the parent version if the live shadow comparison shows the current version doing worse (z > 2.5 on 300+ lines). Versions live in `data/engine/models/registry.json` and are never edited.
- `backtest.mjs` refits the engine on all games through last night (`data/engine/fit.json`) and rewrites the walk-forward record (`data/engine/backtest.json`).

## 4. What the evidence says today

Over 15,256 past DraftKings lines, scored walk-forward:

| Measure | Sharpline v2 | DraftKings |
|---|---|---|
| Log loss at closing lines | 0.709 | 0.687 |
| Points MAE | 5.05 | 4.89 (closing line) |

**The independent engine is not yet as accurate as the market.** Because of that, k is 0 for every stat and no bet grades above C are issued.

The Top 10 replay ranks by the engine's own opinions:
- 200 picks
- +0.8% ROI
- +2.0% closing-line value

That is a signal worth watching, not evidence of an edge.

## 5. Not done yet

- **NFL** still uses its own model. The independent engine is NBA only.
- **Multi-season history** isn't stored. ESPN game logs could add it, but this session's sandbox can't reach ESPN, so it needs a workflow run to build and test.
- **Live in-game probabilities** stay in `livegame.js`. The server ledger is pregame only; live picks are tracked on the phone.
- **Lineups.** Confirmed starting lineups aren't read; ESPN publishes them about 30 minutes before tip.
- **Defensive schemes, usage rate and shooting efficiency** need play-by-play or tracking data that isn't in the free feeds. Usage is approximated by per-minute rates.
