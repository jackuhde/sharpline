"""Diagnosis of every recorded pick and Top 10 (read-only on the permanent records).
NBA pick log: every line the engine priced (side = the decision posted on the board, price = that side's posted price).
Top 10: the daily list. NFL: the NFL Top 10 record (priced at a -115 stand-in)."""
import json, glob, math, collections, sys
OUT = []
def say(*a): OUT.append(" ".join(str(x) for x in a))
R = {}
for f in glob.glob('data/engine/results/*.json'): R.update(json.load(open(f)))
dec = lambda a: 1 + (a / 100 if a > 0 else 100 / -a)
def rows_picks():
    out = []
    for f in sorted(glob.glob('data/engine/picks/*.json')):
        d = json.load(open(f))
        for gid, g in d['games'].items():
            for p in g['picks']:
                r = R.get(p['id'])
                if not r or r['res'] not in ('W', 'L'): continue
                act = r.get('act')
                if act is None or act == p['line'] or p.get('price') is None: continue
                ov = 1 if act > p['line'] else 0
                pf = p.get('pFinal') if p.get('pFinal') is not None else p.get('pMkt')
                if pf is None: continue
                ps = pf if p['side'] == 'o' else 1 - pf
                y = ov if p['side'] == 'o' else 1 - ov
                ai = p.get('ai') or {}
                pl = (dec(p['price']) - 1) if y else -1
                pm = p.get('pMkt')
                out.append(dict(d=d['date'], st=p['st'], side=p['side'], price=p['price'], grade=p['grade'], line=p['line'],
                    home=p['home'], minProj=p.get('minProj') or 0, ps=ps, y=y, pl=pl, ov=ov,
                    start=r.get('start'), minErr=r.get('minErr'), margin=r.get('margin'), proj=p['proj'], act=act,
                    conf=p.get('conf'), aiSide=ai.get('side'), aiPrice=ai.get('price'), aiP=ai.get('p'), aiPRaw=ai.get('pRaw'),
                    pMkt=pm, pMktSide=(pm if p['side']=='o' else 1-pm) if pm is not None else None, over=p['over'], under=p['under'], injury=(p.get('ctx') or {}).get('injury'), id=p['id']))
    return out
def stats(rs, pkey='ps'):
    n = len(rs)
    if not n: return None
    w = sum(r['y'] for r in rs); pl = sum(r['pl'] for r in rs); pp = sum(r[pkey] for r in rs) / n
    ll = sum(-math.log(max(1e-6, r[pkey] if r['y'] else 1 - r[pkey])) for r in rs) / n
    br = sum((r[pkey] - r['y']) ** 2 for r in rs) / n
    se = math.sqrt(max(1e-9, sum((r['pl'] - pl / n) ** 2 for r in rs) / max(1, n - 1)) / n)
    return dict(n=n, hit=w / n, roi=pl / n, roiLo=pl / n - 1.96 * se, roiHi=pl / n + 1.96 * se, pred=pp, ll=ll, brier=br)
def table(title, groups, pkey='ps'):
    say(f"\n### {title}\n")
    say("| group | n | hit | ROI (95% CI) | predicted | actual - predicted | log loss | Brier |")
    say("|---|---|---|---|---|---|---|---|")
    for k, rs in groups:
        s = stats(rs, pkey)
        if not s: continue
        say(f"| {k} | {s['n']} | {s['hit']:.1%} | {s['roi']:+.1%} ({s['roiLo']:+.1%} to {s['roiHi']:+.1%}) | {s['pred']:.1%} | {s['hit']-s['pred']:+.1%} | {s['ll']:.4f} | {s['brier']:.4f} |")
def by(rs, f, order=None):
    g = collections.defaultdict(list)
    for r in rs: g[f(r)].append(r)
    ks = order if order else sorted(g)
    return [(k, g[k]) for k in ks if k in g]
