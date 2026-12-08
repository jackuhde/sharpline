#!/usr/bin/env bash
# One pregame pass: snapshot, closing lines, AI lines and the NBA Prop Top 10, Game Top 10 (NBA, NFL), NFL Prop Top 10, then save.
set -e
node scripts/snapshot-pregame.mjs
node scripts/closing.mjs
node scripts/engine/daily.mjs
node scripts/engine/gametop.mjs && node scripts/engine/gametop.mjs --sport=nfl
node scripts/engine/nfltop.mjs
git add data/pregame data/engine data/closing
git diff --cached --quiet && exit 0
git commit -q -m "Pregame prop snapshot"
# another job may push at the same moment: retry, keeping the copy already saved on conflict (frozen lists are first-writer-wins)
for i in 1 2 3 4 5; do git rebase --abort 2>/dev/null || true; git pull --rebase -X ours -q origin "$REF" && git push -q origin "HEAD:$REF" && exit 0; sleep $((i*7)); done; exit 1
