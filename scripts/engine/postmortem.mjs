// Postgame audit (Dec 9 2026). Runs every morning after grading (props-history job). Reads only; writes
//   data/engine/postmortem/DATE.json   last night: every Top 10 and ledger pick vs result, each loss with its cause
//   data/engine/postmortem/latest.json the same night plus the windows and breakdowns below (the app and the report read it)
// Causes for a losing pick (first that applies):
//   minutes   played 6+ minutes off the projection (or didn't play)
//   blowout   final margin 15+ and the pick needed minutes (an Over) that got cut
//   onLine    finished within a quarter of a typical spread of the line (a coin flip that fell the other way)
//   leanOnly  the model's own projection was on the other side; the pick came from calibration alone
//   projMiss  finished more than one typical spread from the projection with normal minutes
//   variance  everything else: the projection was on the right side and the miss was ordinary noise
// Windows: last night, ledger last 7 days, ledger all, last 50 Top 10 picks; season = the walk-forward backtest picks
// (data/engine/backtest.json is summary only, so the season breakdowns are recomputed here from run()).
import fs from "node:fs";import {readJSON,writeJSON,loadParams} from "./core.mjs";import {run} from "./backtest.mjs";
const OUT="data/engine/postmortem",today=new Date().toLocaleDateString("en-CA",{timeZone:"America/New_York"});
const dates=fs.readdirSync("data/engine/picks").filter(f=>/^\d{4}-\d{2}-\d{2}\.json$/.test(f)).map(f=>f.slice(0,10)).sort();
const night=process.argv[2]&&/^\d{4}-\d{2}-\d{2}$/.test(process.argv[2])?process.argv[2]:[...dates].reverse().find(d=>d<today&&fs.existsSync(`data/engine/results/${d}.json`));
const dec=a=>a>0?1+a/100:1+100/Math.abs(a),r3=v=>v==null||!isFinite(v)?null:Math.round(v*1000)/1000;
const outcome=(side,act,line)=>act==null?null:act===line?"P":(side==="o")===(act>line)?"W":"L";

/* ---------- the live ledger: every pick Sharpline saved, joined with its result ---------- */
const rows=[];
for(const d of dates){const P=readJSON(`data/engine/picks/${d}.json`),R=readJSON(`data/engine/results/${d}.json`)||{},T=readJSON(`data/engine/top10/${d}.json`);
  const t10=new Map((T&&T.list||[]).map(x=>[x.gid+"|"+x.ath+"|"+x.st,x]));
  for(const [gid,G] of Object.entries(P&&P.games||{}))for(const p of G.picks||[]){const r=R[p.id];const c=p.cal;if(!c||c.p==null)continue;/* calibrated picks only (from Dec 2); the raw-model picks before that are not comparable */const t=t10.get(gid+"|"+p.ath+"|"+p.st);
    const side=t?t.side:c.side,price=t?t.price:c.price,pp=t?t.p:c.p,res=r?outcome(side,r.act,p.line):null;
    const sd=p.p90!=null&&p.p10!=null?Math.max(.5,(p.p90-p.p10)/2.56):null,gap=p.proj==null?null:side==="o"?p.proj-p.line:p.line-p.proj;
    const agree=p.models?Object.values(p.models).filter(v=>side==="o"?v>p.line:v<p.line).length/Object.keys(p.models).length:null;
    rows.push({d,id:p.id,top10:t?t.rank:null,name:p.name,team:p.team,opp:p.opp,st:p.st,line:p.line,side,price,p:pp,ev:price!=null&&pp!=null?pp*dec(price)-1:null,grade:p.grade,conf:p.conf,
      proj:p.proj,sd,gap,agree,minProj:p.minProj,injury:p.ctx&&p.ctx.injury,version:p.version,ts:p.ts,
      act:r?r.act:null,min:r?r.min:null,minErr:r?r.minErr:null,margin:r?r.margin:null,clv:r?r.clv:null,why:r?r.why:null,res,pl:res==="W"?dec(price)-1:res==="L"?-1:res==="P"?0:null})}}
function cause(x){if(x.res!=="L")return null;if(x.min===0||(x.minErr!=null&&Math.abs(x.minErr)>=6))return"minutes";
  if(x.margin!=null&&Math.abs(x.margin)>=15&&x.side==="o"&&x.minErr!=null&&x.minErr<=-3)return"blowout";
  if(x.sd&&Math.abs(x.act-x.line)<=.25*x.sd)return"onLine";if(x.gap!=null&&x.gap<0)return"leanOnly";
  if(x.sd&&x.proj!=null&&Math.abs(x.act-x.proj)>x.sd)return"projMiss";return"variance"}
rows.forEach(x=>x.cause=cause(x));
const S=a=>{const g=a.filter(x=>x.res==="W"||x.res==="L"),W=g.filter(x=>x.res==="W").length,n=g.length,u=a.reduce((s,x)=>s+(x.pl||0),0),st=a.filter(x=>x.pl!=null).length;
  const pr=g.reduce((s,x)=>s+(x.p||0),0);return{n,W,L:n-W,winPct:n?r3(W/n):null,predicted:n?r3(pr/n):null,units:r3(u),roi:st?r3(u/st):null}};
