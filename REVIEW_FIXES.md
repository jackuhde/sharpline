# Review fixes (outside review, Dec 2026)

Every number below comes from the repo's own scripts (`scripts/engine/backtest.mjs`, `scripts/game-model.mjs`, `scripts/engine/grade.mjs`) or from the live site. Nothing was estimated by hand. Where a number got worse after an honest fix, the worse number is shown.

Commits: 3f872d4 (Phase 1), 2c37ced (Phases 2-4), 8d5485c (Phase 5), 679146e (Phases 6-9), 2e570c5 (polish), 86bea93 (recorded test fixture, by CI), 441400e and the commit after it (NFL one-grade rule, Top 10 freeze window).

## Phase 1: visible bugs

| Issue | Change | Files |
|---|---|---|
| Prices like -99900 | `toAm` returns nothing past ±10000; `fmtAm` and `amOk` guard every display | props-core.js, index.html |
| "Confidence: undefined" | Confidence always comes from `SLProps.confidence`, which returns High, Medium or Low with a reason | props-core.js, index.html |
| Counts that didn't reconcile | One `slateCounts()` feeds the coverage line, Board and Props | index.html |
| Team abbreviations mixed (NY/NYK, GS/GSW, UTAH/UTA...) | New canonical table; every view normalizes through it | teams.js, live.js, livegame.js, gamemodel.js, ailines.js, index.html |
| LAC@PHX had no game model | Root cause: ESPN's "LA Clippers" name didn't match. Fixed by the team table | teams.js, gamemodel.js |
| NFL week didn't roll over, empty header, empty "closest" heading, league-wide injury count | `rollWeek()` advances once every game is final; header follows the sport; heading only when the list exists; injury count only for teams playing this week | nfl.js |
| Several research timestamps | One `researchLine()` source | index.html |
| Tracker copy about "no other sport" | Removed | recs.js |
| Times without a zone | Time-zone labels on tips and kickoffs | index.html, livegame.js, nfl.js |

## Phase 2: one record per prop

`SLProps.build()` makes the only record: line, side, price, model mean/median/p10/p90, fair line, model chance, no-vig market chance, final chance, fair price, EV, grade, confidence, why, timestamp, model version. Board, Props, entered odds, profile and the AI page all read it. A UI test checks that the same prop shows the same numbers on every tab.

## Phase 3: one grade from EV

Grade = EV at a real price, with the Settings cut points: S 8%+ (max 3 per night), A 4%+, B 2%+, C -1.5% to 2%, D/F below. The old slate-percentile letters are gone on NBA and NFL. Sort order is EV. Near misses are collapsed, muted, unnumbered and ungraded. Tests: props-core.test.js (17), grade.test.js (130), guardrails.

## Phase 4: model

- **Ensemble bug:** weights were fitted on Model D's own training games, so it was always 100% D. Now stacked (trees for weighting fit on the older 70%, weights on the newer 30%). Points weights went from D 1.0 to A 0, B .3, C 0, D .7. Points MAE 4.516 to 4.511.
- **Market-prior blend:** `logit(final)=a+b*logit(market)+c*(logit(model)-logit(market))`, each term kept only if a likelihood-ratio test passes at p<.005 on 1000+ lines. The first version without these tests produced S grades that went 10-27 (-37% ROI) in backtest. After the tests, the model term does not pass, so **final chance = market chance**. That is the honest result.
- **Confidence** is data-based: High needs 300+ graded lines in the bucket, the prediction inside the 95% interval, gap ≤3 points; Medium 150+ and gap ≤5; otherwise Low.
- **Versioning:** a new version must beat its parent on 3 held-out weeks with a paired 95% interval below zero. v2 passed (diff -0.00476, interval -0.00648 to -0.00305), but weeks 4-5 overlap the data used to pick it. Disclosed in CHANGELOG.md.

| Metric (16,754 lines) | Before | After |
|---|---|---|
| Log loss, model alone | 0.7084 | 0.7129 (worse) |
| Log loss, market | 0.6867 | 0.6863 |
| Log loss, final shown to users | (model was shown) 0.7084 | 0.6863 |
| Brier, final | 0.2466 | 0.2466 |
| Model said 73% / won | 46% | n/a (bucket now: said 64.7%, won 53.7%) |
| Model said 24% / won | 44% | said 32.5%, won 45.7% |

The model alone is still worse than the market (gap +0.0266, 95% interval 0.0229 to 0.0303). The product now shows the market-anchored number, not the model's.

**Top 10 ranking check:** by calibrated EV, top 3 returned +11.5% vs -5.0% for spots 4-10 (n 220, intervals wide, rank correlation -0.121). By model-only EV the order is backwards (top 3 -5.0% vs +10.9%), so the model-only list is shown unranked and labeled "Not bets".

