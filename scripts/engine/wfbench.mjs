// Walk-forward bench for model changes (Dec 19 2026). Dumps one row per DraftKings line with the model's own chance only.
//  - Each week's player-games are projected by engine.js from earlier games only (core.pass), and the fitted pieces
//    (Model D trees, ensemble weights, dispersions) come from earlier weeks only (E.fitCut on rows before the week).
//  - No sportsbook number is a model input. The line is only the threshold the chance is computed at; prices are kept
//    only to grade and price bets afterwards. The no-vig market chance is stored for reference, never used by the model.
//  - Holdout: games on or after HOLD are written to a separate file and are not read by the tuning tools.
// Usage: node scripts/engine/wfbench.mjs '<paramsJSON>' out.json [--hold]
import fs from "fs";import {E,M,readJSON,wk,loadParams,pass,linesOf} from "./core.mjs";
export const HOLD="2026-12-10";
const [,,pj,out,flag]=process.argv;const base=loadParams().params,params={...base,...(pj?JSON.parse(pj):{})};const wantHold=flag==="--hold";
const raw=readJSON("data/props-history.json");const t0=Date.now();const {rows}=pass(raw,params);
const weeks=[...new Set(rows.map(r=>wk(r.d)))].sort((a,b)=>a-b);
/* same rule as the backtest: a week is scored once 1,000+ earlier player-games exist (calibration needs earlier scored weeks) */
const scoreW=weeks.filter(W=>rows.filter(r=>wk(r.d)<W).length>=1000);
const L={};for(const [id,g] of Object.entries(raw.games))L[id]=linesOf(g);
const res=[];
/* experiments (not engine params yet): X.pb = player-level bias {k,n0}; X.drift = league drift {k,days} */
const X=params.x||{};
if(X.sdS)rows.forEach(r=>{r.sdMin=Math.max(1.5,r.sdMin*X.sdS)});
for(const W of scoreW){const prior=rows.filter(r=>wk(r.d)<W),fit=E.fitCut(prior,params);
  const PB={},DR={};
  if(X.pb||X.drift){const last=prior.length?prior[prior.length-1].d:null,cut=last&&X.drift?new Date(Date.parse(last+"T12:00:00Z")-X.drift.days*864e5).toISOString().slice(0,10):null;
    const acc={};for(const r of prior){for(const s of E.STATS){const F=E.means(r,s,fit).F,y=r.y[s];
      if(X.pb){const k=r.ath+"|"+s,o=PB[k]||(PB[k]={s:0,n:0});o.s=o.s*(X.pb.decay||1)+Math.log((y+.5)/(F+.5));o.n=o.n*(X.pb.decay||1)+1}
      if(X.drift&&r.d>=cut){const o=acc[s]||(acc[s]={y:0,f:0});o.y+=y;o.f+=F}}}
    for(const [s,o] of Object.entries(acc))DR[s]=o.f>0?Math.pow(o.y/o.f,X.drift.k):1}
  const adjMu=(r,st)=>{const parts=E.COMBOS[st]||[st];let m=0;for(const s of parts){let F=E.means(r,s,fit).F;
      if(X.pb){const o=PB[r.ath+"|"+s];if(o&&o.n>0)F*=Math.exp(X.pb.k*o.s/(o.n+X.pb.n0))}
      if(X.drift&&DR[s])F*=DR[s];m+=F}return m};
  for(const r of rows.filter(x=>wk(x.d)===W)){if((r.d>=HOLD)!==wantHold)continue;const lines=(L[r.gid]||{})[r.ath];if(!lines)continue;
    for(const [st,x] of Object.entries(lines)){if(x.oOpen==null||x.uOpen==null||x.lOpen==null)continue;
      const p=(X.pb||X.drift)?E.pmf(r,st,fit,{mu:adjMu(r,st)}):E.pmf(r,st,fit),q=E.probAt(p,x.lOpen),n=q.over+q.under||1,mm=E.means(r,st,fit),act=E.val(r.y,st);
      res.push({d:r.d,w:W,gid:r.gid,ath:r.ath,st,l:x.lOpen,o:x.oOpen,u:x.uOpen,pm:+M.devig(x.oOpen,x.uOpen)[0].toFixed(4),
        pmC:x.oClose!=null&&x.uClose!=null&&x.lClose===x.lOpen?+M.devig(x.oClose,x.uClose)[0].toFixed(4):null,
        p:+(q.over/n).toFixed(5),push:+q.push.toFixed(4),mean:+mm.F.toFixed(3),A:+mm.A.toFixed(3),B:+mm.B.toFixed(3),C:+mm.C.toFixed(3),D:+mm.D.toFixed(3),
        mMean:+r.mMean.toFixed(2),minC:+r.minC.toFixed(2),sdMin:+r.sdMin.toFixed(2),eM:+r.eMargin.toFixed(2),home:r.home?1:0,rest:r.feat.rest,miss:+r.feat.missing.toFixed(1),
        outLast:r.feat.outLast,ss:+r.feat.startShare.toFixed(2),g:r.games,mT:+r.feat.minTrend.toFixed(2),b2b:r.feat.b2b,trend:+(E.COMBOS[st]?1:r.mu[st].f.trend).toFixed(3),opp:+(E.COMBOS[st]?1:r.mu[st].f.opp).toFixed(3),pace:+r.pace.toFixed(3),
        actMin:r.actMin,act,y:act>x.lOpen?1:act<x.lOpen?0:null})}}}
fs.writeFileSync(out,JSON.stringify({params,hold:wantHold,HOLD,secs:Math.round((Date.now()-t0)/1000),rows:res}));
console.log(`${res.length} lines, ${Math.round((Date.now()-t0)/1000)}s`);
