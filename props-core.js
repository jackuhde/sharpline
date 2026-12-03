/* Sharpline canonical prop record (Dec 1 2026 review, phase 2). Every number a user sees on a player prop (projection,
   fair line, chances, fair price, EV, grade, confidence) comes from build() here. Top List, Props, the model-only view,
   profiles and tracked bets read the record; no tab computes its own version. The backtest (scripts/engine/backtest.mjs)
   uses the same decide(), blend() and gradeSlate(), so what was tested is what is shown.

   Inputs, and where they come from:
     pmf    Sharpline's own distribution for the stat (engine.js, box scores only, never a sportsbook price)
     over/under  the prices you can bet at `line` (DraftKings live, or your own book's odds you entered)
     market the two-sided price used as the prior ({line, over, under}, DraftKings). Defaults to over/under. When its line
            differs from `line`, its chance is moved along Sharpline's own distribution (logit shift).
     blend  per-stat coefficients fitted walk-forward: logit(final) = a + b*logit(market) + c*(logit(model) - logit(market))
     calib  per-stat calibration buckets of the final chance from the walk-forward backtest (for confidence)
   Conventions: chances are for one side and exclude pushes (whole-number lines can push; EV counts the push).
   The projection shown everywhere is the MEDIAN of the distribution; the fair line is the half-point line whose over chance
   is closest to 50%, which always sits next to the median. The mean is available for detail views and labeled as such. */