const by=(a,f)=>{const o={};a.forEach(x=>{const k=f(x);if(k==null)return;(o[k]=o[k]||[]).push(x)});return Object.fromEntries(Object.entries(o).map(([k,v])=>[k,S(v)]))};
const lineB=x=>x.line<5?"under 5":x.line<10?"5-10":x.line<20?"10-20":x.line<30?"20-30":"30+";
const gapB=x=>x.gap==null?null:x.gap<0?"projection on the other side":x.gap<1?"0-1":x.gap<2?"1-2":x.gap<4?"2-4":"4+";
const minB=x=>x.minProj==null?null:x.minProj<20?"under 20 min":x.minProj<28?"20-28 min":"28+ min";
const agB=x=>x.agree==null?null:x.agree>=.99?"all models agree":x.agree>=.6?"most agree":"split or against";
const near=x=>x.p!=null&&x.p>=.4&&x.p<=.6;
const graded=rows.filter(x=>x.res);
const N=graded.filter(x=>x.d===night),T10=graded.filter(x=>x.top10),days7=dates.filter(d=>d<=night).slice(-7);
const ledger={lastNight:S(N),last7:S(graded.filter(x=>days7.includes(x.d))),all:S(graded),top10LastNight:S(N.filter(x=>x.top10)),top10All:S(T10),top10Last50:S(T10.slice(-50)),
  byCause:{lastNight:by(N.filter(x=>x.res==="L"),x=>x.cause),top10All:by(T10.filter(x=>x.res==="L"),x=>x.cause),all:by(graded.filter(x=>x.res==="L"),x=>x.cause)},
  breakdown:{stat:by(graded,x=>x.st),side:by(graded,x=>x.side==="o"?"Over":"Under"),line:by(graded,lineB),grade:by(graded,x=>x.grade),conf:by(graded,x=>x.conf),gap:by(graded,gapB),minutes:by(graded,minB),agreement:by(graded,agB),
    blowout:by(graded,x=>x.margin==null?null:Math.abs(x.margin)>=15?"margin 15+":"closer game"),team:by(graded,x=>x.team),top10Rank:by(T10,x=>x.top10<=3?"1-3":x.top10<=6?"4-6":"7-10"),top10Side:by(T10,x=>x.side==="o"?"Over":"Under"),top10Stat:by(T10,x=>x.st)}};
const tonight={night,top10:N.filter(x=>x.top10).sort((a,b)=>a.top10-b.top10),losses:N.filter(x=>x.res==="L"&&(x.top10||["S","A","B"].includes(x.grade))),all:N.length};

/* ---------- the season: walk-forward backtest picks on the calibrated side ---------- */
let season=null;
if(!process.env.PM_NO_SEASON){const cur=loadParams(),B=run(cur.params,{version:cur.version});const ds=[...new Set(B.picks.map(p=>p.d))].sort(),last=ds[ds.length-1];
  const P=B.picks.filter(p=>p.cal&&p.cal.res&&p.cal.price!=null).map(p=>{const c=p.cal,gap=p.mean==null?null:c.side==="o"?p.mean-p.line:p.line-p.mean;
    return{d:p.d,st:p.st,line:p.line,side:c.side,p:c.p,res:c.res,pl:c.pl,grade:p.grade,gap,price:c.price}});
  const since=n=>{const i=Math.max(0,ds.length-n);return P.filter(p=>p.d>=ds[i])},nr=P.filter(near);
  season={from:ds[0],to:last,picks:P.length,windows:{last7:S(since(7)),last14:S(since(14)),last30:S(since(30)),season:S(P),nearFiftyFifty:S(nr)},
    breakdown:{stat:by(nr,x=>x.st),side:by(nr,x=>x.side==="o"?"Over":"Under"),line:by(nr,lineB),gap:by(nr,gapB),grade:by(P,x=>x.grade),
      sideByStat:Object.fromEntries([...new Set(nr.map(x=>x.st))].map(s=>[s,by(nr.filter(x=>x.st===s),x=>x.side==="o"?"Over":"Under")]))}}}
