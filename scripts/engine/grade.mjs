// Grades the permanent pick ledger and the Pregame Top 10 against final box scores, explains each result, writes the
// daily postgame report and the rolling audit with diagnostics. Never edits a prediction: results go to separate files,
// and a graded result is never rewritten.
//   data/engine/results/DATE.json   {pickId: result}
//   data/engine/reports/DATE.json   postgame report for the slate (written once all its games are final)
//   data/engine/audit.json          rolling performance, calibration, breakdowns, diagnostics, version comparison
// Runs nightly after scripts/collect-props.mjs. Usage: node scripts/engine/grade.mjs [--dir data/engine]
import fs from "fs";import {E,M,readJSON,writeJSON,ll} from "./core.mjs";
const arg=k=>{const i=process.argv.indexOf(k);return i>0?process.argv[i+1]:null};const DIR=arg("--dir")||"data/engine",HIST=arg("--hist")||"data/props-history.json";
const raw=readJSON(HIST),G=raw.games;const ls=d=>fs.existsSync(d)?fs.readdirSync(d).filter(f=>/^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort():[];
const pct=(a,b)=>b?+(100*a/b).toFixed(1):null,r2=v=>v==null||!isFinite(v)?null:+v.toFixed(2),r4=v=>v==null||!isFinite(v)?null:+v.toFixed(4);
const closeOf=(g,ath,st)=>{for(const p of g.pr||[])if(String(p[0])===ath&&E.DK[p[1]]===st)return{l:p[5],o:p[6],u:p[7]};return null};

function gradeOne(p,g,side,price){const row=g.pl.find(r=>String(r[0])===p.ath);
  if(!row||!row[3])return{res:"V",why:"did not play (void: books refund props on players who don't play)",cat:null};
  const y={pts:row[6],reb:row[7],ast:row[8],tpm:row[9],stl:row[10],blk:row[11]},act=E.val(y,p.st),min=+row[5]||0;
  const res=act===p.line?"P":(side==="o"?act>p.line:act<p.line)?"W":"L",err=act-p.proj,sd=Math.max(.8,((p.p90??p.proj*1.6)-(p.p10??p.proj*.4))/2.56);
  const c=closeOf(g,p.ath,p.st);let clv=null,lineMove=null;
  if(c&&c.o!=null&&p.over!=null){if(c.l===p.line){const pc=M.devig(c.o,c.u)[0],po=M.devig(p.over,p.under)[0];clv=r4((side==="o"?pc:1-pc)-(side==="o"?po:1-po))}else lineMove=r2(side==="o"?c.l-p.line:p.line-c.l)}
  /* why: the first rule that fits; checked against pregame context only for the cause, results only for description */
  const minErr=min-(p.minProj||0),home=String(row[2])===String(g.hid),margin=(home?1:-1)*(g.hs-g.as),start=!!row[4];
  const team=String(row[2]),mates=g.pl.filter(r=>String(r[2])===team&&String(r[0])!==p.ath),newlyOut=mates.filter(r=>!r[3]).map(r=>r[1]);
  const rateP=p.proj/Math.max(1,p.minProj||1),rateA=act/Math.max(1,min);
  let why,cat;const lost=res==="L";
  if(p.ctx&&p.ctx.games<5){why=`thin history (${p.ctx.games} games) going in`;cat="data quality"}
  else if(Math.abs(act-p.line)<=.25*sd){why=`finished ${act} against ${p.line}: inside a quarter of a typical spread`;cat="random variance"}
  else if(Math.abs(margin)>=20&&start&&minErr<=-6){why=`blowout (${margin>0?"won":"lost"} by ${Math.abs(margin)}): played ${min} min, ${Math.round(-minErr)} fewer than projected`;cat="incorrect contextual assumption"}
  else if(Math.abs(minErr)>=8){why=`minutes off: played ${min}, projected ${(p.minProj||0).toFixed(0)}${newlyOut.length?`; ${newlyOut.slice(0,3).join(", ")} sat`:""}`;cat="incorrect contextual assumption"}
  else if(Math.abs(rateA-rateP)>2.2*Math.sqrt(Math.max(rateP,.02)/Math.max(min,1))){why=`minutes as expected (${min}); per-minute ${E.LABEL[p.st]} ${rateA>rateP?"well above":"well below"} his usual`;cat="random variance"}
  else if(Math.abs(err)>1.2*sd){why=`projection ${p.proj} missed by ${r2(err)} with normal minutes`;cat="projection methodology"}
  else{why=`finished ${act}, projection ${p.proj}`;cat=lost?"random variance":null}
  return{res,act,min,start,err:r2(err),absErr:r2(Math.abs(err)),pctErr:p.proj>=3?r2(100*err/p.proj):null,dirRight:(act>p.line)===(p.proj>p.line),beatLine:side==="o"?act>p.line:act<p.line,
    pl:res==="W"?r4(M.dec(price)-1):res==="L"?-1:0,clv,lineMove,minErr:r2(minErr),margin,why,cat:lost||res==="W"?cat:null,gradedAt:new Date().toISOString()}}

/* ---- grade every ledger pick and Top 10 entry whose game is final ---- */
const all=[],tops=[];let newly=0;
for(const f of ls(`${DIR}/picks`)){const d=f.slice(0,10),L=readJSON(`${DIR}/picks/${f}`),rP=`${DIR}/results/${f}`,R=readJSON(rP)||{};let ch=false;
  for(const [gid,LG] of Object.entries(L.games)){const g=G[gid];const fin=g&&g.hs!=null&&g.pl&&g.pl.length;
    for(const p of LG.picks){const side=p.ai?p.ai.side:p.side,price=p.ai?p.ai.price:p.price;
      if(!R[p.id]&&fin){R[p.id]=gradeOne(p,g,side,price);ch=true;newly++}
      all.push({...p,d,side,price,pSide:p.ai?p.ai.p:null,pMktSide:p.pMkt==null?null:(side==="o"?p.pMkt:1-p.pMkt),r:R[p.id]||null})}}
  if(ch)writeJSON(rP,R)}
for(const f of ls(`${DIR}/top10`)){const d=f.slice(0,10),T=readJSON(`${DIR}/top10/${f}`),R=readJSON(`${DIR}/results/${f}`)||{},rP=`${DIR}/results/${f}`;let ch=false;
  for(const t of T.list){const g=G[t.gid];const fin=g&&g.hs!=null;const key="top:"+t.id;
    if(!R[key]&&fin){const led=all.find(x=>x.d===d&&x.ath===t.ath&&x.st===t.st&&x.gid===t.gid)||{};R[key]=gradeOne({...led,...t,line:t.line,proj:t.proj,minProj:led.minProj,over:led.over,under:led.under,p10:led.p10,p90:led.p90,ctx:led.ctx},g,t.side,t.price);ch=true}
    tops.push({...t,d,pSide:t.p,pMktSide:t.pMkt,r:R[key]||null})}
  if(ch)writeJSON(rP,R)}

/* ---- summaries ---- */
const done=a=>a.filter(x=>x.r&&x.r.res!=="V");
function S(a){const g=done(a),dec=g.filter(x=>x.r.res!=="P"),w=dec.filter(x=>x.r.res==="W").length,units=g.reduce((s,x)=>s+x.r.pl,0),cl=g.filter(x=>x.r.clv!=null);
  const pr=dec.filter(x=>x.pSide!=null),llA=pr.reduce((s,x)=>s+ll(x.pSide,x.r.res==="W"?1:0),0),mk=pr.filter(x=>x.pMktSide!=null),llM=mk.reduce((s,x)=>s+ll(x.pMktSide,x.r.res==="W"?1:0),0);
  /* Dec 2 2026 (step 5): sample size in slates and 95% intervals (Wilson for the win rate, normal for ROI per unit) */
  const days=[...new Set(g.map(x=>x.d))].sort(),wl=(k,n)=>{if(!n)return null;const p=k/n,z=1.96,d=1+z*z/n,c=(p+z*z/(2*n))/d,h=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;return[r2(100*(c-h)),r2(100*(c+h))]};
  const pls=g.map(x=>x.r.pl),mu=pls.length?pls.reduce((s,v)=>s+v,0)/pls.length:0,sdv=pls.length>1?Math.sqrt(pls.reduce((s,v)=>s+(v-mu)**2,0)/(pls.length-1)):0,hw=pls.length?1.96*sdv/Math.sqrt(pls.length):0;
  return{n:g.length,slates:days.length,firstDay:days[0]||null,lastDay:days.at(-1)||null,winCi:wl(w,dec.length),roiCi:g.length>1?[r2(100*(mu-hw)),r2(100*(mu+hw))]:null,won:w,lost:dec.length-w,push:g.length-dec.length,winPct:pct(w,dec.length),units:r2(units),roi:g.length?r2(100*units/g.length):null,predicted:pr.length?r2(100*pr.reduce((s,x)=>s+x.pSide,0)/pr.length):null,
    brierAI:pr.length?r4(pr.reduce((s,x)=>s+(x.pSide-(x.r.res==="W"?1:0))**2,0)/pr.length):null,logLossAI:pr.length?r4(llA/pr.length):null,logLossMarket:mk.length?r4(llM/mk.length):null,
    mae:g.length?r2(g.reduce((s,x)=>s+x.r.absErr,0)/g.length):null,rmse:g.length?r2(Math.sqrt(g.reduce((s,x)=>s+x.r.err**2,0)/g.length)):null,clv:cl.length?r2(100*cl.reduce((s,x)=>s+x.r.clv,0)/cl.length):null,clvN:cl.length}}
const by=(a,f)=>{const o={};a.forEach(x=>{const k=f(x);if(k==null)return;(o[k]=o[k]||[]).push(x)});return Object.fromEntries(Object.entries(o).map(([k,v])=>[k,S(v)]))};
const today=new Date().toISOString().slice(0,10),ago=n=>new Date(Date.now()-n*864e5).toISOString().slice(0,10);
const sorted=done(all).sort((a,b)=>a.ts<b.ts?-1:1),lastN=n=>sorted.slice(-n);
const windows=a=>{const s=done(a).sort((x,y)=>x.ts<y.ts?-1:1);const W={last10:S(s.slice(-10)),last25:S(s.slice(-25)),last50:S(s.slice(-50)),last100:S(s.slice(-100)),days7:S(a.filter(x=>x.d>=ago(7))),days14:S(a.filter(x=>x.d>=ago(14))),days30:S(a.filter(x=>x.d>=ago(30))),season:S(a.filter(x=>x.d>="2026-10-01")),allTime:S(a)};
  /* a date window that holds exactly the same graded picks as a shorter one adds nothing: say so instead of repeating it */
  const order=["days7","days14","days30","season","allTime"];order.forEach((k,i)=>{for(let j=0;j<i;j++){const a1=W[order[j]],b1=W[k];if(a1.n&&a1.n===b1.n&&a1.firstDay===b1.firstDay){b1.sameAs=order[j];break}}});
  /* a pick-count window shorter than one slate is one night's noise */
  ["last10","last25","last50","last100"].forEach(k=>{if(W[k].slates<=1&&W[k].n)W[k].oneSlate=true});
  return W};
const band=(v,cuts,lab)=>{for(let i=0;i<cuts.length;i++)if(v<cuts[i])return lab[i];return lab[cuts.length]};
const breakdown=a=>({stat:by(a,x=>E.LABEL[x.st]),side:by(a,x=>x.side==="o"?"Over":"Under"),grade:by(a,x=>x.grade||"none"),confidence:by(a,x=>x.conf),
  evBand:by(a,x=>x.ai&&x.ai.ev!=null?band(x.ai.ev,[0,.05,.1,.2],["below 0","0 to 5%","5 to 10%","10 to 20%","20%+"]):null),discrepancy:by(a,x=>band(Math.abs((x.fair??x.line)-x.line),[1,2,4],["under 1","1 to 2","2 to 4","4+"])),
  homeAway:by(a,x=>x.home?"Home":"Away"),minutes:by(a,x=>band(x.minProj||0,[20,28,34],["under 20","20 to 28","28 to 34","34+"])),team:by(a,x=>x.team),opponent:by(a,x=>x.opp),
  player:Object.fromEntries(Object.entries(by(a,x=>x.name)).filter(([,v])=>v.n>=3).sort((x,y)=>y[1].n-x[1].n).slice(0,25)),type:{Pregame:S(a)}});
const models=a=>{const g=done(a).filter(x=>x.models),o={};E.MODELS.concat("F").forEach(m=>{const e=g.map(x=>x.r.act-x.models[m]);o[m]={n:e.length,mae:e.length?r2(e.reduce((s,v)=>s+Math.abs(v),0)/e.length):null,bias:e.length?r2(e.reduce((s,v)=>s+v,0)/e.length):null}});return o};
const calib=a=>[[0,.4],[.4,.45],[.45,.5],[.5,.55],[.55,.6],[.6,.65],[.65,1.01]].map(([lo,hi])=>{const g=done(a).filter(x=>x.r.res!=="P"&&x.pSide!=null&&x.pSide>=lo&&x.pSide<hi);return{range:`${Math.round(lo*100)}-${Math.min(100,Math.round(hi*100))}%`,n:g.length,predicted:g.length?pct(g.reduce((s,x)=>s+x.pSide,0),g.length):null,won:pct(g.filter(x=>x.r.res==="W").length,g.length)}});
const zOf=d=>{if(d.length<2)return{n:d.length,mean:null,z:0};const mu=d.reduce((s,x)=>s+x,0)/d.length,sd=Math.sqrt(d.reduce((s,x)=>s+(x-mu)**2,0)/(d.length-1))||1e-9;return{n:d.length,mean:r4(mu),z:r2(mu/(sd/Math.sqrt(d.length)))}};
/* ---- diagnostics: flag only what the sample supports, then point at the component ---- */
function diagnose(a,label){const g=done(a).filter(x=>x.r.res!=="P"&&x.pSide!=null),F=[];
  const over=zOf(g.map(x=>(x.r.res==="W"?1:0)-x.pSide));if(over.n>=50&&over.z<-2)F.push({area:"probability calibration",n:over.n,finding:`${label} won ${pct(g.filter(x=>x.r.res==="W").length,g.length)}% against ${pct(g.reduce((s,x)=>s+x.pSide,0),g.length)}% predicted: overconfident`,evidence:over});
  for(const sd of ["o","u"]){const h=g.filter(x=>x.side===sd),z=zOf(h.map(x=>(x.r.res==="W"?1:0)-x.pSide));if(z.n>=50&&z.z<-2)F.push({area:"side bias",n:z.n,finding:`${sd==="o"?"Overs":"Unders"} underperform their predicted chance`,evidence:z})}
  for(const st of E.ALL){const h=g.filter(x=>x.st===st&&x.pMktSide!=null),z=zOf(h.map(x=>ll(x.pSide,x.r.res==="W"?1:0)-ll(x.pMktSide,x.r.res==="W"?1:0)));
    if(z.n>=50&&z.z>2){const bias=zOf(h.map(x=>x.r.err)),mb=zOf(h.map(x=>x.r.minErr)),cats={};h.filter(x=>x.r.res==="L").forEach(x=>{cats[x.r.cat||"none"]=(cats[x.r.cat||"none"]||0)+1});
      const cause=Math.abs(mb.z)>2?`minutes projections are ${mb.mean>0?"too low":"too high"} by ${Math.abs(mb.mean).toFixed(1)} on average`:Math.abs(bias.z)>2?`projections run ${bias.mean>0?"low":"high"} by ${Math.abs(bias.mean).toFixed(2)}`:"no systematic projection or minutes bias: the spread (confidence) is likely too tight";
      F.push({area:"stat",stat:E.LABEL[st],n:z.n,finding:`${E.LABEL[st]}: Sharpline's chances score worse than the book's on these lines`,likelyCause:cause,lossCauses:cats,evidence:{logLossGap:z,projBias:bias,minutesBias:mb}})}}
  const mb=zOf(g.map(x=>x.r.minErr).filter(v=>v!=null));if(mb.n>=100&&Math.abs(mb.z)>3)F.push({area:"minutes model",n:mb.n,finding:`minutes projections are biased ${mb.mean>0?"low":"high"} by ${Math.abs(mb.mean).toFixed(1)}`,evidence:mb});
  return F}
function topDiag(t){const g=done(t).filter(x=>x.r.res!=="P"),F=[];const a=g.filter(x=>x.rank<=3),b=g.filter(x=>x.rank>3);
  if(a.length>=30&&b.length>=70){const ra=a.reduce((s,x)=>s+x.r.pl,0)/a.length,rb=b.reduce((s,x)=>s+x.r.pl,0)/b.length;if(ra<rb-.1)F.push({area:"ranking",finding:`top 3 return ${r2(100*ra)}% vs ${r2(100*rb)}% for ranks 4 to 10: the ranking is not ordering value`,n:g.length})}
  const proj=g.filter(x=>x.r.dirRight).length/(g.length||1),win=g.filter(x=>x.r.res==="W").length/(g.length||1);
  if(g.length>=50&&proj>=.5&&win<.45)F.push({area:"selection",finding:"projections land on the right side of the line more often than the picks win: check price selection and EV thresholds, not the projections",n:g.length});
  return F}
/* ---- version comparison from the shadow predictions (same lines, same outcomes) ---- */
const sh=done(all).filter(x=>x.shadow&&x.r.res!=="P"&&x.pAi!=null);const vc=zOf(sh.map(x=>{const y=x.r.act>x.line?1:0;return ll(x.pAi,y)-ll(x.shadow.pOver,y)}));
const reg=readJSON(`${DIR}/models/registry.json`);
/* ---- daily postgame reports (once every game of the date is final) ---- */
for(const f of ls(`${DIR}/top10`)){const d=f.slice(0,10),rp=`${DIR}/reports/${f}`;if(fs.existsSync(rp))continue;const t=tops.filter(x=>x.d===d),led=all.filter(x=>x.d===d);
  if(!t.length||t.some(x=>!x.r)||led.some(x=>!x.r))continue;const s=S(t),g=done(t).filter(x=>x.r.res!=="P");
  const best=g.filter(x=>x.r.res==="W").sort((a,b)=>Math.abs(b.r.act-b.line)-Math.abs(a.r.act-a.line)).slice(0,3),worst=g.filter(x=>x.r.res==="L").sort((a,b)=>Math.abs(b.r.act-b.line)-Math.abs(a.r.act-a.line)).slice(0,3);
  const cats={};g.filter(x=>x.r.res==="L").forEach(x=>{cats[x.r.cat||"none"]=(cats[x.r.cat||"none"]||0)+1});
  const lessons=[];const lp=S(led);
  if(s.mae!=null&&lp.mae!=null)lessons.push(`Projection error on the Top 10 was ${s.mae} vs ${lp.mae} on all ${lp.n} graded props: ${s.mae>lp.mae?"the list leaned on the less accurate projections":"the list's projections were at least as accurate as the rest"}.`);
  const topCat=Object.entries(cats).sort((a,b)=>b[1]-a[1])[0];if(topCat)lessons.push(`Most losses came from ${topCat[0]} (${topCat[1]} of ${g.filter(x=>x.r.res==="L").length}).${topCat[0]==="random variance"?" One slate is not evidence of a model problem.":""}`);
  if(s.clvN)lessons.push(`Closing-line value ${s.clv>0?"+":""}${s.clv}% over ${s.clvN} picks: ${s.clv>0?"the market moved toward Sharpline's side":"the market moved away from Sharpline's side"}.`);
  else lessons.push(`${t.filter(x=>x.bet).length} of 10 cleared the market check as bets.`);
  writeJSON(rp,{date:d,generated:new Date().toISOString(),staking:"1 unit flat",summary:s,predictedWin:s.predicted,byGrade:by(t,x=>x.grade),byRank:by(t,x=>String(x.rank)),
    bestCalls:best.map(x=>({rank:x.rank,name:x.name,st:E.LABEL[x.st],side:x.side,line:x.line,act:x.r.act,proj:x.proj,why:x.r.why})),worstMisses:worst.map(x=>({rank:x.rank,name:x.name,st:E.LABEL[x.st],side:x.side,line:x.line,act:x.r.act,proj:x.proj,why:x.r.why,cat:x.r.cat})),lessons:lessons.slice(0,3),
    picks:t.map(x=>({rank:x.rank,name:x.name,st:E.LABEL[x.st],side:x.side,line:x.line,price:x.price,p:x.p,grade:x.grade,bet:x.bet,res:x.r.res,act:x.r.act,proj:x.proj,err:x.r.err,clv:x.r.clv,why:x.r.why,cat:x.r.cat}))})}
/* ---- trend: recent 14 days vs before, on log loss vs the market ---- */
const gap=x=>ll(x.pSide,x.r.res==="W"?1:0)-ll(x.pMktSide,x.r.res==="W"?1:0),rec=done(all).filter(x=>x.r.res!=="P"&&x.pMktSide!=null);
const A1=zOf(rec.filter(x=>x.d>=ago(14)).map(gap)),A0=zOf(rec.filter(x=>x.d<ago(14)).map(gap));
let trend="statistically inconclusive";if(A1.n>=150&&A0.n>=150){const se=Math.sqrt(.25/A1.n+.25/A0.n),dz=(A1.mean-A0.mean)/se;trend=dz<-2?"improving":dz>2?"deteriorating":"statistically inconclusive"}
const slates=[...new Set(tops.map(x=>x.d))].sort(),lastSl=slates.slice(-50);
const T=tops,audit={updated:new Date().toISOString(),currentVersion:reg&&reg.current,newlyGraded:newly,
  sample:(()=>{const d=[...new Set(done(all).map(x=>x.d))].sort();const span=d.length?Math.round((Date.parse(d.at(-1))-Date.parse(d[0]))/864e5)+1:0;return{slates:d.length,days:span,first:d[0]||null,last:d.at(-1)||null,small:d.length<14,
    warning:d.length<14?`Small sample: ${d.length} graded slate${d.length===1?"":"s"}${d.length?` (${d[0]}${d.length>1?" to "+d.at(-1):""})`:""}. Results this short are mostly noise; read the 95% intervals, and wait for at least 2 weeks of slates.`:null}})(),
  ledger:{picks:all.length,graded:done(all).length,pending:all.filter(x=>!x.r).length,void:all.filter(x=>x.r&&x.r.res==="V").length,windows:windows(all),breakdown:breakdown(all),models:models(all),calibration:calib(all),diagnostics:diagnose(all,"All Sharpline sides")},
  top10:{slates:slates.length,graded:done(T).length,windows:{...windows(T),last50slates:S(T.filter(x=>lastSl.includes(x.d)))},byRank:by(T,x=>String(x.rank)),byGrade:by(T,x=>x.grade),byStat:by(T,x=>E.LABEL[x.st]),
    rank1:S(T.filter(x=>x.rank===1)),ranks2to10:S(T.filter(x=>x.rank>1)),top3:S(T.filter(x=>x.rank<=3)),bottom7:S(T.filter(x=>x.rank>3)),top5:S(T.filter(x=>x.rank<=5)),bottom5:S(T.filter(x=>x.rank>5)),
    bets:S(T.filter(x=>x.bet)),notBets:S(T.filter(x=>!x.bet)),highConf:S(T.filter(x=>x.conf==="High")),otherConf:S(T.filter(x=>x.conf!=="High")),calibration:calib(T),diagnostics:topDiag(T).concat(diagnose(T,"Top 10 picks"))},
  trend:{label:trend,recent:A1,earlier:A0,note:"log loss of Sharpline's chance minus the book's no-vig chance on the same lines; negative is better"},
  versionCompare:reg?{current:reg.current,against:sh[0]&&sh[0].shadow.v,...vc,note:"positive z: the current version scores worse than its parent on the same graded lines"}:null,
  sampleWarning:done(all).length<500?`Only ${done(all).length} graded props so far. Percentages on samples this small say little about long-run skill.`:null};
writeJSON(`${DIR}/audit.json`,audit);
console.log(`graded ${newly} new; ledger ${audit.ledger.graded}/${audit.ledger.picks}; top10 ${audit.top10.graded}; trend ${trend}`);