## Phase 5: game model

Inputs audited (pace now from games actually played). Half-life picked on the first half of the season (NBA 60, was 25; NFL 120). Walk-forward, market-prior blend per market with the same LR tests, disagreement guard (8 pts total, 5 spread, 15 pp win) that replaces the chances with a warning, "+ Parlay" only on trusted picks.

| NBA (191 games) | Model | Market |
|---|---|---|
| Spread log loss | 0.721 | 0.693 |
| Total log loss | 0.727 (was 0.7122 at half-life 25) | 0.693 |
| Moneyline log loss | 0.633 | 0.611 |
| Total MAE | 14.71 (bias -1.88) | 14.05 (closing) |

NFL: spread 0.724, total 0.754 vs market 0.693. No term passed, so final = market, and most NBA cards show the disagreement warning.

## Phase 6: one backtest

`scripts/engine/backtest.mjs` is the only backtest; the Methodology page reads it. Picks are made at opening prices; CLV is measured only from the close.

| Grade at opening price | Bets | ROI (95% interval) |
|---|---|---|
| C | 5 | too few |
| D | 2,089 | -4.8% (-8.0 to -1.6) |
| F | 14,660 | -5.2% (-6.7 to -3.8) |

CLV about -1%. The old claims (S +24.5% on 99, A +21.3% on 118, B +13.9% on 775) were removed; they came from an in-sample grading that no longer exists.

## Phase 7: navigation

Five tabs: Board, Props, Games, Tracker, More. Props and AI Lines merged (model-only list sits under Board as an unranked toggle). Live merged into Games. Tracker shows only the user's own bets. More holds Settings, Methodology and Fantasy. One footer. Tappable price button opens an action sheet. Empty tables hidden. Model parameter names moved to CHANGELOG.md.

## Phase 8: copy and mobile

One-sentence Board lead with "Why?". Scan / Enter odds is the main button. Tooltip glossary for EV, no-vig, fair price, CLV, Brier, log loss. Footer: estimates from public data, 21+ where legal, 1-800-GAMBLER. Props paginate 50 at a time; details build when opened. jsdom shows no console errors.

## Phase 9: guardrails in CI

`.github/workflows/tests.yml` runs every unit test plus 45 UI guardrails (NBA and NFL) against a recorded ESPN slate (Dec 1, 8 games, 864 props) on every push. Examples: no price past ±10000, no "undefined"/"NaN", counts reconcile, same prop same numbers across tabs, grades match EV cut points, S cap of 3, no slate-grade letters, near misses unnumbered, footer text present, five nav tabs.

## First live results (Dec 1 slate, graded Dec 2)

731 sides graded: 365-366. Model alone predicted 57.9% wins and won 49.9%, ROI -6.6%, log loss 0.710 vs market 0.688. This matches the backtest: the model alone has no edge over DraftKings. The Top 10 was not graded because it never froze (GitHub skipped the 22:11 and 23:11 UTC runs). Freeze window widened to 6 hours before first tip and more pregame runs added.

## Live check (Dec 2)

- NBA: Board, Props, Games, Tracker, More render. Counts reconcile (808 markets, 686 props, 686 priced). Every prop is D or F at DraftKings' price, so the Board says no bets qualify. Entering +130 on a near-50% side grades it S at +16% EV, as the math says it should.
- NFL: Week 13 (Dec 2 to Dec 9), 14 games, header correct, week rolled forward, injury count for playing teams only (147). Slate-grade letters found on the NFL Board during the check and removed in 441400e.

## Not fixed or not fully fixed

1. **375px check:** the browser tool's minimum width is 500px. Checked at 500px and by reading the CSS: the nav is min(500px, 100% - 16px) wide with smaller labels under 430px (about 70px per tab at 375px), stat grids use minmax(0,1fr) so they shrink instead of overflowing, and tables collapse to stacked rows under 760px. Not actually seen at 375px.
2. **Live console:** the cloud browser doesn't expose the console. jsdom replay shows none.
3. **NFL props still use their own model** with no market blend, because ESPN's NFL feed has lines but no prices. NFL cards show "EV at -115" as an assumption and carry no grade until you enter a price.
4. **No model edge.** After honest fixes the model alone is worse than the market on props and games. The app is now a price-shopping tool: it finds value when your book's price beats the market's fair price.
5. **v2 version check** overlaps the data used to pick it.
6. **Game model** has no injury or rest inputs.
7. **Top 10 missed Dec 1** (fix deployed, unproven until a slate freezes).
8. **Test fixture is 44 MB** in the repo.
