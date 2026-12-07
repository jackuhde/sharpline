// NFL Prop Top 10 tracker (Dec 7 2026). Runs with the pregame job (several times a day) and the NFL data job.
// Each NFL game day (Thursday, Sunday, Monday...) gets its own Top 10, built by the app's own NFL code (nfl.js t10List: sides
// near 50/50 on stats that beat 54% out of sample, one per player, best EV at the -115 stand-in), loaded here in jsdom.
//   data/engine/nfltop/DATE.json    PERMANENT: frozen once, at the first run within 6 hours of that day's first kickoff
//   data/engine/nfltop/results/DATE.json   results, added once each game is final (ESPN box scores, the app's grader)
//   data/engine/nfltop/record.json  the running record, by NFL week and in total (read by the app)
// Never edits a frozen day.
import fs from "node:fs";import path from "node:path";import crypto from "node:crypto";import {JSDOM} from "jsdom";
const ROOT=process.cwd(),OUT=process.env.NT_OUT||"data/engine/nfltop",RES=`${OUT}/results`,NOW=process.env.NT_NOW?new Date(process.env.NT_NOW):new Date();
const etDate=d=>new Date(d).toLocaleDateString("en-CA",{timeZone:"America/New_York"}),today=etDate(NOW);
const rd=p=>{try{return JSON.parse(fs.readFileSync(p,"utf8"))}catch(e){return null}},wr=(p,o)=>{fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,JSON.stringify(o))};
const RULE="the app's NFL Prop Top 10 rule: sides where the model's chance is near 50/50, only stats that beat 54% out of sample, one per player, ranked by EV at a -115 stand-in price (ESPN's free NFL feed has no prop prices). 1 unit flat at -115 for the record.";

