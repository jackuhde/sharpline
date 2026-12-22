# Model changelog

Every model test is logged here: what changed, the metrics before and after, and whether it was kept or rejected.
Permanent records (data/engine/picks, data/engine/top10, data/engine/models/registry.json) are never edited by hand.
New versions reach the registry only through the nightly improver (scripts/engine/improve.mjs) under its 3-held-out-week rule.

## Dec 19 2026: backtest review of the losing props

### Method

- Bench: `scripts/engine/wfbench.mjs` (walk-forward, one row per DraftKings line) and `scripts/engine/bench/evalwf.py`.
  - Every player-game is projected by engine.js from earlier games only.
  - Model D's trees, the ensemble weights and the dispersions are fitted on earlier weeks only.
  - Calibration (per-stat Platt) is fitted on earlier weeks only.
- No sportsbook number is a model input. The line is only the threshold the chance is computed at. Prices grade bets and measure ROI. The no-vig market chance is kept as a benchmark and never feeds the model.
- Split, fixed before any scoring:
  - weeks before Nov 9: fitting only;
  - validation: Nov 9 to Dec 8, 20,029 lines;
  - untouched holdout: Dec 10 to Dec 17, 5,964 lines, scored once at the end.
- Acceptance rule:
  - the paired change in log loss (or Brier) has a date-clustered 95% interval entirely below zero on validation;
  - ROI at the posted (opening) price improves on validation;
  - then the change also beats the baseline on the holdout.
- ROI policies:
  - "all lines": the model's own side on every line, at that side's opening price;
  - "Top 10": per day, near 50/50 (40 to 60%), both prices -150 to +150, one per player, ranked by EV at the price.

### Diagnosis of the live record (Dec 1 to 17)

- 9,163 graded NBA lines in the pick log.
  - Board's posted side (market-anchored chance): 52.9% hit, -7.3% ROI. Its predicted 53.8% is well calibrated; the losses are the vig.
  - The engine's own side (what the ledger grades): 48.5% hit vs 51.6% predicted, -5.1% ROI.
  - Losses on the engine's side grow with its claimed edge: lines it rated 3-6% above the price hit 43.5% against a predicted 52.5%.
- Pregame Top 10: 123 picks, 52.0% hit, +0.8% ROI.
  - Rule r2 (Dec 8 on): 73 picks, +7.0%.
  - Rules r0 and r1 (Dec 2 to 6): 50 picks, -8.4% combined.
  - All of it is inside a ±17-point 95% interval.
- NFL Top 10: 30 picks, 50% hit, -6.5% at the -115 stand-in.
  - Long rush went 1 for 8. The NFL backtest has since dropped it from the trusted stats (holdout 49.5%). Only pass TDs and receptions qualify now.
- Projection checks:
  - Minutes do not regress to the mean. Sub-18-minute players played 3.5 more minutes than projected; 34+ minute players played 2.2 fewer.
  - The teammate-out minutes boost overshoots by 3.4 minutes when it adds 3 or more.
- Core finding: on validation the model's disagreement with the opening price carries no information about the outcome.
  - Logistic fit of the result on the market logit plus (model logit - market logit) gives a coefficient of -0.07, z = -0.7.
  - The model alone has log loss 0.6921 against 0.6861 for the no-vig opening price.
  - A list ranked by model edge against the price is therefore close to a random draw that pays the vig. This is why the suggested props lose.

### Baseline (current version v3)

| set | lines | log loss | Brier | ECE | ROI, all lines (model side) | Top 10 ROI (n) |
|---|---|---|---|---|---|---|
| validation | 20,029 | 0.69206 | 0.24941 | 0.0122 | -7.7% (-9.2% to -5.9%) | -6.9% (290) |
| holdout | 5,964 | 0.69009 | 0.24843 | 0.0108 | -6.8% (-8.5% to -4.3%) | +2.8% (80) |

### Tests

