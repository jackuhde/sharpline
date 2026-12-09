// THE backtest (Dec 1 2026 review: it replaces the three that disagreed). One module, one method:
//  - Strictly walk-forward. Each week's player-games are projected by engine.js from earlier games only; the market blend,
//    calibration and model weights used in a week are fitted only on earlier weeks.
//  - Priced at DraftKings' OPENING line and price: a number you could actually have bet when the pick was made. The closing
//    price is used only to measure closing-line value (CLV), never to pick or price a bet.
//  - final chance = logistic blend with the market as the prior:
//        logit(final) = a + b * logit(market no-vig) + c * (logit(model) - logit(market))
//    fitted per stat on earlier weeks (ridge toward a=0, b=1, c=0). c is kept only if it is positive and significant
//    (z >= 2); otherwise c = 0 and the output is the market, recalibrated. This is Platt scaling with the model as a second input.
//  - Grade = expected value of the final chance at the price, using the same cut points as the app (props-core.js).
//  - Every rate comes with its sample size and a 95% interval.
// Writes data/engine/backtest.json (shown on the Methodology page) and data/engine/fit.json (what the app uses today).
// Usage: node scripts/engine/backtest.mjs [paramsJSON] [--quiet]
import {E,M,readJSON,writeJSON,wk,loadParams,pass,linesOf,ll} from "./core.mjs";
import {createRequire} from "module";const require=createRequire(import.meta.url);const PC=require("../../props-core.js");
const lgt=PC.logit,sig=PC.sigmoid;
/* ridge-penalised logistic regression toward theta0, Newton steps; returns theta and standard errors */
function logit2(X,y,theta0,lam){const k=theta0.length;let th=theta0.slice();
  for(let it=0;it<30;it++){const g=new Array(k).fill(0),H=Array.from({length:k},()=>new Array(k).fill(0));
    X.forEach((x,i)=>{const p=sig(x.reduce((s,v,j)=>s+v*th[j],0)),w=p*(1-p);for(let a=0;a<k;a++){g[a]+=(y[i]-p)*x[a];for(let b=0;b<k;b++)H[a][b]+=w*x[a]*x[b]}});
    for(let a=0;a<k;a++){g[a]-=lam*(th[a]-theta0[a]);H[a][a]+=lam}
    const step=solve(H,g);th=th.map((v,j)=>v+step[j]);if(Math.max(...step.map(Math.abs))<1e-7)break}
  const H=Array.from({length:k},()=>new Array(k).fill(0));X.forEach(x=>{const p=sig(x.reduce((s,v,j)=>s+v*th[j],0)),w=p*(1-p);for(let a=0;a<k;a++)for(let b=0;b<k;b++)H[a][b]+=w*x[a]*x[b]});for(let a=0;a<k;a++)H[a][a]+=lam;
  const se=[];for(let j=0;j<k;j++){const e=new Array(k).fill(0);e[j]=1;se.push(Math.sqrt(Math.max(0,solve(H.map(r=>r.slice()),e)[j])))}return{th,se}}
function solve(A,b){const n=b.length,Mx=A.map((r,i)=>[...r,b[i]]);for(let i=0;i<n;i++){let m=i;for(let r=i+1;r<n;r++)if(Math.abs(Mx[r][i])>Math.abs(Mx[m][i]))m=r;[Mx[i],Mx[m]]=[Mx[m],Mx[i]];
  for(let r=0;r<n;r++){if(r===i)continue;const f=Mx[r][i]/Mx[i][i];for(let c=i;c<=n;c++)Mx[r][c]-=f*Mx[i][c]}}return Mx.map((r,i)=>r[n]/r[i])}
/* fit the blend for one stat from earlier lines [{pm, pAi, y}]. Each departure from "the market as is" must pass a
   likelihood-ratio test on 1,000+ earlier lines, at p < .005 (a .05 test split across the 10 stats, since testing every stat
   every week finds false edges otherwise: a .05 test let a one-week 3-pointer recalibration through that then lost money).
   Recalibrating the market (a, b): 2 df; the model term c: 1 df and c > 0. Otherwise a = 0, b = 1, c = 0: the market as is. */
