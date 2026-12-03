# Model changelog

Raw model internals, kept out of the app (Dec 1 2026 review). The app's Methodology page shows each version's date and reason.

Rule since Dec 1 2026: a parameter change ships only if it improves walk-forward log loss on at least 3 held-out weeks, with the 95% interval below zero and no stat significantly worse (`scripts/engine/improve.mjs`).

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
