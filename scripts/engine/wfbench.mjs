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
for(const W of scoreW){const fit=E.fitCut(rows.filter(r=>wk(r.d)<W),params);
  for(const r of rows.filter(x=>wk(x.d)===W)){if((r.d>=HOLD)!==wantHold)continue;const lines=(L[r.gid]||{})[r.ath];if(!lines)continue;
    for(const [st,x] of Object.entries(lines)){if(x.oOpen==null||x.uOpen==null||x.lOpen==null)continue;
      const p=E.pmf(r,st,fit),q=E.probAt(p,x.lOpen),n=q.over+q.under||1,mm=E.means(r,st,fit),act=E.val(r.y,st);
      res.push({d:r.d,w:W,gid:r.gid,ath:r.ath,st,l:x.lOpen,o:x.oOpen,u:x.uOpen,pm:+M.devig(x.oOpen,x.uOpen)[0].toFixed(4),
        pmC:x.oClose!=null&&x.uClose!=null&&x.lClose===x.lOpen?+M.devig(x.oClose,x.uClose)[0].toFixed(4):null,
        p:+(q.over/n).toFixed(5),push:+q.push.toFixed(4),mean:+mm.F.toFixed(3),A:+mm.A.toFixed(3),B:+mm.B.toFixed(3),C:+mm.C.toFixed(3),D:+mm.D.toFixed(3),
        mMean:+r.mMean.toFixed(2),minC:+r.minC.toFixed(2),sdMin:+r.sdMin.toFixed(2),eM:+r.eMargin.toFixed(2),home:r.home?1:0,rest:r.feat.rest,miss:+r.feat.missing.toFixed(1),
        outLast:r.feat.outLast,ss:+r.feat.startShare.toFixed(2),g:r.games,mT:+r.feat.minTrend.toFixed(2),b2b:r.feat.b2b,trend:+(E.COMBOS[st]?1:r.mu[st].f.trend).toFixed(3),opp:+(E.COMBOS[st]?1:r.mu[st].f.opp).toFixed(3),pace:+r.pace.toFixed(3),
        actMin:r.actMin,act,y:act>x.lOpen?1:act<x.lOpen?0:null})}}}
fs.writeFileSync(out,JSON.stringify({params,hold:wantHold,HOLD,secs:Math.round((Date.now()-t0)/1000),rows:res}));
console.log(`${res.length} lines, ${Math.round((Date.now()-t0)/1000)}s`);