const LL=(X,y,th)=>X.reduce((s,x,i)=>{const p=Math.min(1-1e-9,Math.max(1e-9,sig(x.reduce((t,v,j)=>t+v*th[j],0))));return s+(y[i]?Math.log(p):Math.log(1-p))},0);
export function fitBlend(rows){if(!rows||rows.length<1000)return{a:0,b:1,c:0,n:rows?rows.length:0,rank:{a:0,b:1,c:0},why:"fewer than 1,000 earlier lines: the market as is"};
  const y=rows.map(r=>r.y),X2=rows.map(r=>[1,lgt(r.pm)]),X3=rows.map(r=>[1,lgt(r.pm),lgt(r.pAi)-lgt(r.pm)]);
  const ll0=LL(X2,y,[0,1]),f2=logit2(X2,y,[0,1],2),ll2=LL(X2,y,f2.th),f3=logit2(X3,y,[0,1,0],2),ll3=LL(X3,y,f3.th),z=f3.se[2]?f3.th[2]/f3.se[2]:0;
  const lrCal=2*(ll2-ll0),lrModel=2*(ll3-ll2),calOk=lrCal>=10.6,modelOk=f3.th[2]>0&&lrModel>=7.88;
  const info={n:rows.length,cRaw:+f3.th[2].toFixed(4),cSe:+f3.se[2].toFixed(4),cZ:+z.toFixed(2),lrModel:+lrModel.toFixed(2),aRaw:+f2.th[0].toFixed(4),bRaw:+f2.th[1].toFixed(4),lrCal:+lrCal.toFixed(2)};
  /* the calibrated chance used for ranking (Dec 2 2026): the same logistic fit WITHOUT the significance gate (ridge-shrunk),
     model term kept only if positive. It is calibrated on earlier lines by construction; the gated a, b, c stay the final chance. */
  info.rank=f3.th[2]>0?{a:+f3.th[0].toFixed(4),b:+f3.th[1].toFixed(4),c:+f3.th[2].toFixed(4)}:{a:+f2.th[0].toFixed(4),b:+f2.th[1].toFixed(4),c:0};
  if(modelOk)return{a:+f3.th[0].toFixed(4),b:+f3.th[1].toFixed(4),c:+f3.th[2].toFixed(4),...info};
  if(calOk)return{a:+f2.th[0].toFixed(4),b:+f2.th[1].toFixed(4),c:0,...info,why:"model term not significant; market recalibrated (significant)"};
  return{a:0,b:1,c:0,...info,why:"neither the model term nor a market recalibration is significant: the market as is"}}
/* Model calibration (Dec 2 2026, params.calib=1): Platt scaling of the model's own chance, per stat, fitted on earlier weeks only:
   logit(p_cal) = alpha + beta * logit(p_model). Ridge toward the identity (0, 1). Fewer than 300 earlier lines for a stat: the
   all-stat fit; fewer than 300 in all: the identity. Diagnosis that led to it is in CHANGELOG.md (Dec 2). */
export function fitModelCal(rows){const one=a=>{if(a.length<300)return null;const f=logit2(a.map(r=>[1,lgt(Math.min(.999,Math.max(.001,r.p)))]),a.map(r=>r.y),[0,1],2);return{a:+f.th[0].toFixed(4),b:+f.th[1].toFixed(4),n:a.length}};
  const all=one(rows)||{a:0,b:1,n:rows.length,why:"identity: fewer than 300 earlier lines"},o={};
  for(const st of E.ALL){const r=one(rows.filter(x=>x.st===st));o[st]=r||{...all,pooled:true}}return o}
