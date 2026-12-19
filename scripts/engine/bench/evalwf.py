"""Evaluate a wfbench dump. Model-only chances; prices used only to grade bets.
Calibration: per-stat Platt (logit p_cal = a + b logit p), ridge toward identity, fitted on weeks before each scored week.
Validation = dates from VAL_START up to the holdout (the holdout file is never read here unless --hold)."""
import json, math, sys, collections
import numpy as np
VAL_START = "2026-11-09"
def dec(a): return 1 + (a / 100 if a > 0 else 100 / -a)
def lg(p): p = np.clip(p, 1e-4, 1 - 1e-4); return np.log(p / (1 - p))
def sig(z): return 1 / (1 + np.exp(-z))
def platt(p, y, lam=2.0, X=None):
    """ridge logistic fit of y on [1, logit p] (+ optional extra columns), toward (0,1,0...)"""
    Z = np.column_stack([np.ones(len(p)), lg(p)] + ([] if X is None else [X]))
    th0 = np.zeros(Z.shape[1]); th0[1] = 1; th = th0.copy()
    for _ in range(30):
        q = sig(Z @ th); W = q * (1 - q)
        g = Z.T @ (y - q) - lam * (th - th0); H = (Z * W[:, None]).T @ Z + lam * np.eye(len(th))
        st = np.linalg.solve(H, g); th += st
        if np.abs(st).max() < 1e-8: break
    return th
def load(path):
    d = json.load(open(path)); return d['rows']
def calibrate(R, mode="stat", lam=2.0, minN=300, extra=None, pooled_only=False):
    """walk-forward: chance for week W from a fit on weeks < W. Returns array of calibrated over-chances."""
    ws = sorted(set(r['w'] for r in R)); out = np.array([r['p'] for r in R], float)
    p = np.array([r['p'] for r in R]); y = np.array([r['y'] if r['y'] is not None else -1 for r in R]); w = np.array([r['w'] for r in R])
    st = np.array([r['st'] for r in R]); X = None if extra is None else np.array([extra(r) for r in R], float)
    for W in ws:
        tr = (w < W) & (y >= 0); te = w == W
        if tr.sum() < minN: continue
        if mode == "none": continue
        thA = platt(p[tr], y[tr], lam, None if X is None else X[tr])
        for s in set(st[te]):
            m = tr & (st == s); mt = te & (st == s)
            th = thA if (pooled_only or m.sum() < minN) else platt(p[m], y[m], lam, None if X is None else X[m])
            Z = np.column_stack([np.ones(mt.sum()), lg(p[mt])] + ([] if X is None else [X[mt]]))
            out[mt] = sig(Z @ th)
    return out
def metrics(R, pc, sel=None):
    idx = [i for i, r in enumerate(R) if r['y'] is not None and r['d'] >= VAL_START and (sel is None or sel(r))]
    if not idx: return None
    y = np.array([R[i]['y'] for i in idx]); p = np.clip(pc[idx], 1e-4, 1 - 1e-4); pm = np.array([R[i]['pm'] for i in idx])
    ll = float(np.mean(-(y * np.log(p) + (1 - y) * np.log(1 - p)))); br = float(np.mean((p - y) ** 2))
    llm = float(np.mean(-(y * np.log(pm) + (1 - y) * np.log(1 - pm))))
    # ECE over 10 bins
    bins = np.clip((p * 10).astype(int), 0, 9); ece = 0
    for b in range(10):
        m = bins == b
        if m.any(): ece += m.mean() * abs(p[m].mean() - y[m].mean())
    return dict(n=len(idx), ll=ll, brier=br, ece=float(ece), llMkt=llm, llDiff=[-(y * np.log(p) + (1 - y) * np.log(1 - p)) + (y * np.log(pm) + (1 - y) * np.log(1 - pm))])
def bets(R, pc, policy):
    """policy(r, pOver) -> (side, score) or None. Returns per-bet list of (date, ath, pl, pSide, score)."""
    out = []
    for i, r in enumerate(R):
        if r['y'] is None or r['d'] < VAL_START: continue
        x = policy(r, pc[i])
        if x is None: continue
        side, sc = x; price = r['o'] if side == 'o' else r['u']; ps = pc[i] if side == 'o' else 1 - pc[i]
        win = r['y'] if side == 'o' else 1 - r['y']
        out.append(dict(d=r['d'], ath=r['ath'], st=r['st'], pl=(dec(price) - 1) if win else -1.0, ps=ps, y=win, sc=sc, side=side, price=price,
                        clv=((r['pmC'] if side == 'o' else 1 - r['pmC']) - (r['pm'] if side == 'o' else 1 - r['pm'])) if r['pmC'] is not None else None))
    return out
def topn(B, n=10):
    """per day: highest score first, one per player"""
    by = collections.defaultdict(list)
    for b in B: by[b['d']].append(b)
    out = []
    for d, xs in by.items():
        seen = set()
        for b in sorted(xs, key=lambda b: -b['sc']):
            if b['ath'] in seen: continue
            seen.add(b['ath']); out.append(b)
            if len([o for o in out if o['d'] == d]) >= n: break
    return out