/* load the app's NFL code in a headless page; data/ files from the repo, ESPN from the network */
const dom=new JSDOM("<!doctype html><body></body>",{url:"https://sharpline.local/",runScripts:"outside-only",pretendToBeVisual:true});const W=dom.window;
/* tests: NT_FIXTURES = a folder of recorded responses keyed like tests/ui/harness.mjs; NT_NOW = the clock */
const keyOf=u=>{const x=new URL(u);["t","v","_"].forEach(k=>x.searchParams.delete(k));return crypto.createHash("sha1").update(x.toString()).digest("hex").slice(0,16)};
if(process.env.NT_NOW){const off=NOW.getTime()-Date.now(),RD=W.Date;W.Date=class extends RD{constructor(...a){if(!a.length)super(RD.now()+off);else super(...a)}static now(){return RD.now()+off}}}
W.fetch=async(u,o)=>{u=String(u);if(/^https?:\/\/(?!sharpline\.local)/.test(u)){if(process.env.NT_FIXTURES){const f=path.join(process.env.NT_FIXTURES,keyOf(u)+".json");return fs.existsSync(f)?new Response(fs.readFileSync(f),{status:200}):new Response("",{status:404})}return fetch(u,o)}const f=path.join(ROOT,u.replace(/^https:\/\/sharpline\.local\//,"").replace(/\?.*$/,""));
  return fs.existsSync(f)?new Response(fs.readFileSync(f),{status:200,headers:{"content-type":"application/json"}}):new Response("",{status:404})};
W.BETS=[];W.toast=()=>{};W.matchMedia=()=>({matches:false,addEventListener(){},addListener(){}});
for(const f of ["teams.js","rank.js","nfl-model.js","nfl.js"])W.eval(fs.readFileSync(path.join(ROOT,f),"utf8"));
const NFL=W.NFL;let N=NFL.N;
const done=c=>{try{W.close()}catch(e){}process.exit(c)};
try{await NFL.ensure()}catch(e){console.log("NFL data unavailable:",e.message);done(0)}
N=NFL.N;const season=N.season||(N.stats&&N.stats.season),week=N.week;
if(process.env.NT_INJECT)await W.eval(fs.readFileSync(process.env.NT_INJECT,"utf8"));/* tests only: fake prop lines */

/* 1. today's list, frozen once within 6 hours of the first kickoff */
const todays=N.events.filter(e=>etDate(e.date)===today),fP=`${OUT}/${today}.json`;
if(todays.length&&!fs.existsSync(fP)){const first=Math.min(...todays.map(e=>Date.parse(e.date)));
  if(NOW.getTime()>=first-6*3600e3){const pre=todays.filter(e=>e.state==="pre");for(const e of pre){try{await NFL.loadProps(e.id,true)}catch(err){}}
    const ids=new Set(pre.map(e=>e.id)),list=NFL.t10List(NFL.t10Cand().filter(x=>ids.has(x.e.id)));
    if(list.length){const row=(x,i)=>({rank:i+1,id:crypto.createHash("sha1").update([today,x.e.id,x.id,x.st,x.l,x.side].join("|")).digest("hex").slice(0,12),
        ath:x.id,name:x.name,team:x.tid,st:x.st,stat:NFL.SHORT[x.st]||x.st,line:x.l,side:x.side,p:+x.p.toFixed(4),fair:x.fair,price:-115,ev:+((x.p*(1+100/115))-1).toFixed(4),
        evid:x.e.id,game:`${x.e.away.ab} @ ${x.e.home.ab}`,kickoff:x.e.date,home:x.e.home.name,away:x.e.away.name});
      wr(fP,{sport:"nfl",date:today,season,week,frozen:NOW.toISOString(),late:NOW.getTime()>first||undefined,rule:RULE,games:pre.length,note:"Permanent record. Frozen once; results are in data/engine/nfltop/results.",list:list.map(row)});
      console.log(`froze ${fP}: ${list.length} picks from ${pre.length} games`)}
    else console.log(`no qualifying NFL props yet for ${today} (${pre.length} games, props loaded: ${pre.filter(e=>N.props[e.id]).length})`)}}

/* 2. grade frozen days whose games are final */
for(const f of fs.existsSync(OUT)?fs.readdirSync(OUT).filter(f=>/^\d{4}-\d{2}-\d{2}\.json$/.test(f)):[]){const T=rd(`${OUT}/${f}`),rP=`${RES}/${f}`,R=rd(rP)||{};
  const todo=T.list.filter(x=>!R[x.id]);if(!todo.length)continue;let n=0;
  for(const evid of [...new Set(todo.map(x=>x.evid))]){let B=null;try{B=await NFL.summary(evid,0)}catch(e){}if(!B||!B.completed)continue;
    for(const x of todo.filter(y=>y.evid===evid)){const g=NFL._eval.gradeSpec({kind:"prop",sport:"nfl",ath:x.ath,player:x.name,stat:x.st,line:x.line,side:x.side},B);if(!g)continue;
      R[x.id]={res:g.res,detail:g.detail,pl:g.res==="W"?+(100/115).toFixed(4):g.res==="L"?-1:0,gradedAt:NOW.toISOString()};n++}}
  if(n){wr(rP,R);console.log(`graded ${n} on ${f.slice(0,10)}`)}}

/* 3. the record by NFL week and in total */
{const days=(fs.existsSync(OUT)?fs.readdirSync(OUT):[]).filter(f=>/^\d{4}-\d{2}-\d{2}\.json$/.test(f)).map(f=>f.slice(0,10)).sort(),wk={},all=[];
  const S=a=>{const g=a.filter(r=>r&&(r.res==="W"||r.res==="L")),W=g.filter(r=>r.res==="W").length,u=a.reduce((s,r)=>s+(r&&r.pl||0),0);return{picks:a.length,graded:a.filter(r=>r).length,W,L:g.length-W,PV:a.filter(r=>r&&(r.res==="P"||r.res==="V")).length,units:+u.toFixed(2)}};
  days.forEach(d=>{const T=rd(`${OUT}/${d}.json`),R=rd(`${RES}/${d}.json`)||{},rs=T.list.map(x=>R[x.id]||null),k=`${T.season}-${T.week}`;(wk[k]=wk[k]||{season:T.season,week:T.week,days:[],rs:[]});wk[k].days.push({date:d,...S(rs)});wk[k].rs.push(...rs);all.push(...rs)});
  wr(`${OUT}/record.json`,{updated:NOW.toISOString(),rule:RULE,total:S(all),weeks:Object.values(wk).sort((a,b)=>b.season-a.season||b.week-a.week).map(w=>({season:w.season,week:w.week,days:w.days,...S(w.rs)}))})}
console.log(`nfl top 10 ${today}: ${todays.length} games today, week ${week}`);done(0);
