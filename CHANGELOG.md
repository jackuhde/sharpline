# Model changelog

Raw model internals, kept out of the app (Dec 1 2026 review). The app's Methodology page shows each version's date and reason.

Rule since Dec 1 2026: a parameter change ships only if it improves walk-forward log loss on at least 3 held-out weeks, with the 95% interval below zero and no stat significantly worse (`scripts/engine/improve.mjs`).

## v3 (Dec 2 2026): model calibration
**Diagnosis** (16,754 DraftKings lines, walk-forward, v2):
- The distributions are not too narrow. The model's 10th-90th percentile range held 87.8% of results (80% expected) and the variance ratio of the residuals was 0.91, so NB dispersion, minutes spread (sdMin) and combo dispersion are, if anything, slightly wide.
- Small under-bias in the means: actual minus projected +0.10 overall (points +0.20, pts+ast +0.25), so the model leaned under (said over 46.4%, actual 48.9%).
- The real problem is the projected mean versus the market's line. A Platt fit of logit(actual) on logit(model chance) has slope 0.16 overall and about 0 for points, PRA, P+R, P+A and R+A: the model's distance from the line is mostly projection noise, and a full distribution around a noisy mean turns that noise into confident chances. Steals (0.89), blocks, threes (0.33) and assists (0.35) carry some signal.
**Fix:** `calib` parameter. logit(p_cal) = alpha + beta * logit(p_model), fitted per stat on earlier weeks only (week 2 is used only to calibrate week 3), ridge toward identity; under 300 lines for a stat, the all-stat fit. Applied in props-core.js `build()` (model_prob is calibrated; model_prob_raw keeps the raw number) and fed into the market blend.
**Evidence** (improve.mjs, `--only=calib`, 3 held-out weeks 4-6): log loss -0.0145 on 11,434 lines (95% interval -0.0182 to -0.0109), no stat worse. Promoted as v3; v1 and v2 entries untouched.

| Held-out week | Lines | Model raw | Model calibrated | DraftKings |
|---|---|---|---|---|
| 3 | 5,320 | 0.7281 | 0.6959 | 0.6894 |
| 4 | 5,161 | 0.7013 | 0.6904 | 0.6834 |
| 5 | 4,775 | 0.7066 | 0.6923 | 0.6865 |
| 6 | 1,498 | 0.7188 | 0.6913 | 0.6847 |

| Model said (over) | Raw: lines, predicted, won | Calibrated: lines, predicted, won |
|---|---|---|
| 0-40% | 4,399 · 32.5% · 45.7% | 510 · 33.2% · 43.7% |
| 40-45% | 2,736 · 42.6% · 48.0% | 1,292 · 43.4% · 45.8% |
| 45-50% | 3,280 · 47.5% · 48.7% | 12,746 · 47.6% · 48.4% |
| 50-55% | 2,766 · 52.4% · 52.2% | 1,628 · 51.9% · 54.7% |
| 55-60% | 1,987 · 57.3% · 49.5% | 430 · 57.0% · 56.1% |
| 60-100% | 1,586 · 64.7% · 53.7% | 148 · 63.4% · 61.5% |

The calibrated model is still worse than DraftKings (0.6928 vs 0.6863 overall), so the final chance stays the market's (the blend's model term still fails its test). A "calibrated chance" for ranking uses the same logistic fit without the significance gate (fitBlend `rank`). Top 10 by that chance, walk-forward: 220 picks, ROI +2.4% (95% -10.7% to +15.6%), won 52.7%; the old model-only order: ROI -18.7% (-33.4% to -4.0%), won 35.0%.

## Dec 2 2026: display only, no model change
- Prop letter grades rank tonight's slate again (near-50/50 sides first, then EV): S top 3% (max 3), A to 12%, B to 30%, C to 60%, D to 80%, F the rest. EV, final chance and price implied stay on every card. Top List qualification still needs EV at or above the user's minimum. The model, market blend, ledger and Top 10 audit records are unchanged (they keep their EV-based grade).
- Every Board card has the price button (Track / Add to parlay / Enter odds).
- Tracked bets: `ev` keeps the bet's EV; the ESPN event id is stored in `evid` (it used to overwrite `ev`).

## v1 · 2026-12-01T05:30:21.003Z

Reason: initial independent engine (Dec 1 2026)