P = rows_picks()
say("# Diagnosis of recorded picks\n")
say(f"NBA pick log: {len(P)} graded lines, {min(r['d'] for r in P)} to {max(r['d'] for r in P)}. Each line is the side the board posted, at its posted price; predicted = the posted final chance for that side.")
table("NBA board, all graded lines (posted side)", [("all", P)])
table("By grade", by(P, lambda r: r['grade'], ['S', 'A', 'B', 'C', 'D', 'F']))
table("By stat", by(P, lambda r: r['st']))
table("Over vs under", by(P, lambda r: r['side']))
def lb(r):
    l = r['line']; return '<=1.5' if l <= 1.5 else '2-5.5' if l <= 5.5 else '6-12.5' if l <= 12.5 else '13-22.5' if l <= 22.5 else '23+'
table("By line size", by(P, lb, ['<=1.5', '2-5.5', '6-12.5', '13-22.5', '23+']))
def ob(r):
    a = r['price']; return 'fav <= -150' if a <= -150 else '-149 to -121' if a <= -121 else '-120 to +100' if a <= 100 else '+101 to +150' if a <= 150 else 'dog > +150'
table("By posted price", by(P, ob, ['fav <= -150', '-149 to -121', '-120 to +100', '+101 to +150', 'dog > +150']))
table("By projected minutes (role, known before tip)", by(P, lambda r: 'starter-level (28+ min)' if r['minProj'] >= 28 else 'rotation (18-28)' if r['minProj'] >= 18 else 'bench (<18)', ['starter-level (28+ min)', 'rotation (18-28)', 'bench (<18)']))
table("Home vs away", by(P, lambda r: 'home' if r['home'] else 'away'))
table("By confidence", by(P, lambda r: r['conf'] or '?'))
table("By date", by(P, lambda r: r['d']))
# model-only (the engine's own calibrated chance, its own side, its own price)
M = []
for r in P:
    if r['aiP'] is None or r['aiPrice'] is None: continue
    y = r['ov'] if r['aiSide'] == 'o' else 1 - r['ov']
    M.append(dict(r, ps=r['aiP'], y=y, pl=(dec(r['aiPrice']) - 1) if y else -1, side=r['aiSide']))
table("Board side scored with the market no-vig chance instead", [("all", [dict(r, ps=r['pMktSide']) for r in P if r['pMktSide'] is not None])])
table("Model-only side (engine's calibrated chance on its own side, at that side's posted price)", [("all", M)] + by(M, lambda r: r['side']))
table("Model-only by stat", by(M, lambda r: r['st']))
table("Model-only by posted price", by(M, lambda r: ob(dict(price=r['aiPrice'])), ['fav <= -150', '-149 to -121', '-120 to +100', '+101 to +150', 'dog > +150']))
table("Model-only by line size", by(M, lb, ['<=1.5', '2-5.5', '6-12.5', '13-22.5', '23+']))
table("Model-only by role", by(M, lambda r: 'starter-level (28+ min)' if r['minProj'] >= 28 else 'rotation (18-28)' if r['minProj'] >= 18 else 'bench (<18)', ['starter-level (28+ min)', 'rotation (18-28)', 'bench (<18)']))
table("Model-only home vs away", by(M, lambda r: 'home' if r['home'] else 'away'))
def edge(r):
    e = r['aiP'] - (1/dec(r['aiPrice']))
    return 'edge < 0' if e < 0 else '0-3%' if e < .03 else '3-6%' if e < .06 else '6%+'
table("Model-only by model edge vs the posted price", by(M, edge, ['edge < 0', '0-3%', '3-6%', '6%+']))
table("Model-only by date", by(M, lambda r: r['d']))
# minutes / blowout bias from results
say("\n### Projection error checks (NBA pick log)\n")
pe = [r for r in P if r['act'] is not None]
seen = set(); mins = []
for r in pe:
    if r['minErr'] is None: continue
    k = (r['id'][:0], r['d'], r['minProj'], r['margin'], r['line'])
