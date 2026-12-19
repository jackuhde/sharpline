from evalwf import *
import json,sys
HOLD="2026-12-10"
def both(v,h):
    A=load(v)+load(h);A.sort(key=lambda r:(r['d'],r['gid'],r['ath'],r['st']));pc=calibrate(A,'stat');return A,pc
def hmetrics(A,pc,lbl):
    ev.VAL_START=HOLD
    m=metrics(A,pc);a=summ(bets(A,pc,model_side));t=summ(topn(bets(A,pc,top_policy())))
    return dict(label=lbl,n=m['n'],ll=round(m['ll'],5),brier=round(m['brier'],5),ece=round(m['ece'],4),llMkt=round(m['llMkt'],5),all=a,top10=t)
import evalwf as ev
A,pa=both('runs/base.json','runs/hold_base.json');B,pb=both('runs/ms0.2.json','runs/hold_ms0.2.json')
ev.VAL_START=HOLD
ra=hmetrics(A,pa,'baseline');rb=hmetrics(B,pb,'minShr 0.2')
print(json.dumps(ra));print(json.dumps(rb))
# paired
ka={(r['gid'],r['ath'],r['st']):i for i,r in enumerate(A)}
rows=[]
for j,r in enumerate(B):
    i=ka.get((r['gid'],r['ath'],r['st']))
    if i is None or r['y'] is None or r['d']<HOLD: continue
    y=r['y'];f=lambda p:-(y*math.log(min(max(p,1e-4),1-1e-4))+(1-y)*math.log(1-min(max(p,1e-4),1-1e-4)))
    def pl(p,rr):
        s,_=model_side(rr,p);w=y if s=='o' else 1-y;return (dec(rr['o'] if s=='o' else rr['u'])-1) if w else -1.0
    rows.append(dict(d=r['d'],st=r['st'],dll=f(pb[j])-f(pa[i]),dbr=(pb[j]-y)**2-(pa[i]-y)**2,dpl=pl(pb[j],r)-pl(pa[i],A[i])))
ds=sorted(set(x['d'] for x in rows));rng=np.random.default_rng(5)
for k in ['dll','dbr','dpl']:
    agg={d:(sum(x[k] for x in rows if x['d']==d),sum(1 for x in rows if x['d']==d)) for d in ds};bs=[]
    for _ in range(2000):
        pk=rng.integers(0,len(ds),len(ds));bs.append(sum(agg[ds[q]][0] for q in pk)/sum(agg[ds[q]][1] for q in pk))
    print(k,round(float(np.mean([x[k] for x in rows])),5),round(float(np.percentile(bs,2.5)),5),round(float(np.percentile(bs,97.5)),5),'n',len(rows),'days',len(ds))
print({s:round(float(np.mean([x['dll'] for x in rows if x['st']==s])),5) for s in sorted(set(x['st'] for x in rows))})