def summ(B):
    if not B: return dict(n=0)
    pl = np.array([b['pl'] for b in B]); y = np.array([b['y'] for b in B]); ps = np.array([b['ps'] for b in B])
    # cluster bootstrap by date for the ROI interval (bets on one night are correlated)
    ds = sorted(set(b['d'] for b in B)); byd = {d: [] for d in ds}
    for b in B: byd[b['d']].append(b['pl'])
    rng = np.random.default_rng(7); bs = []
    arr = [np.array(byd[d]) for d in ds]
    for _ in range(400):
        pick = rng.integers(0, len(ds), len(ds)); s = sum(arr[k].sum() for k in pick); n = sum(len(arr[k]) for k in pick); bs.append(s / n)
    clv = [b['clv'] for b in B if b['clv'] is not None]
    return dict(n=len(B), hit=float(y.mean()), roi=float(pl.mean()), roiLo=float(np.percentile(bs, 2.5)), roiHi=float(np.percentile(bs, 97.5)),
                pred=float(ps.mean()), clv=float(np.mean(clv)) if clv else None, nclv=len(clv))
# policies
def model_side(r, p):
    """every line, the model's side (higher EV at the posted prices)"""
    eo = p * dec(r['o']) - 1; eu = (1 - p) * dec(r['u']) - 1
    return ('o', eo) if eo >= eu else ('u', eu)
def top_policy(minEv=0.0, band=(0.40, 0.60), pr=(-150, 150)):
    """the app's preference: near 50/50 picks, both prices about -150 to +150, ranked by EV at the posted price"""
    def f(r, p):
        if not (pr[0] <= r['o'] <= pr[1] or r['o'] >= 100) or not (pr[0] <= r['u'] <= pr[1] or r['u'] >= 100): return None
        if r['o'] > pr[1] or r['u'] > pr[1] or r['o'] < pr[0] or r['u'] < pr[0]: return None
        s, ev = model_side(r, p); ps = p if s == 'o' else 1 - p
        if not (band[0] <= ps <= band[1]) or ev < minEv: return None
        return (s, ev)
    return f
def report(R, pc, label):
    m = metrics(R, pc); A = summ(bets(R, pc, model_side)); T = summ(topn(bets(R, pc, top_policy())))
    T3 = summ(topn(bets(R, pc, top_policy(minEv=0.03))))
    return dict(label=label, prob=dict(n=m['n'], ll=round(m['ll'], 5), brier=round(m['brier'], 5), ece=round(m['ece'], 4), llMkt=round(m['llMkt'], 5)),
                allLines=A, top10=T, top10ev3=T3)
if __name__ == "__main__":
    R = load(sys.argv[1]); mode = sys.argv[2] if len(sys.argv) > 2 else "stat"
    pc = calibrate(R, mode)
    print(json.dumps(report(R, pc, sys.argv[1]), indent=1))

def compare(pathA, pathB, mode="stat", sel=None):
    """paired comparison B vs A on validation: log loss, Brier, ROI (all lines, model side), Top 10 ROI; date-clustered bootstrap"""
    A = load(pathA); B = load(pathB)
    ka = {(r['gid'], r['ath'], r['st']): i for i, r in enumerate(A)}
    pa = calibrate(A, mode); pb = calibrate(B, mode)
    rows = []
    for j, r in enumerate(B):
        i = ka.get((r['gid'], r['ath'], r['st']))
        if i is None or r['y'] is None or r['d'] < VAL_START or (sel and not sel(r)): continue
        y = r['y']; f = lambda p: -(y * math.log(min(max(p, 1e-4), 1 - 1e-4)) + (1 - y) * math.log(1 - min(max(p, 1e-4), 1 - 1e-4)))
        def pl(p, rr):
            s, _ = model_side(rr, p); w = y if s == 'o' else 1 - y; return (dec(rr['o'] if s == 'o' else rr['u']) - 1) if w else -1.0
        rows.append(dict(d=r['d'], st=r['st'], dll=f(pb[j]) - f(pa[i]), dbr=(pb[j] - y) ** 2 - (pa[i] - y) ** 2, dpl=pl(pb[j], r) - pl(pa[i], A[i]), llA=f(pa[i]), llB=f(pb[j])))
    ds = sorted(set(x['d'] for x in rows)); byd = {d: [] for d in ds}
    for x in rows: byd[x['d']].append(x)
    rng = np.random.default_rng(11); bs = {k: [] for k in ('dll', 'dbr', 'dpl')}
    agg = {d: {k: (sum(x[k] for x in byd[d]), len(byd[d])) for k in bs} for d in ds}
    for _ in range(1000):
        pick = rng.integers(0, len(ds), len(ds))
        for k in bs:
            s = sum(agg[ds[q]][k][0] for q in pick); n = sum(agg[ds[q]][k][1] for q in pick); bs[k].append(s / n)
    out = dict(n=len(rows))
    for k in bs:
        m = np.mean([x[k] for x in rows]); out[k] = dict(mean=round(float(m), 5), lo=round(float(np.percentile(bs[k], 2.5)), 5), hi=round(float(np.percentile(bs[k], 97.5)), 5))
    out['llA'] = round(float(np.mean([x['llA'] for x in rows])), 5); out['llB'] = round(float(np.mean([x['llB'] for x in rows])), 5)
    # top 10 policy ROI each
    tA = summ(topn(bets(A, pa, top_policy()))); tB = summ(topn(bets(B, pb, top_policy())))
    aA = summ(bets(A, pa, model_side)); aB = summ(bets(B, pb, model_side))
    out['roiAll'] = (round(aA['roi'], 4), round(aB['roi'], 4)); out['top10'] = (round(tA['roi'], 4), round(tB['roi'], 4), tA['n'], tB['n'])
    out['byStat'] = {s: round(float(np.mean([x['dll'] for x in rows if x['st'] == s])), 5) for s in sorted(set(x['st'] for x in rows))}
    return out