const out={generated:new Date().toISOString(),night,tonight,ledger,season,causes:{minutes:"played 6+ minutes off the projection",blowout:"final margin 15+ and an Over lost minutes",onLine:"finished within a quarter of a typical spread of the line",leanOnly:"the model's projection was on the other side",projMiss:"more than one typical spread off the projection with normal minutes",variance:"projection on the right side, ordinary miss"}};
/* Top 10 dashboard (Dec 12 2026): every frozen Top 10 pick (data/engine/top10, saved before tip, never rewritten) with its
   own result. Recommended = graded B or better on the market-anchored final chance at the saved price; the rest are the
   shadow list (tracked, not recommended). These are the server's records; picks your phone logged are not in them. */
{const T=[];for(const d of [...dates].filter(d=>d<=night)){const F=readJSON(`data/engine/top10/${d}.json`),R=readJSON(`data/engine/results/${d}.json`)||{};if(!F||!F.list)continue;
    F.list.forEach(x=>{const r=R["top:"+x.id]||null;T.push({d,gid:x.gid,rank:x.rank,st:x.st,side:x.side,price:x.price,p:x.p,ev:x.ev,grade:x.grade,bet:!!x.bet,rule:x.ruleVersion||"r0",frozen:F.frozen,res:r&&r.res,pl:r&&r.pl,clv:r&&r.clv})})}
  const g=T.filter(x=>x.res==="W"||x.res==="L"||x.res==="P"),S=a=>{const n=a.length,W=a.filter(x=>x.res==="W").length,L=a.filter(x=>x.res==="L").length,u=a.reduce((q,x)=>q+(x.pl||0),0),c=a.filter(x=>x.clv!=null),dd=a.map(x=>x.price>0?1+x.price/100:1+100/Math.abs(x.price));
    return{n,W,L,P:n-W-L,winPct:W+L?+(W/(W+L)).toFixed(4):null,predicted:n?+(a.reduce((q,x)=>q+x.p,0)/n).toFixed(4):null,units:+u.toFixed(2),roi:n?+(u/n).toFixed(4):null,avgEv:n?+(a.reduce((q,x)=>q+x.ev,0)/n).toFixed(4):null,
      avgOdds:n?(()=>{const m=dd.reduce((q,x)=>q+x,0)/n;return m>=2?Math.round((m-1)*100):Math.round(-100/(m-1))})():null,clv:c.length?+(c.reduce((q,x)=>q+x.clv,0)/c.length).toFixed(4):null,clvN:c.length}};
  const B=f=>{const o={};g.forEach(x=>{const k=f(x);(o[k]=o[k]||[]).push(x)});return Object.fromEntries(Object.entries(o).sort().map(([k,v])=>[k,S(v)]))};
  const since=n=>{const c=new Date(Date.parse(night+"T12:00:00Z")-(n-1)*864e5).toISOString().slice(0,10);return S(g.filter(x=>x.d>=c))};
  const wk=d=>{const t=new Date(d+"T12:00:00Z"),m=new Date(t);m.setUTCDate(t.getUTCDate()-((t.getUTCDay()+6)%7));return"week of "+m.toISOString().slice(5,10)};
  out.top10Dash={source:"server: frozen pregame Top 10 files and their results",nights:new Set(T.map(x=>x.d)).size,first:T[0]&&T[0].d,last:night,all:S(g),recommended:S(g.filter(x=>x.bet)),shadow:S(g.filter(x=>!x.bet)),
    last7:since(7),last14:since(14),last30:since(30),byGrade:B(x=>x.grade),byStat:B(x=>x.st),bySide:B(x=>x.side==="o"?"Over":"Under"),byOdds:B(x=>x.price<=-130?"-130 or shorter":x.price<-105?"-129 to -106":x.price<=105?"-105 to +105":"+106 or longer"),
    byRank:B(x=>x.rank<=3?"1-3":x.rank<=6?"4-6":"7-10"),
    /* the 2-leg parlay Best Bets shows when nothing is validated: each night's two best-ranked picks in different games */
    parlay2:(()=>{const R2=[];[...new Set(T.map(x=>x.d))].forEach(d=>{const L=T.filter(x=>x.d===d).sort((a,b)=>a.rank-b.rank),two=[];const gs=new Set();L.forEach(x=>{if(two.length<2&&!gs.has(x.gid)){gs.add(x.gid);two.push(x)}});
      if(two.length<2||two.some(x=>!["W","L","P"].includes(x.res)))return;const dd=x=>x.price>0?1+x.price/100:1+100/Math.abs(x.price);
      const pl=two.some(x=>x.res==="L")?-1:two.reduce((q,x)=>q*(x.res==="W"?dd(x):1),1)-1;R2.push({d,res:pl>0?"W":pl<0?"L":"P",pl})});
      const W=R2.filter(x=>x.res==="W").length,L=R2.filter(x=>x.res==="L").length,u=R2.reduce((q,x)=>q+x.pl,0);return{n:R2.length,W,L,units:+u.toFixed(2),roi:R2.length?+(u/R2.length).toFixed(4):null}})(),byWeek:B(x=>wk(x.d)),byRuleVersion:B(x=>x.rule),sport:{nba:S(g)},note:"NFL props have their own weekly record (data/engine/nfltop/record.json)."}}
writeJSON(`${OUT}/${night}.json`,out);writeJSON(`${OUT}/latest.json`,out);
console.log(`postmortem ${night}: ${tonight.all} picks graded, Top 10 ${ledger.top10LastNight.W}-${ledger.top10LastNight.L}; losses by cause`,JSON.stringify(ledger.byCause.lastNight));