export const applyCal=(c,p)=>c?sig(c.a+c.b*lgt(Math.min(.999,Math.max(.001,p)))):p;
const ci=a=>{const n=a.length;if(!n)return{n:0,mean:null,lo:null,hi:null};const m=a.reduce((s,v)=>s+v,0)/n,sd=n>1?Math.sqrt(a.reduce((s,v)=>s+(v-m)**2,0)/(n-1)):0,h=1.96*sd/Math.sqrt(n);return{n,mean:+m.toFixed(4),lo:+(m-h).toFixed(4),hi:+(m+h).toFixed(4)}};
const wilson=(k,n)=>{if(!n)return{n:0,rate:null,lo:null,hi:null};const p=k/n,z=1.96,d=1+z*z/n,c=(p+z*z/(2*n))/d,h=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;return{n,rate:+p.toFixed(4),lo:+(c-h).toFixed(4),hi:+(c+h).toFixed(4)}};
export function run(params,opt={}){
  const raw=readJSON("data/props-history.json");const {rows}=pass(raw,params);
  const weeks=[...new Set(rows.map(r=>wk(r.d)))].sort((a,b)=>a-b),evalW=weeks.filter(W=>rows.filter(r=>wk(r.d)<W).length>=2500);
  /* weeks used only to fit the model calibration for later weeks (1,000+ earlier player-games), never scored */
  const calOnlyW=params.calib?weeks.filter(W=>!evalW.includes(W)&&W<evalW[0]&&rows.filter(r=>wk(r.d)<W).length>=1000):[];
  const L={};for(const [id,g] of Object.entries(raw.games))L[id]=linesOf(g);
  const entries=[],proj=[];
  for(const W of [...calOnlyW,...evalW]){const fit=E.fitCut(rows.filter(r=>wk(r.d)<W),params);
    for(const r of rows.filter(x=>wk(x.d)===W)){const m={};E.STATS.forEach(s=>{m[s]=E.means(r,s,fit)});if(evalW.includes(W))proj.push({d:r.d,st:m,y:r.y});
      const lines=(L[r.gid]||{})[r.ath];if(!lines)continue;
      for(const [st,x] of Object.entries(lines)){if(x.oOpen==null||x.uOpen==null)continue;const p=E.pmf(r,st,fit),act=E.val(r.y,st),mm=E.means(r,st,fit),S=E.summary(p);
        const q=E.probAt(p,x.lOpen),n=q.over+q.under||1;
        entries.push({d:r.d,w:W,gid:r.gid,ath:r.ath,name:r.name,st,act,mean:mm.F,median:S.median,p10:S.p10,p90:S.p90,sd:S.sd,models:mm,
          open:{l:x.lOpen,o:x.oOpen,u:x.uOpen,pm:M.devig(x.oOpen,x.uOpen)[0],p:q.over/n,push:q.push},
          close:x.oClose!=null&&x.uClose!=null?{l:x.lClose,o:x.oClose,u:x.uClose,pm:M.devig(x.oClose,x.uClose)[0]}:null})}}}
  const yOf=(e,l)=>e.act>l?1:e.act<l?0:null;
  /* model calibration, walk-forward: week W's model chances are recalibrated from weeks before W only */
  const calBy={};entries.forEach(e=>{e.open.pRaw=e.open.p});
  if(params.calib)for(const W of evalW){calBy[W]=fitModelCal(entries.filter(e=>e.w<W&&yOf(e,e.open.l)!=null).map(e=>({st:e.st,p:e.open.pRaw,y:yOf(e,e.open.l)})));
    entries.filter(e=>e.w===W).forEach(e=>{e.open.p=applyCal(calBy[W][e.st],e.open.pRaw)})}
  {const keep=entries.filter(e=>evalW.includes(e.w));entries.length=0;entries.push(...keep)}
  /* blend per stat, walk-forward */
  const blendBy={};for(const W of evalW){blendBy[W]={};for(const st of E.ALL){const tr=entries.filter(e=>e.w<W&&e.st===st&&yOf(e,e.open.l)!=null).map(e=>({pm:e.open.pm,pAi:e.open.p,y:yOf(e,e.open.l)}));blendBy[W][st]=fitBlend(tr)}}
  entries.forEach(e=>{e.open.final=PC.blend(blendBy[e.w][e.st],e.open.pm,e.open.p);e.open.rank=PC.blend(blendBy[e.w][e.st].rank,e.open.pm,e.open.p)});
  /* picks at the opening price, from the same decision function the app uses */
  const picks=entries.map(e=>{const R=PC.decide({pOver:e.open.final,push:e.open.push,over:e.open.o,under:e.open.u});const y=yOf(e,e.open.l);
    const res=y==null?"P":(R.side==="o"?y:1-y)?"W":"L",pl=res==="P"?0:res==="W"?M.dec(R.price)-1:-1;
    let clv=null;if(e.close&&e.close.l===e.open.l){clv=(R.side==="o"?e.close.pm:1-e.close.pm)-(R.side==="o"?e.open.pm:1-e.open.pm)}
    const ai=PC.decide({pOver:e.open.p,push:e.open.push,over:e.open.o,under:e.open.u}),rk=PC.decide({pOver:e.open.rank,push:e.open.push,over:e.open.o,under:e.open.u});
    return{agreeO:e.models?["A","B","C","D"].filter(k=>e.models[k]!=null&&e.models[k]>e.open.l).length:null,agreeU:e.models?["A","B","C","D"].filter(k=>e.models[k]!=null&&e.models[k]<e.open.l).length:null,d:e.d,w:e.w,name:e.name,ath:e.ath,st:e.st,line:e.open.l,side:R.side,price:R.price,p:R.pCond,ev:R.ev,res,pl,clv,act:e.act,median:e.median,mean:e.mean,pm:e.open.pm,
      cal:{side:rk.side,price:rk.price,p:rk.pCond,ev:rk.ev,res:y==null?"P":(rk.side==="o"?y:1-y)?"W":"L",pl:y==null?0:(rk.side==="o"?y:1-y)?M.dec(rk.price)-1:-1,clv:e.close&&e.close.l===e.open.l?(rk.side==="o"?e.close.pm:1-e.close.pm)-(rk.side==="o"?e.open.pm:1-e.open.pm):null},
      ai:{side:ai.side,price:ai.price,p:ai.pCond,ev:ai.ev,res:y==null?"P":(ai.side==="o"?y:1-y)?"W":"L",clv:e.close&&e.close.l===e.open.l?(ai.side==="o"?e.close.pm:1-e.close.pm)-(ai.side==="o"?e.open.pm:1-e.open.pm):null}}});
  picks.forEach(p=>{p.ai.pl=p.ai.res==="P"?0:p.ai.res==="W"?M.dec(p.ai.price)-1:-1});
  /* grades, with the S cap (3 a day, highest EV first) */
  const byDay={};picks.forEach(p=>(byDay[p.d]=byDay[p.d]||[]).push(p));
  Object.values(byDay).forEach(a=>PC.gradeSlate(a,p=>p.ev).forEach((g,i)=>{a[i].grade=g}));
  const sum=a=>{const g=a.filter(p=>p.res!=="P"),w=g.filter(p=>p.res==="W").length;return{n:a.length,won:w,lost:g.length-w,push:a.length-g.length,winRate:wilson(w,g.length),roi:ci(a.map(p=>p.pl)),clv:ci(a.filter(p=>p.clv!=null).map(p=>p.clv)),predicted:a.length?+(a.reduce((s,p)=>s+p.p,0)/a.length).toFixed(4):null}};
  const by=(a,f)=>{const o={};a.forEach(x=>{const k=f(x);(o[k]=o[k]||[]).push(x)});return Object.fromEntries(Object.entries(o).sort().map(([k,v])=>[k,sum(v)]))};
  /* probability quality on the same opening lines: final vs market vs the model alone */
  const decided=entries.filter(e=>yOf(e,e.open.l)!=null);
  const score=(a,f)=>{let l=0,b=0;a.forEach(e=>{const y=yOf(e,e.open.l),p=f(e);l+=ll(p,y);b+=(p-y)**2});return{logLoss:+(l/a.length).toFixed(4),brier:+(b/a.length).toFixed(4)}};
  const prob=a=>a.length?{n:a.length,final:score(a,e=>e.open.final),market:score(a,e=>e.open.pm),model:score(a,e=>e.open.p),
    finalMinusMarket:ci(a.map(e=>{const y=yOf(e,e.open.l);return ll(e.open.final,y)-ll(e.open.pm,y)})),modelMinusMarket:ci(a.map(e=>{const y=yOf(e,e.open.l);return ll(e.open.p,y)-ll(e.open.pm,y)}))}:null;
  const calTable=(a,f)=>PC.BUCKETS.map(([lo,hi])=>{const s=a.filter(e=>f(e)>=lo&&f(e)<hi),k=s.filter(e=>yOf(e,e.open.l)).length,W=wilson(k,s.length);return{bLo:lo,bHi:hi,range:`${Math.round(lo*100)}-${Math.min(100,Math.round(hi*100))}%`,predicted:s.length?+(s.reduce((t,e)=>t+f(e),0)/s.length).toFixed(4):null,n:W.n,rate:W.rate,ciLo:W.lo,ciHi:W.hi}});
  /* projection accuracy by model */
  const accStat={};E.STATS.forEach(s=>{const o={};E.MODELS.concat("F").forEach(mk=>{let ae=0,se=0,b=0;proj.forEach(p=>{const e=p.y[s]-p.st[s][mk];ae+=Math.abs(e);se+=e*e;b+=e});o[mk]={mae:+(ae/proj.length).toFixed(3),rmse:+Math.sqrt(se/proj.length).toFixed(3),bias:+(b/proj.length).toFixed(3)}});accStat[s]=o});
  /* does rank predict results? ten a day, one per player, sides within 40-60%, ranked by calibrated EV and by the model alone */
  const rankCheck=view=>{const top=[];Object.values(byDay).forEach(a=>{const seen=new Set();let r=0;const V=a.map(p=>view(p)).filter(v=>v.p>=.4&&v.p<=.6&&v.price!=null&&v.price>=-150&&v.price<=150);V.sort((x,y)=>y.ev-x.ev).forEach(v=>{if(r>=10||seen.has(v.ath))return;seen.add(v.ath);r++;top.push({...v,rank:r})})});
    const g=top.filter(p=>p.res!=="P");let corr=null;if(g.length>=20){const xs=g.map(p=>p.rank),ys=g.map(p=>p.pl),mx=xs.reduce((s,v)=>s+v,0)/xs.length,my=ys.reduce((s,v)=>s+v,0)/ys.length;
      corr=+(xs.reduce((s,v,i)=>s+(v-mx)*(ys[i]-my),0)/Math.sqrt(xs.reduce((s,v)=>s+(v-mx)**2,0)*ys.reduce((s,v)=>s+(v-my)**2,0))).toFixed(3)}
    return{days:Object.keys(byDay).length,all:sum(top),rank1:sum(top.filter(p=>p.rank===1)),top3:sum(top.filter(p=>p.rank<=3)),rest:sum(top.filter(p=>p.rank>3)),byRank:by(top,p=>String(p.rank).padStart(2,"0")),corrRankVsReturn:corr}};
  /* Top 10 rule tuning (Dec 6 2026). Two knobs on the live rule: margin = the model's projection must sit at least this far
     on the pick's side of the line; shrink = how much of the calibrated chance's gap from DraftKings' no-vig chance to keep
     (1 = all of it, the current rule). Walk-forward: each week uses the variant that made the most units in the weeks
     before it, compared day by day with the live variant over the same weeks. scripts/engine/top10rule.mjs decides. */
  /* margins in points favor big combo lines (1.5 is nothing on a 35.5 PRA but a lot on a 3.5 assist line), so the projection
     margin is also tried as a share of the line (rel 5/10/15/20%); Dec 8, after a 9-1 night carried by small-line assist Overs */
  /* Dec 9 postmortem: two more knobs. agree = all four sub-models (A-D) on the pick's side (live picks where only most of
     them agreed won 44% against 52% predicted); noTpm = leave out 3-pointers (live 44% against 50% predicted; season ROI -7%). */
  const T10V=[];for(const shrink of [1,.75,.5,.25])for(const agree of [false,true])for(const noTpm of [false,true]){for(const margin of [0,.5,1,1.5,2])T10V.push({margin,shrink,agree,noTpm});for(const rel of [.05,.1,.15,.2])T10V.push({margin:0,rel,shrink,agree,noTpm})}
  const vKey=v=>(v.rel?`r${v.rel}k${v.shrink}`:`m${v.margin}k${v.shrink}`)+(v.agree?"-agree":"")+(v.noTpm?"-no3pm":"");
  const t10=(a,v)=>{const seen=new Set(),top=[];a.map(p=>{const c=p.cal;if(c.price==null||p.mean==null)return null;const q=c.side==="o"?p.pm:1-p.pm,pa=q+v.shrink*(c.p-q),gap=c.side==="o"?p.mean-p.line:p.line-p.mean;
      return{...c,ath:p.ath,d:p.d,w:p.w,line:p.line,st:p.st,agree:c.side==="o"?p.agreeO:p.agreeU,ev2:pa*M.dec(c.price)-1,gap}}).filter(x=>x&&x.p>=.4&&x.p<=.6&&x.price>=-150&&x.price<=150&&x.gap>=v.margin&&(!v.rel||x.gap>=v.rel*x.line)&&(!v.agree||x.agree===4)&&(!v.noTpm||x.st!=="tpm"))
    .sort((x,y)=>y.ev2-x.ev2).forEach(x=>{if(top.length>=10||seen.has(x.ath))return;seen.add(x.ath);top.push(x)});return top};
  const T10=Object.fromEntries(T10V.map(v=>[vKey(v),Object.values(byDay).flatMap(a=>t10(a,v))]));
  const units=(a)=>a.reduce((s,x)=>s+x.pl,0);
  const t10Tune=live=>{live=live||{margin:0,shrink:1};const L=vKey(live),weeks=[...new Set(picks.map(p=>p.w))].sort((a,b)=>a-b),sel=[],chosen={};
    weeks.forEach((W,i)=>{if(i<2)return;let best=L,bu=-1e9;for(const v of T10V){const k=vKey(v),tr=T10[k].filter(x=>x.w<W);if(tr.length<60)continue;const u=units(tr);if(u>bu+1e-9){bu=u;best=k}}chosen[W]=best;sel.push(...T10[best].filter(x=>x.w===W).map(x=>({...x,v:best})))});
    const tw=Object.keys(chosen).map(Number),cur=T10[L].filter(x=>tw.includes(x.w)),days=[...new Set([...sel,...cur].map(x=>x.d))].sort();
    const dd=days.map(d=>units(sel.filter(x=>x.d===d))-units(cur.filter(x=>x.d===d))),n=dd.length,mu=n?dd.reduce((s,x)=>s+x,0)/n:0,sd=n>1?Math.sqrt(dd.reduce((s,x)=>s+(x-mu)**2,0)/(n-1)):0,se=n?sd/Math.sqrt(n):0;
    let best=L,bu=-1e9;for(const v of T10V){const u=units(T10[vKey(v)]);if(T10[vKey(v)].length>=60&&u>bu+1e-9){bu=u;best=vKey(v)}}
    return{live:L,variants:Object.fromEntries(T10V.map(v=>[vKey(v),{...v,...sum(T10[vKey(v)])}])),testWeeks:tw,chosenByWeek:chosen,
      walkForward:{selected:sum(sel),live:sum(cur),days:n,dailyDiff:+mu.toFixed(4),se:+se.toFixed(4),lo90:+(mu-1.645*se).toFixed(4)},best:{key:best,...T10V.find(v=>vKey(v)===best)}}};
  const calibByStat={};E.ALL.forEach(st=>{calibByStat[st]=calTable(decided.filter(e=>e.st===st),e=>e.open.final)});
  const blendNow={};for(const st of E.ALL){blendNow[st]=fitBlend(decided.filter(e=>e.st===st).map(e=>({pm:e.open.pm,pAi:e.open.p,y:yOf(e,e.open.l)})))}
  const out={updated:new Date().toISOString(),version:opt.version||null,params,
    method:"Walk-forward by week. Projections from earlier games only; the market blend, calibration and model weights from earlier weeks only. Bets priced at DraftKings' opening line and price; the closing price is used only for closing-line value. Backtest bets are graded by expected value at the price (S 8%+, at most 3 a day; A 4%+; B 2%+; C -1.5% to 2%; D -5% to -1.5%; F below); the app's letter grades instead rank each night's slate. Intervals are 95%.",
    weeks:evalW.map(W=>({w:W,from:rows.find(r=>wk(r.d)===W).d,trainGames:rows.filter(r=>wk(r.d)<W).length,blend:Object.fromEntries(Object.entries(blendBy[W]).map(([s,v])=>[s,{c:v.c,z:v.cZ??null,n:v.n}]))})),
    playerGames:proj.length,lines:entries.length,projection:accStat,
    probability:{all:prob(decided),byStat:Object.fromEntries(E.ALL.map(st=>[st,prob(decided.filter(e=>e.st===st))]))},
    calibration:{final:calTable(decided,e=>e.open.final),model:calTable(decided,e=>e.open.p),market:calTable(decided,e=>e.open.pm)},
    bets:{all:sum(picks.filter(p=>["S","A","B"].includes(p.grade))),byGrade:by(picks,p=>p.grade),bySide:by(picks.filter(p=>["S","A","B"].includes(p.grade)),p=>p.side==="o"?"Over":"Under")},
    top10Tuning:t10Tune(opt.top10Live),rankCheck:{calibratedEv:rankCheck(p=>p),calibratedChance:rankCheck(p=>({...p,...p.cal,ath:p.ath,d:p.d})),modelOnly:rankCheck(p=>({...p,...p.ai,ath:p.ath,d:p.d}))},blendNow,
    modelCalibration:params.calib?{byWeek:Object.fromEntries(evalW.map(W=>[W,calBy[W]])),
      heldOut:evalW.map(W=>{const a=decided.filter(e=>e.w===W);return{w:W,n:a.length,raw:score(a,e=>e.open.pRaw),calibrated:score(a,e=>e.open.p),market:score(a,e=>e.open.pm),rankChance:score(a,e=>e.open.rank),final:score(a,e=>e.open.final)}}),
      tables:{raw:calTable(decided,e=>e.open.pRaw),calibrated:calTable(decided,e=>e.open.p),rankChance:calTable(decided,e=>e.open.rank)}}:null};
  const fit=E.fitCut(rows,params);fit.blend=blendNow;fit.calib=calibByStat;
  /* today's model calibration: fitted on every graded line through the latest week (applied to tomorrow's slate only) */
  if(params.calib){const tr=decided.map(e=>({st:e.st,p:e.open.pRaw,y:yOf(e,e.open.l)}));fit.modelCal=fitModelCal(tr)}
  /* each stat's out-of-sample record (model as used, calibrated when on, vs DraftKings), read by confidence */
  fit.statRecord=Object.fromEntries(E.ALL.map(st=>{const P=out.probability.byStat[st];return[st,P?{n:P.n,model:P.model.logLoss,market:P.market.logLoss}:null]}));fit.through=rows.at(-1).d;fit.version=opt.version||null;fit.params=params;
  out.ensembleWeights=fit.w;
  return{out,fit,entries,picks,rows}}
if(process.argv[1]&&process.argv[1].endsWith("backtest.mjs")){
  const cur=loadParams(),over=process.argv[2]&&process.argv[2].startsWith("{")?JSON.parse(process.argv[2]):{};const params={...cur.params,...over};
  const RR=readJSON("data/engine/models/top10rule.json"),liveT=RR&&RR.versions.find(v=>v.id===RR.current);
  const t0=Date.now(),R=run(params,{version:cur.version,top10Live:liveT?{margin:liveT.margin,shrink:liveT.shrink,...(liveT.rel?{rel:liveT.rel}:{}),agree:!!liveT.agree,noTpm:!!liveT.noTpm}:null});writeJSON("data/engine/backtest.json",R.out);writeJSON("data/engine/fit.json",R.fit);
  if(!process.argv.includes("--quiet")){const o=R.out;console.log(JSON.stringify({secs:((Date.now()-t0)/1000).toFixed(1),lines:o.lines,prob:o.probability.all,proj:o.projection.pts,w:o.ensembleWeights,bets:o.bets.byGrade,
    blend:Object.fromEntries(Object.entries(o.blendNow).map(([k,v])=>[k,[v.a,v.b,v.c,v.cZ]])),rank:o.rankCheck},null,1))}}