Parameters: hlRate 18, m0 150, hlMin 6, oppK 1500, paceExp 0.6, redist 0.7, blowB 0.025, rounds 60, lr 0.08, lam 30, minGames 1

## v2 (live) · 2026-12-01T05:36:03.108Z

Reason: changed hlRate 18→40, m0 150→60, hlMin 6→9, oppK 1500→3000, paceExp 0.6→0.3, redist 0.7→0.35, blowB 0.025→0, rounds 60→30: lower log loss on validation weeks and no worse on the untouched test week

Parameters: hlRate 40, m0 60, hlMin 9, oppK 3000, paceExp 0.3, redist 0.35, blowB 0, rounds 30, lr 0.08, lam 30, minGames 1

Note: Dec 1 re-check under the 3-held-out-week rule passed, but weeks 4 and 5 were also part of the data v2 was chosen on, so this is not a fully independent confirmation. Weeks after Nov 30 will be.

Dec 1 re-check under the 3-held-out-week rule: log loss change -0.00476 on 10590 lines (95% interval -0.00648 to -0.00305).

## Engine notes

- Dec 1 2026: ensemble weights are now fitted on games Model D did not train on (stacking). Before, D took 100% weight on every stat because the weights were scored on its own training games.
- Dec 1 2026: the market blend (`final = a + b*logit(market) + c*(logit(model) - logit(market))`) replaced the per-stat trust factor k. Each term needs a likelihood-ratio test at p < .005 on 1,000+ earlier lines.
- Game model (`scripts/game-model.mjs`): NBA ratings half-life 25 -> chosen walk-forward (60 on Dec 1); uncertainty from walk-forward residuals; same market-prior blend.

## NFL props v2 (Dec 14, 2026)
Weekly walk-forward (scored from week 4), holdout weeks 12, 13, 14, Benjamini-Hochberg at 10% over 290 factor tests. Generated by scripts/nfl-wf.mjs.

| Stat | Changes kept | Walk-forward Brier old → new | Picked side (95%) | Holdout | Trusted before → now |
|---|---|---|---|---|---|
| pYds | decay 1, line weight 4, prior season | 0.25 → 0.25 | – (–-–) on 0 | – on 0 | no → no (the model never leaned far enough to pick) |
| att | line weight 4, prior season | 0.25 → 0.25 | – (–-–) on 0 | – on 0 | no → no (the model never leaned far enough to pick) |
| pTD | prior season | 0.2448 → 0.2435 | 59.2% (50.9%-66.9%) on 142 | 59.7% on 57 | yes → yes |
| int | none | 0.2495 → 0.2495 | 54.8% (46.1%-63.3%) on 124 | 60.0% on 30 | yes → no (hit rate did not survive the correction) |
| pRYds | decay 1, line weight 4, prior season | 0.25 → 0.25 | – (–-–) on 0 | – on 0 | no → no (the model never leaned far enough to pick) |
| rLng | none | 0.2491 → 0.249 | 55.8% (50.9%-60.5%) on 409 | 53.1% on 143 | no → yes |
| rec | decay 1, prior season | 0.2491 → 0.2465 | 56.6% (53.3%-59.9%) on 857 | 56.3% on 327 | no → yes |
| recYds | decay 0.9, prior season | 0.2497 → 0.2475 | 58.6% (54.3%-62.7%) on 514 | 53.0% on 279 | no → yes |
| recLng | decay 0.9 | 0.2498 → 0.2497 | 52.8% (44.1%-61.5%) on 123 | 51.1% on 45 | no → no (hit rate did not survive the correction) |
| fgM | none | 0.2488 → 0.2488 | 54.1% (41.7%-66.0%) on 61 | 55.3% on 38 | yes → no (hit rate did not survive the correction) |

## NFL props v3 (Dec 14, 2026)
Weekly walk-forward (scored from week 4), holdout weeks 12, 13, 14, Benjamini-Hochberg at 10% over 290 factor tests. Generated by scripts/nfl-wf.mjs.

| Stat | Changes kept | Walk-forward Brier old → new | Picked side (95%) | Holdout | Trusted before → now |
|---|---|---|---|---|---|
| rec | no target share | 0.2465 → 0.2449 | 58.6% (55.2%-61.8%) on 847 | 59.5% on 333 | yes → yes |

