// Walk-forward backtest of the independent engine. Each week is projected with models fitted only on earlier weeks,
// then compared with DraftKings' opening price (what you could bet) and closing price (the market's final estimate).
// Writes data/engine/backtest.json and data/engine/fit.json (the fit used for today's lines).
// Usage: node scripts/engine/backtest.mjs [paramsJSON] [--quiet]   (params override the current model version)
import {E,M,readJSON,writeJSON,wk,loadParams,pass,linesOf,ll} from "./core.mjs";
export function run(params,opt={}){
  const raw=readJSON("data/props-history.json");const {rows}=pass(raw,params);
  const weeks=[...new Set(rows.map(r=>wk(r.d)))].sort((a,b)=>a-b),evalW=weeks.filter(W=>rows.filter(r=>wk(r.d)<W).length>=2500);
  const L={};for(const [id,g] of Object.entries(raw.games))L[id]=linesOf(g);
  const entries=[],proj=[],fits={};
  for(const W of evalW){const fit=E.fitCut(rows.filter(r=>wk(r.d)<W),params);fits[W]=fit;
    for(const r of rows.filter(x=>wk(x.d)===W)){const m={};E.STATS.forEach(s=>{m[s]=E.means(r,s,fit)});
      proj.push({d:r.d,st:m,y:r.y,ath:r.ath,minErr:r.actMin-r.mMean});
      const lines=(L[r.gid]||{})[r.ath];if(!lines)continue;
      for(const [st,x] of Object.entries(lines)){const p=E.pmf(r,st,fit),act=E.val(r.y,st),mm=E.means(r,st,fit),conf=E.confidence(r,st,fit);
        const at=(Ln)=>{const q=E.probAt(p,Ln),n=q.over+q.under||1;return{p:q.over/n,push:q.push}};
        const mPs=Ln=>E.MODELS.map(k=>{const q=E.probAt(E.pmf(r,st,fit,{mu:mm[k]}),Ln),n=q.over+q.under||1;return q.over/n});
        const S=E.summary(p);
        entries.push({d:r.d,w:W,gid:r.gid,ath:r.ath,name:r.name,st,act,mean:mm.F,median:S.median,fair:E.fairLine(p),models:mm,conf:conf.lv,dis:conf.disagree,home:r.home,minProj:r.mMean,minAct:r.actMin,
          open:x.oOpen!=null&&x.uOpen!=null?{l:x.lOpen,o:x.oOpen,u:x.uOpen,pm:M.devig(x.oOpen,x.uOpen)[0],...at(x.lOpen),mPs:mPs(x.lOpen),pmf:p}:null,
          close:x.oClose!=null&&x.uClose!=null?{l:x.lClose,o:x.oClose,u:x.uClose,pm:M.devig(x.oClose,x.uClose)[0],...at(x.lClose)}:null})}}}
  /* k per stat, walk-forward: week W uses opening lines from earlier evaluated weeks */
  const kBy={},yOf=(e,l)=>e.act>l?1:e.act<l?0:null;
  for(const W of evalW){kBy[W]={};for(const st of E.ALL){const tr=entries.filter(e=>e.w<W&&e.st===st&&e.open&&yOf(e,e.open.l)!=null).map(e=>({pAi:e.open.p,pm:e.open.pm,y:yOf(e,e.open.l)}));kBy[W][st]=M.fitK(tr)}}
  /* grades and picks at opening prices */
  const picks=[];for(const e of entries){if(!e.open)continue;const k=kBy[e.w][e.st].k,kN=kBy[e.w][e.st].n;
    const c=M.compare({pmf:e.open.pmf,line:e.open.l,over:e.open.o,under:e.open.u,k,kN,conf:{lv:e.conf},modelPs:e.open.mPs,fresh:"live"});e.cmp=c;
    const b=c.best,y=yOf(e,e.open.l),res=y==null?"P":(b.side==="o"?y:1-y)?"W":"L",pl=res==="P"?0:res==="W"?M.dec(b.price)-1:-1;
    let clv=null;if(e.close&&e.close.l===e.open.l){clv=(b.side==="o"?e.close.pm:1-e.close.pm)-(b.side==="o"?e.open.pm:1-e.open.pm)}
    const A=c.aiBest;let aiClv=null;if(e.close&&e.close.l===e.open.l){aiClv=(A.side==="o"?e.close.pm:1-e.close.pm)-(A.side==="o"?e.open.pm:1-e.open.pm)}
    picks.push({y,aiSide:A.side,aiPrice:A.price,aiP:A.pAi,aiEv:A.evAi,aiNear:M.near50(A.pAi,A.price),aiClv,d:e.d,ath:e.ath,name:e.name,st:e.st,line:e.open.l,side:b.side,price:b.price,p:b.p,pAi:b.pAi,pm:b.pMkt,ev:b.ev,evLo:b.evLo,grade:c.grade,k,res,pl,clv,conf:e.conf,act:e.act,mean:e.mean,near:M.near50(b.pCond,b.price),minErr:e.minAct-e.minProj})}
  /* daily Top 10: Sharpline's strongest own opinions (AI-only EV at the real price), one per player, close to 50/50, not low confidence */
  const top=[];const byDay={};picks.forEach(p=>(byDay[p.d]=byDay[p.d]||[]).push(p));
  for(const [d,a] of Object.entries(byDay)){const seen=new Set();a.filter(p=>p.aiNear&&p.aiEv!=null&&p.conf!=="Low").sort((x,y)=>y.aiEv-x.aiEv).forEach(p=>{if(top.filter(t=>t.d===d).length>=10||seen.has(p.ath))return;seen.add(p.ath);
    const y=p.y,res=y==null?"P":(p.aiSide==="o"?y:1-y)?"W":"L";top.push({...p,side:p.aiSide,price:p.aiPrice,p:p.aiP,ev:p.aiEv,res,pl:res==="P"?0:res==="W"?M.dec(p.aiPrice)-1:-1,clv:p.aiClv,rank:top.filter(t=>t.d===d).length+1})})}
  /* summaries */
  const sum=a=>{const g=a.filter(p=>p.res!=="P"),w=g.filter(p=>p.res==="W").length,pl=a.reduce((s,p)=>s+p.pl,0),cl=a.filter(p=>p.clv!=null);
    return{n:a.length,won:w,lost:g.length-w,winPct:g.length?+(100*w/g.length).toFixed(1):null,roi:a.length?+(100*pl/a.length).toFixed(1):null,units:+pl.toFixed(2),
      predicted:a.length?+(100*a.reduce((s,p)=>s+p.p/(1-0),0)/a.length).toFixed(1):null,clv:cl.length?+(100*cl.reduce((s,p)=>s+p.clv,0)/cl.length).toFixed(2):null}};
  const by=(a,f)=>{const o={};a.forEach(x=>{const k=f(x);(o[k]=o[k]||[]).push(x)});return Object.fromEntries(Object.entries(o).map(([k,v])=>[k,sum(v)]))};
  const accStat={};E.STATS.forEach(s=>{const o={};E.MODELS.concat("F").forEach(mk=>{let ae=0,se=0,b=0;proj.forEach(p=>{const e=p.y[s]-p.st[s][mk];ae+=Math.abs(e);se+=e*e;b+=e});o[mk]={mae:+(ae/proj.length).toFixed(3),rmse:+Math.sqrt(se/proj.length).toFixed(3),bias:+(b/proj.length).toFixed(3)}});accStat[s]=o});
  const prob=(sel,which)=>{const a=entries.filter(e=>e[which]&&e.act!==e[which].l&&(!sel||sel(e)));if(!a.length)return null;let ai=0,mk=0,ba=0,bm=0;a.forEach(e=>{const y=e.act>e[which].l?1:0;ai+=ll(e[which].p,y);mk+=ll(e[which].pm,y);ba+=(e[which].p-y)**2;bm+=(e[which].pm-y)**2});
    return{n:a.length,logLossAI:+(ai/a.length).toFixed(4),logLossMarket:+(mk/a.length).toFixed(4),brierAI:+(ba/a.length).toFixed(4),brierMarket:+(bm/a.length).toFixed(4)}};
  const calib=[[0,.3],[.3,.4],[.4,.45],[.45,.5],[.5,.55],[.55,.6],[.6,.7],[.7,1.01]].map(([lo,hi])=>{const a=entries.filter(e=>e.close&&e.act!==e.close.l&&e.close.p>=lo&&e.close.p<hi);return{range:`${Math.round(lo*100)}-${Math.min(100,Math.round(hi*100))}%`,n:a.length,predicted:a.length?+(100*a.reduce((s,e)=>s+e.close.p,0)/a.length).toFixed(1):null,won:a.length?+(100*a.filter(e=>e.act>e.close.l).length/a.length).toFixed(1):null}});
  const perModel={};E.MODELS.forEach((mk,j)=>{const a=entries.filter(e=>e.open&&e.act!==e.open.l);let s=0;a.forEach(e=>s+=ll(e.open.mPs[j],e.act>e.open.l?1:0));perModel[mk]={n:a.length,logLoss:+(s/a.length).toFixed(4)}});
  /* the distribution checked on its own terms: does 80% of results land in the 10th-90th range, and half above the fair line? */
  const cov=entries.filter(e=>e.open),inRange=cov.filter(e=>{const S=E.summary(e.open.pmf);return e.act>=S.p10&&e.act<=S.p90}).length,overFair=cov.filter(e=>e.act>e.fair).length,underFair=cov.filter(e=>e.act<e.fair).length;
  const dkMae=entries.filter(e=>e.close&&e.st==="pts"),aiMae=dkMae.reduce((a,e)=>a+Math.abs(e.act-e.mean),0)/(dkMae.length||1),mkMae=dkMae.reduce((a,e)=>a+Math.abs(e.act-e.close.l),0)/(dkMae.length||1);
  const selfCheck={n:cov.length,in10to90:+(100*inRange/cov.length).toFixed(1),overFairLine:+(100*overFair/(overFair+underFair)).toFixed(1),pointsMaeAI:+aiMae.toFixed(2),pointsMaeDKline:+mkMae.toFixed(2),pointsN:dkMae.length};
  const fairVsDk=entries.filter(e=>e.close).map(e=>e.fair-e.close.l),gap=fairVsDk.length?+(fairVsDk.reduce((a,b)=>a+Math.abs(b),0)/fairVsDk.length).toFixed(2):null;
  const bets=picks.filter(p=>["S","A","B"].includes(p.grade));
  const out={updated:new Date().toISOString(),version:opt.version||null,params,method:"walk-forward by week; each week priced by models fitted only on earlier weeks; market lines joined after projection",
    weeks:evalW.map(W=>({w:W,from:rows.find(r=>wk(r.d)===W).d,trainRows:rows.filter(r=>wk(r.d)<W).length,k:Object.fromEntries(Object.entries(kBy[W]).map(([s,v])=>[s,v.k]))})),
    playerGames:proj.length,lines:entries.length,projection:accStat,probability:{close:prob(null,"close"),open:prob(null,"open"),byStat:Object.fromEntries(E.ALL.map(s=>[s,prob(e=>e.st===s,"close")]))},
    calibration:calib,perModel,selfCheck,avgFairGapFromDK:gap,
    bets:{all:sum(bets),byGrade:by(picks,p=>p.grade||"none"),bySide:by(bets,p=>p.side==="o"?"Over":"Under"),byStat:by(bets,p=>p.st)},
    allSides:{bySide:by(picks,p=>p.side==="o"?"Over":"Under")},
    top10:{all:sum(top),byRank:by(top,p=>String(p.rank)),top3:sum(top.filter(p=>p.rank<=3)),bottom7:sum(top.filter(p=>p.rank>3)),rank1:sum(top.filter(p=>p.rank===1)),rest:sum(top.filter(p=>p.rank>1)),days:Object.keys(byDay).length,list:top.slice(-60).map(p=>({d:p.d,rank:p.rank,name:p.name,st:p.st,side:p.side,line:p.line,price:p.price,p:+p.p.toFixed(3),ev:+p.ev.toFixed(3),grade:p.grade,res:p.res,act:p.act,mean:+p.mean.toFixed(1)}))}};
  const last=evalW.at(-1),fit=E.fitCut(rows,params),kAll={};
  for(const st of E.ALL){const tr=entries.filter(e=>e.st===st&&e.open&&yOf(e,e.open.l)!=null).map(e=>({pAi:e.open.p,pm:e.open.pm,y:yOf(e,e.open.l)}));kAll[st]=M.fitK(tr)}
  fit.k=Object.fromEntries(Object.entries(kAll).map(([s,v])=>[s,v.k]));fit.kInfo=kAll;fit.through=rows.at(-1).d;fit.version=opt.version||null;fit.params=params;
  return{out,fit,entries,picks,rows}}
if(process.argv[1]&&process.argv[1].endsWith("backtest.mjs")){
  const cur=loadParams(),over=process.argv[2]&&process.argv[2].startsWith("{")?JSON.parse(process.argv[2]):{};const params={...cur.params,...over};
  const t0=Date.now(),R=run(params,{version:cur.version});writeJSON("data/engine/backtest.json",R.out);const F=R.fit;writeJSON("data/engine/fit.json",F);
  if(!process.argv.includes("--quiet"))console.log(JSON.stringify({secs:((Date.now()-t0)/1000).toFixed(1),lines:R.out.lines,prob:R.out.probability.close,open:R.out.probability.open,proj:R.out.projection.pts,perModel:R.out.perModel,bets:R.out.bets.all,top10:R.out.top10.all,self:R.out.selfCheck,k:F.k,w:F.w.pts,kap:F.kap,rho:F.rho},null,1))}