| # | change | validation log loss change (95% CI) | ROI change, all lines | decision |
|---|---|---|---|---|
| 1 | minutes regression to the mean, `minShr` 0.1 (toward 26 min) | -0.00027 (-0.00056 to -0.00005) | -0.0 pts | rejected: ROI not better |
| 2 | `minShr` 0.2 | -0.00031 (-0.00060 to -0.00008) | +0.14 pts; Top 10 -6.9% to -2.8% | **kept** |
| 3 | `minShr` 0.3 | -0.00022 (-0.00048 to +0.00003) | +0.45 pts | rejected: log loss interval crosses 0 |
| 4 | teammate-out boost `redist` 0.35 to 0.15 (with #2) | -0.00011 (-0.00022 to -0.00001) | -0.0 pts; Top 10 worse | rejected: ROI not better |
| 5 | `redist` 0.25 (with #2) | -0.00005 (-0.00011 to 0.0) | +0.02 pts | rejected: too small |
| 6 | recency `hlRate` 40 to 20 / 80 | +0.00000 / -0.00001 | ±0.04 pts | rejected: no change |
| 7 | regression to mean for rates `m0` 60 to 120 / 250 | +0.00021 / +0.00020 | +0.2 pts | rejected: log loss worse |
| 8 | minutes recency `hlMin` 9 to 5 / 14 | +0.00005 / -0.00002 | ±0.04 pts | rejected: no change |
| 9 | opponent shrink `oppK` 3000 to 1500 / 8000 | -0.00004 / +0.00004 | ±0.07 pts | rejected: no change |
| 10 | pace `paceExp` 0.3 to 0 / 0.6 | -0.00003 / +0.00002 | +0.16 / +0.02 pts | rejected: log loss interval crosses 0 |
| 11 | blowout minutes cut `blowB` 0 to 0.015 / 0.04 | 0.00000 / +0.00001 | 0 pts | rejected: no change |
| 12 | Model D `lam` 30 to 60, `rounds` 30 to 15 | -0.00004 / -0.00007 | -0.07 / -0.03 pts | rejected: intervals cross 0, ROI worse |
| 13 | opponent defense by inferred position (guard/wing/big from assist and rebound mix), weight 0.5 / 1 | +0.00006 / +0.00012 | 0 / +0.09 pts | rejected: log loss worse |
| 14 | minutes shrink toward role references (starter 31, bench 20) instead of 26 | +0.00010 / +0.00013 vs #2 | -0.1 pts | rejected |
| 15 | `minRef` 24 / 28 (with #2) | -0.00001 / -0.00002 vs #2 | +0.03 / +0.12 pts | rejected: no change, kept 26 |
| 16 | calibration: Platt pooled across stats | +0.00060 | -0.3 pts | rejected |
| 17 | calibration: Platt plus projection-to-line distance | -0.00017 | +0.13 pts; Top 10 -7.4% | rejected: not significant, Top 10 worse |
| 18 | calibration: Platt plus minutes features (minutes spread, games, bench flag) | +0.00080 | +0.14 pts | rejected |
| 19 | calibration: Platt per stat and line size (3 buckets / exact line) | +0.00017 / -0.00006 | +0.8 / +0.3 pts | rejected: log loss not significantly better |
| 20 | calibration: isotonic per stat; half isotonic, half Platt | +0.00602 / +0.00135 | 0 / -0.3 pts | rejected: overfits |
| 21 | Top 10: minimum EV 2% to 8% | no change until 6%; 8% -1.3 pts | | rejected: the list already clears it |
| 22 | Top 10: tighter 50/50 band (45-55%, 47-58%) / wider (40-65%) | | -2.4 / -1.1 / +1.2 pts | rejected: noise, keeps your 40-60% preference |
| 23 | Top 10: chance shrunk toward 50% before ranking (x0.5, x0.25) | | -1.5 / -5.4 pts | rejected |
| 24 | Top 10: all four sub-models agree / 10+ games / 24+ minutes / no threes-steals-blocks / projection clears the line | | -4.8 / +1.4 / +0.6 / -1.1 / -5.0 pts | rejected: all inside a ±13-point noise band |
| 25 | player-level bias: shrunk running average of each player's log residual vs his own projections (n0 10 / 25) | +0.00062 (+0.00021 to +0.00103) / +0.00037 | +0.09 / -0.15 pts | rejected: log loss worse; the projection already carries player level |
| 26 | league drift: per-stat scale from the last 14 / 21 days of residuals | +0.00017 (+0.00004 to +0.00028) / +0.00003 | +0.41 / +0.24 pts | rejected: log loss worse; the weekly calibration already absorbs drift |
| 27 | minutes spread x0.7 / x1.3 in the distribution | +0.00004 / -0.00006 (-0.00013 to +0.00001) | -0.01 / -0.03 pts | rejected: no change (dispersion refits compensate) |
| 28 | Top 10 ranking without the pull toward the no-vig price (live rule r2 uses 50%), with r2's 1.5 projection margin | | validation +1.0% vs +1.0% (287 picks); holdout -22.7% vs -21.7% (75) | not shipped: no measurable ROI change either way. The market term adds nothing, so it can go whenever you want the list fully line-free |
| 29 | injury tag at pick time (live log only): day-to-day 413 lines -8.4% ROI, questionable 24 lines -50% (5.6 fewer minutes than projected) | | | not tested as a change: too few lines; retest when the log has 1,000+ tagged lines |
| 30 | schedule load and travel for Model D: team games in the last 4 nights, consecutive road games | 0.00000 | 0 pts | rejected: the boosted trees never select them over rest, back-to-back and days off |

### Holdout check (Dec 10 to 17, scored once)

| | baseline v3 | v3 + `minShr` 0.2 | paired change (95% CI) |
|---|---|---|---|
| log loss | 0.69009 | 0.68972 | -0.00037 (-0.00055 to -0.00014) |
| Brier | 0.24843 | 0.24825 | -0.00018 (-0.00026 to -0.00007) |
| ECE | 0.0108 | 0.0095 | |
| ROI, all lines | -6.8% | -5.9% | +0.9 pts (-0.4 to +2.2) |
| Top 10 ROI (80 picks) | +2.8% | +7.3% | noise-sized |

Result: `minShr` 0.2 passes. It was added to the nightly improver's search space (listed first). The improver promotes it as a new registry version only if it also passes that tool's own 3-held-out-week rule.

Honest size of the gain: it closes about 6% of the gap to the market (0.69009 to 0.68972 against the market's 0.68701 on the holdout). It does not give the model an edge over the opening price.

## Dec 19 2026: NFL

| # | change | NFL walk-forward (dev weeks 4-12 / locked holdout weeks 13-15) | decision |
|---|---|---|---|
| N1 | stop blending each projection toward the DraftKings prop line (`blend` 2 to 0, nfl-model.js). The line was a model input, which your rule forbids | dev Brier 0.24848 to 0.24839, log loss 0.69014 to 0.68993; holdout Brier 0.24911 to 0.24880, log loss 0.69141 to 0.69074; picked-side hit at the -115 stand-in: dev 56.9% to 57.1% (2,927 to 2,565 picks), holdout 54.2% to 55.8% (681 to 627) | **kept** as NFL model v7 |
| N2 | also drop the game-script factor's default (it reads the closing spread and total) | identical to N1: the walk-forward already decides that factor per stat, so the default does nothing | no change made |
| N3 | weather | the free ESPN stats feed has no historical weather, so it cannot be backtested | not testable |

NFL v7 trusted stats (the Top 10 only uses these):
- receptions (holdout 60.1%), receiving yards (54.8%) and long rush (52.7%);
- pass TDs dropped out (holdout 48.8% is under the 52.4% bar).

NFL picks have no real prices: ESPN's free feed carries prop lines but not prices, so ROI is at a -115 stand-in. The NFL Top 10 has 30 graded picks, far too few to judge.

## Dec 22 2026: pregame injury log (data collection, no model change)

Every pregame run now saves ESPN's injury report with the time it was read, in data/engine/injuries/DATE.json (scripts/engine/injlog.mjs). Entries are only added: a status change or a player dropping off the report is a new timestamped entry. statusAt and outAt answer "who was ruled out as of the moment the Top 10 froze", so a teammate-out feature can be backtested later with no late news. Plan: once about 3 weeks of logs exist, test (1) a minutes and usage bump for players whose teammates are listed Out at freeze time and (2) leaving injury-tagged players out of the Top 10, each through the walk-forward bench and the improver's held-out rule.