## NFL props v4 (Dec 14, 2026): v3 rolled back
v3 was applied by the NFL job's second run on the same 14 weeks as v2, with no newly completed week. The rule is that a
change is applied only on newly completed weeks (re-testing the same holdout run after run wears it out), so v4 restores
v2's settings exactly. The receptions change (target share off: walk-forward Brier 0.2465 to 0.2449, holdout 59.5% on 333)
will be retested once week 15 is complete. scripts/nfl-wf.mjs now enforces this.

## NFL props v5 (Dec 15, 2026)
Weekly walk-forward (scored from week 4), holdout weeks 12, 13, 14, Benjamini-Hochberg at 10% over 290 factor tests. Generated by scripts/nfl-wf.mjs.

| Stat | Changes kept | Walk-forward Brier old → new | Picked side (95%) | Holdout | Trusted before → now |
|---|---|---|---|---|---|
| rLng | none | 0.2491 → 0.249 | 55.8% (50.9%-60.5%) on 409 | 52.4% on 147 | yes → no (holdout hit rate 52.4% is under 52.4%) |

## NFL props v6 (Dec 18, 2026)
Weekly walk-forward (scored from week 4), holdout weeks 13, 14, 15, Benjamini-Hochberg at 10% over 290 factor tests. Generated by scripts/nfl-wf.mjs.

| Stat | Changes kept | Walk-forward Brier old → new | Picked side (95%) | Holdout | Trusted before → now |
|---|---|---|---|---|---|
| rYds | gamma shape, spread x0.8 | 0.2508 → 0.2505 | 37.5% (22.9%-54.8%) on 32 | – on 0 | no → no (hit rate did not survive the correction) |
| rec | no target share | 0.2471 → 0.2456 | 58.6% (55.5%-61.7%) on 962 | 58.9% on 231 | yes → yes |
| recYds | gamma shape | 0.2479 → 0.2479 | 57.7% (53.7%-61.7%) on 582 | 52.0% on 175 | yes → no (holdout hit rate 52.0% is under 52.4%) |

## NFL props v7 (Dec 19, 2026)
Weekly walk-forward (scored from week 4), holdout weeks 13, 14, 15, Benjamini-Hochberg at 10% over 290 factor tests. Generated by scripts/nfl-wf.mjs.

| Stat | Changes kept | Walk-forward Brier old → new | Picked side (95%) | Holdout | Trusted before → now |
|---|---|---|---|---|---|
| pTD | none | 0.2404 → 0.2404 | 61.8% (54.3%-68.7%) on 170 | 48.8% on 41 | yes → no (holdout hit rate 48.8% is under 52.4%) |
| rLng | none | 0.2488 → 0.2475 | 56.5% (51.9%-60.9%) on 473 | 52.7% on 110 | no → yes |
| recYds | none | 0.2481 → 0.2481 | 58.0% (53.8%-62.0%) on 557 | 54.8% on 157 | no → yes |

## NFL props v8 (Dec 20, 2026)
Weekly walk-forward (scored from week 4), holdout weeks 13, 14, 15, Benjamini-Hochberg at 10% over 290 factor tests. Generated by scripts/nfl-wf.mjs.

| Stat | Changes kept | Walk-forward Brier old → new | Picked side (95%) | Holdout | Trusted before → now |
|---|---|---|---|---|---|
| rLng | none | 0.2488 → 0.2475 | 56.5% (51.9%-60.9%) on 473 | 51.3% on 117 | yes → no (holdout hit rate 51.3% is under 52.4%) |

## NFL props v9 (Dec 21, 2026)
Weekly walk-forward (scored from week 4), holdout weeks 13, 14, 15, Benjamini-Hochberg at 10% over 290 factor tests. Generated by scripts/nfl-wf.mjs.

| Stat | Changes kept | Walk-forward Brier old → new | Picked side (95%) | Holdout | Trusted before → now |
|---|---|---|---|---|---|
| pTD | none | 0.2404 → 0.2404 | 61.8% (54.3%-68.7%) on 170 | 52.5% on 59 | no → yes |

## NFL props v10 (Dec 25, 2026)
Weekly walk-forward (scored from week 4), holdout weeks 14, 15, 16, Benjamini-Hochberg at 10% over 290 factor tests. Generated by scripts/nfl-wf.mjs.

