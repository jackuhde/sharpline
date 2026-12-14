/* Pure helpers for the NFL walk-forward backtest (scripts/nfl-wf.mjs). No file or network access, so tests can call them. */
export const clip=p=>Math.min(1-1e-4,Math.max(1e-4,p));
export const brier=(q,y)=>(q-y)*(q-y);
export const logloss=(q,y)=>-(y?Math.log(clip(q)):Math.log(1-clip(q)));
export const logit=p=>Math.log(clip(p)/(1-clip(p))),expit=x=>1/(1+Math.exp(-x));
export function Phi(z){const t=1/(1+.2316419*Math.abs(z)),d=.3989423*Math.exp(-z*z/2),p=d*t*(.3193815+t*(-.3565638+t*(1.781478+t*(-1.821256+t*1.330274))));return z>0?1-p:p}
/* Wilson 95% interval for a hit rate */
export function wilson(h,n,z=1.96){if(!n)return[null,null];const p=h/n,d=1+z*z/n,c=p+z*z/(2*n),r=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n));return[(c-r)/d,(c+r)/d]}
/* one-sided binomial p-value, P(X >= h | n, p0), exact for n <= 2000 */
export function binomP(h,n,p0=.5){if(!n)return 1;let lp=0;const lf=[0];for(let i=1;i<=n;i++)lf[i]=lf[i-1]+Math.log(i);let s=0;
  for(let k=h;k<=n;k++)s+=Math.exp(lf[n]-lf[k]-lf[n-k]+k*Math.log(p0)+(n-k)*Math.log(1-p0));return Math.min(1,s)}
/* Benjamini-Hochberg: which of the p-values are discoveries at false discovery rate q */
export function bh(ps,q=.1){const m=ps.length,o=ps.map((p,i)=>[p,i]).sort((a,b)=>a[0]-b[0]);let kmax=-1;o.forEach(([p],j)=>{if(p<=(j+1)/m*q)kmax=j});
  const pass=new Array(m).fill(false);for(let j=0;j<=kmax;j++)pass[o[j][1]]=true;return pass}
/* the per-stat shrink k: least-squares slope of (y - .5) on (p - .5) through the origin, kept in [0, 1] */
export function fitK(rows,f){let n=0,d=0;rows.forEach(r=>{const x=f(r)-.5;n+=x*(r.y-.5);d+=x*x});return d?Math.max(0,Math.min(1,n/d)):0}
/* market-anchored blend logit(q) = a + b*logit(p), fit by Newton's method; LL is the fitted log likelihood */
export function fitBlend(rows,f){let a=0,b=0;const X=rows.map(r=>logit(f(r)));
  for(let it=0;it<30;it++){let ga=0,gb=0,haa=0,hab=0,hbb=0;rows.forEach((r,i)=>{const q=expit(a+b*X[i]),w=q*(1-q),e=r.y-q;ga+=e;gb+=e*X[i];haa+=w;hab+=w*X[i];hbb+=w*X[i]*X[i]});
    const det=haa*hbb-hab*hab;if(Math.abs(det)<1e-12)break;const da=(hbb*ga-hab*gb)/det,db=(haa*gb-hab*ga)/det;a+=da;b+=db;if(Math.abs(da)+Math.abs(db)<1e-9)break}
  const LL=rows.reduce((s,r,i)=>s-logloss(expit(a+b*X[i]),r.y),0);return{a,b,LL}}
/* chi-square upper tail for df 1 or 2 (enough for the likelihood-ratio tests here) */
export const chi2p=(x,df)=>df===2?Math.exp(-x/2):2*(1-Phi(Math.sqrt(Math.max(0,x))));
/* paired comparison of two predictions on the same rows, clustered by game (props in one game move together).
   d = loss(candidate) - loss(baseline); returns the mean, its standard error and the one-sided p that the candidate is better */
export function pairedTest(rows,dOf){const G={};rows.forEach(r=>{const d=dOf(r);if(d==null||!isFinite(d))return;(G[r.g]=G[r.g]||[0,0]);G[r.g][0]+=d;G[r.g][1]++});
  const gs=Object.values(G),n=gs.reduce((a,x)=>a+x[1],0);if(gs.length<3||!n)return{mean:0,se:null,p:1,n};
  const mean=gs.reduce((a,x)=>a+x[0],0)/n,v=gs.reduce((a,x)=>a+(x[0]-mean*x[1])**2,0)*gs.length/(gs.length-1)/(n*n),se=Math.sqrt(v);
  return{mean,se,p:se>0?Phi(mean/se):mean<0?0:1,n}}
/* weekly walk-forward: for each scored week W, calibrate on rows from earlier weeks only (fit(rows) -> q(row)) and predict W.
   rows need .w; fitWeeks is the set of weeks allowed for fitting (the holdout is never in it). */
export function walkForward(rows,weeks,fitWeeks,fit,startWeek=4){const out=[];const FW=new Set(fitWeeks);
  for(const W of weeks){if(W<startWeek)continue;const tr=rows.filter(r=>r.w<W&&FW.has(r.w));const qf=fit(tr);rows.filter(r=>r.w===W).forEach(r=>out.push({r,q:qf(r)}))}return out}
/* scoring of predictions [{r:{y,w}, q}] */
export function score(P,pickEdge=.03){const n=P.length;if(!n)return{n:0};let b=0,l=0,h=0,k=0;const byW={},cal={};
  P.forEach(({r,q})=>{b+=brier(q,r.y);l+=logloss(q,r.y);const W=byW[r.w]||(byW[r.w]={n:0,picks:0,hit:0,brier:0});W.n++;W.brier+=brier(q,r.y);
    if(Math.abs(q-.5)>=pickEdge){k++;W.picks++;if((q>.5)===(r.y===1)){h++;W.hit++}}
    const bk=Math.min(19,Math.floor(q*20)),c=cal[bk]||(cal[bk]={lo:bk/20,hi:(bk+1)/20,n:0,pred:0,act:0});c.n++;c.pred+=q;c.act+=r.y});
  Object.values(byW).forEach(W=>{W.brier/=W.n;W.hit=W.picks?W.hit/W.picks:null});
  const [lo,hi]=wilson(h,k);
  return{n,brier:b/n,logloss:l/n,brier50:.25,logloss50:Math.log(2),picks:k,hits:h,hit:k?h/k:null,hitLo:lo,hitHi:hi,
    calibration:Object.values(cal).sort((a,b)=>a.lo-b.lo).map(c=>({lo:c.lo,hi:c.hi,n:c.n,pred:c.pred/c.n,actual:c.act/c.n})),byWeek:byW}}