mins = [r['minErr'] for r in pe if r['minErr'] is not None]
say(f"Mean minutes error (actual - projected) over {len(mins)} lines: {sum(mins)/len(mins):+.2f}")
bl = [r for r in pe if r['margin'] is not None and abs(r['margin']) >= 20 and r['minErr'] is not None]
nb = [r for r in pe if r['margin'] is not None and abs(r['margin']) < 10 and r['minErr'] is not None]
say(f"Minutes error in 20+ point games: {sum(r['minErr'] for r in bl)/max(1,len(bl)):+.2f} (n={len(bl)}); in games within 10: {sum(r['minErr'] for r in nb)/max(1,len(nb)):+.2f} (n={len(nb)})")
for st in ['pts', 'reb', 'ast', 'tpm', 'pra']:
    xs = [r['act'] - r['proj'] for r in pe if r['st'] == st]
    if xs: say(f"Projection bias {st}: actual - projected = {sum(xs)/len(xs):+.2f} over {len(xs)}")
# over/under for the line itself (does the line over-hit?)
ov = [r for r in P]
oh = sum(r['ov'] for r in ov) / len(ov)
say(f"Share of lines that went over (pushes excluded): {oh:.1%} of {len(ov)}")
# Top 10
T = []
for f in sorted(glob.glob('data/engine/top10/*.json')):
    d = json.load(open(f))
    for x in d['list']:
        r = R.get(x['id'])
        if not r or r['res'] not in ('W', 'L'): continue
        T.append(dict(d=d['date'], st=x['st'], side=x['side'], price=x['price'], grade=x.get('grade'), ps=x['p'], y=1 if r['res'] == 'W' else 0,
            pl=r['pl'], line=x['line'], rule=x.get('ruleVersion') or ('r1' if d['date'] >= '2026-12-06' else 'r0'), bet=x.get('bet'),
            pf=(x.get('pFinal') if x['side'] == 'o' else 1 - x['pFinal']) if x.get('pFinal') is not None else None))
say("\n# Pregame Top 10 record\n")
say(f"{len(T)} graded picks over {len(set(r['d'] for r in T))} days, 1 unit flat at the posted price. Predicted = the chance the list was ranked by.")
table("Top 10, all", [("all", T)])
table("Top 10 by rule version", by(T, lambda r: r['rule']))
table("Top 10 by stat", by(T, lambda r: r['st']))
table("Top 10 over vs under", by(T, lambda r: r['side']))
table("Top 10 by grade", by(T, lambda r: r['grade'] or '?', ['S', 'A', 'B', 'C', 'D', 'F']))
table("Top 10 by date", by(T, lambda r: r['d']))
tf = [dict(r, ps=r['pf']) for r in T if r['pf'] is not None]
table("Top 10 scored with the market-anchored final chance instead (r2 days)", [("all", tf)])
# NFL
N = []
for f in sorted(glob.glob('data/engine/nfltop/2*.json')):
    d = json.load(open(f)); rr = json.load(open(f.replace('nfltop/', 'nfltop/results/'))) if glob.glob(f.replace('nfltop/', 'nfltop/results/')) else {}
    for x in d['list']:
        r = rr.get(x['id'])
        if not r or r['res'] not in ('W', 'L'): continue
        N.append(dict(d=d['date'], st=x['st'], side=x['side'], price=x['price'], ps=x['p'], y=1 if r['res'] == 'W' else 0, pl=r['pl'], line=x['line']))
say("\n# NFL Prop Top 10 record\n")
say(f"{len(N)} graded picks, priced at a -115 stand-in (ESPN's free NFL feed has no prop prices).")
table("NFL all", [("all", N)])
table("NFL by stat", by(N, lambda r: r['st']))
table("NFL over vs under", by(N, lambda r: r['side']))
open('diagnosis.md', 'w').write("\n".join(OUT))
print("\n".join(OUT))