| Stat | Changes kept | Walk-forward Brier old → new | Picked side (95%) | Holdout | Trusted before → now |
|---|---|---|---|---|---|
| kPts | line weight 4 | 0.2486 → 0.2479 | 57.6% (47.4%-67.2%) on 92 | 60.0% on 35 | no → no (hit rate did not survive the correction) |

## NFL props v11 (Dec 26, 2026)
Weekly walk-forward (scored from week 4), holdout weeks 14, 15, 16, Benjamini-Hochberg at 10% over 290 factor tests. Generated by scripts/nfl-wf.mjs.

| Stat | Changes kept | Walk-forward Brier old → new | Picked side (95%) | Holdout | Trusted before → now |
|---|---|---|---|---|---|
| recYds | none | 0.2477 → 0.2477 | 58.4% (54.5%-62.2%) on 637 | 51.8% on 193 | yes → no (holdout hit rate 51.8% is under 52.4%) |

## NFL props v12 (Dec 27, 2026)
Weekly walk-forward (scored from week 4), holdout weeks 14, 15, 16, Benjamini-Hochberg at 10% over 290 factor tests. Generated by scripts/nfl-wf.mjs.

| Stat | Changes kept | Walk-forward Brier old → new | Picked side (95%) | Holdout | Trusted before → now |
|---|---|---|---|---|---|
| recYds | none | 0.2477 → 0.2477 | 58.4% (54.5%-62.2%) on 637 | 52.7% on 220 | no → yes |

## NFL props v13 (Dec 28, 2026)
Weekly walk-forward (scored from week 4), holdout weeks 14, 15, 16, Benjamini-Hochberg at 10% over 290 factor tests. Generated by scripts/nfl-wf.mjs.

| Stat | Changes kept | Walk-forward Brier old → new | Picked side (95%) | Holdout | Trusted before → now |
|---|---|---|---|---|---|
| rLng | none | 0.2498 → 0.2479 | 56.1% (51.8%-60.3%) on 526 | 52.7% on 167 | no → yes |
| recYds | none | 0.2477 → 0.2477 | 58.4% (54.5%-62.2%) on 637 | 51.3% on 267 | yes → no (holdout hit rate 51.3% is under 52.4%) |

## NFL props v14 (Dec 28, 2026)
Weekly walk-forward (scored from week 4), holdout weeks 14, 15, 16, Benjamini-Hochberg at 10% over 290 factor tests. Generated by scripts/nfl-wf.mjs.

| Stat | Changes kept | Walk-forward Brier old → new | Picked side (95%) | Holdout | Trusted before → now |
|---|---|---|---|---|---|
| rLng | none | 0.2498 → 0.2479 | 56.1% (51.8%-60.3%) on 526 | 51.8% on 170 | yes → no (holdout hit rate 51.8% is under 52.4%) |

## NFL props v15 (Jan 1, 2027)
Weekly walk-forward (scored from week 4), holdout weeks 15, 16, 17, Benjamini-Hochberg at 10% over 290 factor tests. Generated by scripts/nfl-wf.mjs.

| Stat | Changes kept | Walk-forward Brier old → new | Picked side (95%) | Holdout | Trusted before → now |
|---|---|---|---|---|---|
| int | decay 0.9 | 0.2485 → 0.2484 | 56.0% (48.6%-63.1%) on 175 | 50.0% on 34 | no → no (hit rate did not survive the correction) |
| rLng | line weight 4 | 0.2506 → 0.2503 | 54.7% (50.6%-58.8%) on 565 | 54.2% on 131 | no → yes |
| recYds | none | 0.2479 → 0.2479 | 57.2% (53.6%-60.8%) on 713 | 54.4% on 204 | no → yes |
| recLng | line weight 4 | 0.2498 → 0.2497 | 51.3% (45.3%-57.3%) on 265 | 57.6% on 33 | no → no (hit rate did not survive the correction) |
| fgM | prior season | 0.2488 → 0.2488 | 56.5% (48.2%-64.5%) on 138 | 61.9% on 21 | no → no (hit rate did not survive the correction) |
| xpM | prior season | 0.251 → 0.2505 | 47.5% (35.5%-59.8%) on 61 | – on 0 | no → no (hit rate did not survive the correction) |