(function(root){"use strict";
const DK={"Points":"pts","Rebounds":"reb","Assists":"ast","3-Pointers":"tpm","Steals":"stl","Blocks":"blk","Pts+Reb+Ast":"pra","Pts+Reb":"pr","Pts+Ast":"pa","Reb+Ast":"ra","Stl+Blk":"sb"};
const TIERS={S:.08,A:.04,B:.02,C:-.015,D:-.05},S_CAP=3,BUCKETS=[[0,.4],[.4,.45],[.45,.5],[.5,.55],[.55,.6],[.6,1.01]];
const logit=p=>{p=Math.min(.995,Math.max(.005,p));return Math.log(p/(1-p))},sigmoid=z=>1/(1+Math.exp(-z));
const dec=a=>a>0?1+a/100:1+100/Math.abs(a),imp=a=>1/dec(a);
function devig(a,b){const pa=imp(a),pb=imp(b);let lo=.5,hi=3,k=1;for(let i=0;i<60;i++){k=(lo+hi)/2;if(Math.pow(pa,k)+Math.pow(pb,k)>1)lo=k;else hi=k}return[Math.pow(pa,k),Math.pow(pb,k)]}
const okPrice=a=>a!=null&&isFinite(a)&&Math.abs(a)>=100&&Math.abs(a)<=10000;
const toAm=p=>{if(!(p>0&&p<1))return null;const a=p>=.5?Math.round(-100*p/(1-p)):Math.round(100*(1-p)/p);return okPrice(a)?a:null};
/* one grade, from EV at the displayed price, with the Settings cut points */
function gradeFromEv(ev){if(ev==null||!isFinite(ev))return null;return ev>=TIERS.S?"S":ev>=TIERS.A?"A":ev>=TIERS.B?"B":ev>=TIERS.C?"C":ev>=TIERS.D?"D":"F"}
/* grades for a slate: at most 3 S a night (highest EV keeps S, the rest become A) */
function gradeSlate(items,evOf){const idx=items.map((x,i)=>i).sort((i,j)=>(evOf(items[j])??-9)-(evOf(items[i])??-9)),g=new Array(items.length);let s=0;
  idx.forEach(i=>{let gr=gradeFromEv(evOf(items[i]));if(gr==="S"){if(s<S_CAP)s++;else gr="A"}g[i]=gr});return g}
function blend(B,pm,pModel){B=B||{};const c=pModel==null?0:(B.c||0);return sigmoid((B.a||0)+(B.b==null?1:B.b)*logit(pm)+c*(pModel==null?0:logit(pModel)-logit(pm)))}
/* EV of one side: chance excludes pushes; a push returns the stake */
const evSide=(pCond,push,price)=>{const pw=pCond*(1-push),pl=(1-pCond)*(1-push);return pw*(dec(price)-1)-pl};
/* the side with the higher EV at the prices given (a missing price means that side can't be bet) */
function decide(o){const push=o.push||0,pO=o.pOver,O=okPrice(o.over)?{side:"o",price:o.over,pCond:pO,ev:evSide(pO,push,o.over)}:null,U=okPrice(o.under)?{side:"u",price:o.under,pCond:1-pO,ev:evSide(1-pO,push,o.under)}:null;
  const b=!O?U:!U?O:(O.ev>=U.ev?O:U);return b?{...b,push}:{side:pO>=.5?"o":"u",price:null,pCond:pO>=.5?pO:1-pO,ev:null,push}}
/* distribution helpers */
function probAt(pmf,L){let o=0,u=0,pu=0;pmf.forEach((x,k)=>{if(k>L)o+=x;else if(k<L)u+=x;else pu+=x});const n=o+u||1;return{over:o/n,push:pu/(o+u+pu||1)}}
function summary(pmf){let mean=0,c=0,med=null,p10=null,p90=null;const t=pmf.reduce((a,b)=>a+b,0)||1;pmf.forEach((x,k)=>{mean+=k*x/t});pmf.forEach((x,k)=>{c+=x/t;if(p10==null&&c>=.1)p10=k;if(med==null&&c>=.5)med=k;if(p90==null&&c>=.9)p90=k});
  let fair=null,best=9;for(let L=.5;L<pmf.length;L+=1){const d=Math.abs(probAt(pmf,L).over-.5);if(d<best){best=d;fair=L}}return{mean,median:med,p10,p90,fair}}
/* confidence from data: how the final chance held up in past lines of this stat and probability band (walk-forward) */
function confidence(calib,pOver){const rows=calib||[];const b=rows.find(r=>pOver>=r.bLo&&pOver<r.bHi);if(!b||!b.n)return{lv:null,text:"No past record for this stat and probability band"};
  /* High: 300+ past lines in this band and the 95% interval of what actually won contains the predicted rate, within 3 points */
  const gap=b.rate-b.predicted,inCi=b.predicted>=b.ciLo&&b.predicted<=b.ciHi,good=b.n>=300&&inCi&&Math.abs(gap)<=.03,ok=b.n>=150&&Math.abs(gap)<=.05;
  return{lv:good?"High":ok?"Medium":"Low",n:b.n,predicted:b.predicted,won:b.rate,
    text:`Past ${b.n} lines with a final over chance of ${b.range}: predicted ${Math.round(b.predicted*1000)/10}%, won ${Math.round(b.rate*1000)/10}%`}}
/* Confidence (Dec 2 2026, step 4): earned from evidence, not sub-model agreement. Points:
   - the stat's out-of-sample record: calibrated model log loss vs DraftKings on walk-forward lines (fit.statRecord):
     at or below the market on 1,000+ lines +2; within 0.004 +1; worse 0
   - the final chance's past calibration in its probability band (300+ lines, inside the 95% interval, within 3 points) +1
   - games played this season: 20+ +1; under 8 -1 (under 3: Low)
   - minutes stability (projected minutes spread / minutes): 0.15 or less +1; over 0.30 -1
   - any injury listing: Low
   High = 5 (every part, including a stat that has matched or beaten the market), Medium = 3-4, otherwise Low. */
function confidence2(o){const d=[];let pts=0,cap=null;const R=o.rec,b=o.band;
  if(R&&R.n){const gap=R.model-R.market;if(R.n>=1000&&gap<=0){pts+=2;d.push(`${o.label||"this stat"}: calibrated model matched or beat DraftKings out of sample (${R.n} lines)`)}
    else if(gap<=.004){pts+=1;d.push(`${o.label||"this stat"}: calibrated model close to DraftKings out of sample (log loss +${gap.toFixed(4)} on ${R.n} lines)`)}
    else d.push(`${o.label||"this stat"}: calibrated model worse than DraftKings out of sample (log loss +${gap.toFixed(4)} on ${R.n} lines)`)}
  else d.push("no out-of-sample record for this stat");
  if(b&&b.lv==="High"){pts+=1;d.push("final chance well calibrated in this band")}else if(b&&b.text)d.push("final chance's band record is thin or off");
  const g=o.ctx&&o.ctx.games;if(g!=null){if(g>=20){pts+=1;d.push(`${g} games played`)}else if(g<3){cap="Low";d.push(`only ${g} games played`)}else if(g<8){pts-=1;d.push(`only ${g} games played`)}else d.push(`${g} games played`)}
  const m=o.ctx&&o.ctx.min,sd=o.ctx&&o.ctx.sdMin;if(m>0&&sd!=null){const cv=sd/m;if(cv<=.15){pts+=1;d.push(`steady minutes (${m.toFixed(0)} ± ${sd.toFixed(0)})`)}else if(cv>.3){pts-=1;d.push(`unsteady minutes (${m.toFixed(0)} ± ${sd.toFixed(0)})`)}else d.push(`minutes ${m.toFixed(0)} ± ${sd.toFixed(0)}`)}
  if(o.ctx&&o.ctx.injury){cap="Low";d.push(`injury listing: ${o.ctx.injury}`)}
  const lv=cap||(pts>=5?"High":pts>=3?"Medium":"Low");
  return{lv,score:pts,drivers:d,text:d.join("; "),n:b&&b.n,predicted:b&&b.predicted,won:b&&b.won}}
/* the record */
function build(o){const st=DK[o.stat]||o.stat,B=(o.blend||{})[st],cal=(o.calib||{})[st],pmf=o.pmf&&o.pmf.length?o.pmf:null,S=pmf?summary(pmf):null;
  const Mk=o.market&&okPrice(o.market.over)&&okPrice(o.market.under)?o.market:okPrice(o.over)&&okPrice(o.under)?{line:o.line,over:o.over,under:o.under}:null;
  let pmOver=null;if(Mk){const p0=devig(Mk.over,Mk.under)[0];
    /* a line away from the market's two-sided line: move the market's chance along Sharpline's own distribution */
    pmOver=Mk.line===o.line?p0:pmf?sigmoid(logit(p0)+logit(probAt(pmf,o.line).over)-logit(probAt(pmf,Mk.line).over)):null}
  /* the model's own chance, Platt-calibrated per stat on earlier weeks when the model version has calibration (Dec 2 2026) */
  const pRaw=pmf?probAt(pmf,o.line):null,MC=(o.modelCal||{})[st],pModel=pRaw?{over:MC?sigmoid(MC.a+MC.b*logit(Math.min(.999,Math.max(.001,pRaw.over)))):pRaw.over,push:pRaw.push}:null,
    push=pModel?pModel.push:0,pFinalOver=pmOver==null?null:blend(B,pmOver,pModel?pModel.over:null),
    /* calibrated chance used for ranking: the same fit without the significance gate (B.rank); falls back to the final chance */
    pCalOver=pmOver==null?null:B&&B.rank?blend(B.rank,pmOver,pModel?pModel.over:null):pFinalOver,
    DC=pCalOver==null?null:decide({pOver:pCalOver,push,over:o.over,under:o.under});
  const D=pFinalOver==null?null:decide({pOver:pFinalOver,push,over:o.over,under:o.under}),side=D?D.side:pModel?(pModel.over>=.5?"o":"u"):null,so=p=>p==null?null:side==="o"?p:1-p;
  const why=[];if(!pmf)why.push(o.modelMissing||"no Sharpline distribution for this player and stat");if(pmOver==null)why.push("needs both sides of a price to remove the vig");
  if(pmf&&pmOver!=null&&!(B&&B.c>0))why.push(B&&(B.a||B.b!==1)?"the model hasn't shown a significant edge on this stat in walk-forward testing, so the final chance is the market's, recalibrated":"the model hasn't shown a significant edge on this stat in walk-forward testing, so the final chance is the market's no-vig price");
  if(Mk&&Mk.line!==o.line)why.push(`the market's ${Mk.line} line was moved to ${o.line} along Sharpline's distribution`);
  return{player:o.player,team:o.team||null,opponent:o.opponent||null,stat:o.stat,statKey:st,line:o.line,side,book:o.book||"DraftKings",price:D?D.price:null,
    model_mean:S?+S.mean.toFixed(1):null,model_median:S?S.median:null,model_p10:S?S.p10:null,model_p90:S?S.p90:null,fair_line:S?S.fair:null,
    model_prob:pModel?so(pModel.over):null,market_novig_prob:so(pmOver),final_prob:pFinalOver==null?null:so(pFinalOver),push,
    fair_price:pFinalOver==null?null:toAm(so(pFinalOver)),ev:D?D.ev:null,grade:D?gradeFromEv(D.ev):null,
    confidence:pFinalOver==null?{lv:null,text:"No final chance without a two-sided price"}:o.statRecord||o.ctx?confidence2({rec:(o.statRecord||{})[st],band:confidence(cal,pFinalOver),ctx:o.ctx,label:o.stat}):confidence(cal,pFinalOver),
    model_weight:B?{c:B.c||0,z:B.cZ??null,n:B.n||0}:null,market_line:Mk?Mk.line:null,data_timestamp:o.ts||null,model_version:o.version||null,why,
    model_prob_raw:pRaw?(side==="o"?pRaw.over:1-pRaw.over):null,model_calibrated:!!MC,
    cal:DC?{side:DC.side,price:DC.price,p:DC.pCond,ev:DC.ev,pOver:pCalOver}:null,
    pOverFinal:pFinalOver,pOverModel:pModel?pModel.over:null,pOverModelRaw:pRaw?pRaw.over:null,pOverMarket:pmOver}}
const api={confidence2,DK,TIERS,S_CAP,BUCKETS,logit,sigmoid,dec,imp,devig,toAm,okPrice,gradeFromEv,gradeSlate,blend,decide,evSide,probAt,summary,confidence,build};
root.SLProps=api;if(typeof module!=="undefined")module.exports=api})(typeof window!=="undefined"?window:globalThis);
