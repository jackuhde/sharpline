// Daily independent lines + market comparison + permanent pick ledger + Top 10 freeze.
// Runs after scripts/snapshot-pregame.mjs in the pregame workflow (several times a day).
//   data/engine/lines/latest.json current AI lines for the slate (rewritten each run, timestamped; the permanent copy is the ledger)
//   data/engine/picks/DATE.json   PERMANENT: each game's projections and market comparison frozen at the first run that
//                                 sees its lines before tip. Later runs only add an "updates" entry; originals never change.
//   data/engine/top10/DATE.json   PERMANENT: the Pregame Top 10, frozen at the first run within 6 hours of the first
//                                 tip. Later changes go into "revisions".
// Independence: projections come from engine.js with box scores only. Lines and prices are read afterwards, by market.js.
// Usage: node scripts/engine/daily.mjs [YYYY-MM-DD] [--out dir] [--now ISO] [--offline]
import fs from "fs";import crypto from "crypto";import {createRequire} from "module";
import {E,M,readJSON,writeJSON,loadParams,pass} from "./core.mjs";import {addRead} from "./injlog.mjs";
const PC=createRequire(import.meta.url)("../../props-core.js");
const require=createRequire(import.meta.url);const L=require("../../live.js");
const arg=k=>{const i=process.argv.indexOf(k);return i>0?process.argv[i+1]:null};
const NOW=arg("--now")?new Date(arg("--now")):new Date(),OUT=arg("--out")||"data/engine",offline=process.argv.includes("--offline");
const date=process.argv[2]&&/^\d{4}-\d{2}-\d{2}$/.test(process.argv[2])?process.argv[2]:NOW.toLocaleDateString("en-CA",{timeZone:"America/New_York"});
const BASE="https://site.api.espn.com/apis/site/v2/sports/basketball/nba";
export function writeOnce(p,o){if(fs.existsSync(p))throw new Error("refusing to overwrite permanent record "+p);writeJSON(p,o)}
const idOf=(...a)=>crypto.createHash("sha1").update(a.join("|")).digest("hex").slice(0,12);

const raw=readJSON("data/props-history.json"),cur=loadParams(),reg=readJSON("data/engine/models/registry.json");
const games=Object.values(raw.games),hist=games.filter(g=>g.d<date);/* only games before today: no peeking */
const {state:S,rows}=pass({games:Object.fromEntries(Object.entries(raw.games).filter(([,g])=>g.d<date))},cur.params);
let fit=readJSON("data/engine/fit.json");if(!fit||fit.version!==cur.version||fit.through>=date){const keep=fit?{blend:fit.blend,calib:fit.calib,modelCal:fit.modelCal,statRecord:fit.statRecord}:{};fit=E.fitCut(rows,cur.params);Object.assign(fit,keep);fit.version=cur.version}
/* shadow: the parent version scores the same lines, so the live record can compare versions fairly */
const curV=reg&&reg.versions.find(v=>v.id===reg.current),parV=curV&&curV.parent&&reg.versions.find(v=>v.id===curV.parent);let SH=null;
if(parV){const P={...E.DEFAULTS,...parV.params},sp=pass({games:Object.fromEntries(Object.entries(raw.games).filter(([,g])=>g.d<date))},P);SH={id:parV.id,S:sp.state,fit:E.fitCut(sp.rows,P)}}

/* today's slate */
const snap=readJSON(`data/pregame/${date}.json`,{games:{}});const nameId={};hist.forEach(g=>{nameId[g.h]=String(g.hid);nameId[g.a]=String(g.aid)});
let slate=[],sbOk=false;
if(!offline){try{const j=await (await fetch(`${BASE}/scoreboard?dates=${date.replace(/-/g,"")}`)).json();slate=L.parseScoreboard(j).map(e=>({id:e.id,tip:e.date,hid:String(e.homeId),aid:String(e.awayId),h:e.home,a:e.away,hab:e.homeAb,aab:e.awayAb,state:e.state}));sbOk=true}catch(e){console.log("scoreboard unavailable:",String(e))}}
for(const [id,g] of Object.entries(snap.games||{}))if(!slate.find(x=>x.id===id))slate.push({id,tip:g.tip,hid:nameId[g.h],aid:nameId[g.a],h:g.h,a:g.a,state:Date.parse(g.tip)<=NOW.getTime()?"in":"pre"});
/* injury report (ESPN). If it can't be read, every projection says so and loses confidence. Each read is also logged with its time
   (data/engine/injuries/DATE.json, injlog.mjs) so a future backtest can use only the news known when a list froze. */
let INJ=null;
if(!offline){try{const j=await (await fetch(`${BASE}/injuries`)).json();try{const ip=`${OUT}/injuries/${date}.json`;writeJSON(ip,addRead(readJSON(ip),j,NOW.toISOString(),date))}catch(e){console.log("injury log not saved:",String(e))}INJ={};for(const t of j.injuries||[])for(const x of t.injuries||[]){const a=x.athlete||{};const id=a.id||((a.links||[]).map(l=>(String(l.href).match(/id\/(\d+)/)||[])[1]).find(Boolean));if(id)INJ[String(id)]={status:x.status||(x.type&&x.type.description)||"listed",detail:x.shortComment||(x.details&&x.details.type)||""}}}catch(e){console.log("injuries unavailable:",String(e));INJ=null}}

/* freeze gates: a permanent record is written only from complete data. Every game from yesterday must already be in the
   box-score history, and the game must tip within 12 hours (early-morning lines and stale stats are not frozen). */
const yest=new Date(Date.parse(date+"T12:00:00Z")-864e5).toISOString().slice(0,10),ySnap=readJSON(`data/pregame/${yest}.json`,{games:{}});
const missingYest=Object.keys(ySnap.games||{}).filter(id=>!raw.games[id]||raw.games[id].hs==null);const dataComplete=!missingYest.length;
const statOf=s=>E.DK[s];const out={date,generated:NOW.toISOString(),version:cur.version,fitThrough:fit.through||null,blend:fit.blend||{},calib:fit.calib||{},modelCal:cur.params.calib?fit.modelCal||null:null,statRecord:fit.statRecord||{},data:{boxScoresThrough:hist.reduce((m,g)=>g.d>m?g.d:m,""),scoreboard:sbOk,injuries:INJ?Object.keys(INJ).length:null,linesSnapshot:Object.keys(snap.games||{}).length},games:[]};
const picksP=`${OUT}/picks/${date}.json`,ledger=readJSON(picksP)||{date,note:"Permanent record. Each game is frozen at the first run that saw its lines before tip; later changes are in updates.",games:{}};
const fresh=g=>Date.parse(g.tip)>NOW.getTime()?"live":"started";
for(const g of slate.sort((a,b)=>a.tip<b.tip?-1:1)){if(!g.hid||!g.aid)continue;const sg=(snap.games||{})[g.id],mk={};
  (sg&&sg.main||[]).forEach(r=>{const st=statOf(r[1]);if(st)(mk[String(r[0])]=mk[String(r[0])]||{})[st]={l:r[2],o:r[3],u:r[4],lOpen:r[5],oOpen:r[6],uOpen:r[7]}});
  const G={id:g.id,tip:g.tip,home:g.h,away:g.a,homeAb:g.hab||null,awayAb:g.aab||null,state:fresh(g),linesAt:sg?sg.ts:null,players:[]};
  for(const [team,opp,home] of [[g.hid,g.aid,true],[g.aid,g.hid,false]]){
    const roster=Object.entries(S.pl).filter(([id,P])=>P.team===team&&P.g.filter(x=>!x.dnp).slice(-10).length>=1);
    for(const [ath,P] of roster){const recent=P.g.slice(-10).filter(x=>!x.dnp),avgMin=recent.reduce((s,x)=>s+x.min,0)/(recent.length||1);
      if(!mk[ath]&&(avgMin<10||recent.length<2))continue;
      const inj=INJ&&INJ[ath],ctx={injury:inj&&!/active/i.test(inj.status)?inj.status:null,injuryUnknown:!INJ};
      /* ESPN's status can lag its own note ("Out" with "probable for Tuesday"): treat that as a question, not an absence */
      if(inj&&/^out/i.test(inj.status)&&/probable|expected to play|will play|available/i.test(inj.detail||"")){ctx.injury="Questionable (status Out, note says "+(inj.detail.match(/probable|expected to play|will play|available/i)||[""])[0]+")"}
      else if(inj&&/^out/i.test(inj.status)){G.players.push({ath,name:P.name,team,out:inj.status+(inj.detail?": "+inj.detail:"")});continue}
      const pr=S.project(ath,{team,opp,home,d:date});if(!pr)continue;const lines=E.lineFor(pr,fit,ctx);
      const row={ath,name:P.name,team,opp,home,games:pr.games,min:+pr.mMean.toFixed(1),minC:+pr.minC.toFixed(1),sdMin:+pr.sdMin.toFixed(1),injury:ctx.injury,lines,market:{}};
      for(const [st,x] of Object.entries(mk[ath]||{})){
        /* the canonical record (props-core.js), from the same published distribution the app reads */
        const lbl=Object.keys(E.DK).find(k=>E.DK[k]===st),pm=lines[st].pmf,R=PC.build({player:P.name,team,opponent:opp,stat:lbl,line:x.l,over:x.o,under:x.u,book:"DraftKings",pmf:pm,blend:fit.blend,calib:fit.calib,modelCal:cur.params.calib?fit.modelCal:null,statRecord:fit.statRecord||{},ctx:{games:pr.games,min:pr.mMean,sdMin:pr.sdMin,injury:ctx.injury},ts:NOW.toISOString(),version:cur.version});
        const ai=PC.decide({pOver:R.pOverModel,push:R.push,over:x.o,under:x.u});
        /* near 50/50 (Dec 2 2026): the calibrated chance within 40-60% and BOTH posted prices within about -150 to +150 */
        const both=x.o!=null&&x.u!=null&&x.o>=-150&&x.o<=150&&x.u>=-150&&x.u<=150;
        let shadow=null;if(SH){const sp=SH.S.project(ath,{team,opp,home,d:date});if(sp){const q=E.probAt(E.pmf(sp,st,SH.fit),x.l);shadow={v:SH.id,pOver:+(q.over/((q.over+q.under)||1)).toFixed(4)}}}
        const r4=v=>v==null?null:+v.toFixed(4);
        row.market[st]={l:x.l,o:x.o,u:x.u,lOpen:x.lOpen,pMkt:r4(R.pOverMarket),pAi:r4(R.pOverModel),pFinal:r4(R.pOverFinal),push:r4(R.push),
          side:R.side,price:R.price,ev:r4(R.ev),grade:R.grade,conf:R.confidence.lv,confText:R.confidence.text,confDrivers:R.confidence.drivers||null,why:R.why,
          ai:{side:ai.side,price:ai.price,p:r4(ai.pCond),ev:r4(ai.ev),pRaw:r4(R.pOverModelRaw),near:ai.price!=null&&ai.pCond>=.4&&ai.pCond<=.6&&both},
          cal:R.cal?{side:R.cal.side,price:R.cal.price,p:r4(R.cal.p),ev:r4(R.cal.ev),near:R.cal.price!=null&&R.cal.p>=.4&&R.cal.p<=.6&&both}:null,
          fairVsBook:R.fair_line==null?null:+(R.fair_line-x.l).toFixed(1),shadow,mean:R.model_mean,median:R.model_median,models:lines[st].models}}
      G.players.push(row)}}
  out.games.push(G);
  /* permanent record: freeze each game the first time we see its lines before tip */
  const prows=G.players.filter(p=>p.market&&Object.keys(p.market).length);
  const canFreeze=dataComplete&&Date.parse(g.tip)-NOW.getTime()<=12*3600e3;
  if(prows.length&&G.state==="live"&&canFreeze){const recs=[];prows.forEach(p=>Object.entries(p.market).forEach(([st,m])=>{const id=idOf(date,g.id,p.ath,st,out.version);
      recs.push({id,gid:g.id,ath:p.ath,name:p.name,team:p.team,opp:p.opp,home:p.home,st,line:m.l,over:m.o,under:m.u,proj:m.mean,median:m.median,fair:p.lines[st].fair,p10:p.lines[st].p10,p90:p.lines[st].p90,
        pAi:m.pAi,pMkt:m.pMkt,pFinal:m.pFinal,push:m.push,side:m.side,price:m.price,ev:m.ev,evLo:m.evLo,grade:m.grade,ai:m.ai,cal:m.cal,conf:m.conf,models:m.models,shadow:m.shadow,minProj:p.min,
        ctx:{injury:p.injury,games:p.games,minC:p.minC,sdMin:p.sdMin},version:out.version,ts:NOW.toISOString()})}));
    if(!ledger.games[g.id])ledger.games[g.id]={tip:g.tip,frozen:NOW.toISOString(),picks:recs,updates:{}};
    else{const L0=ledger.games[g.id];recs.forEach(r=>{const o=L0.picks.find(x=>x.st===r.st&&x.ath===r.ath);if(!o){L0.picks.push({...r,lateAdd:true});return}
      if(o.line!==r.line||o.over!==r.over||o.under!==r.under||o.grade!==r.grade)L0.updates[o.id]={ts:r.ts,line:r.line,over:r.over,under:r.under,pAi:r.pAi,ev:r.ev,grade:r.grade}})}}}
writeJSON(picksP,ledger);
/* Pregame Top 10 (Dec 2 2026 rule): the ten sides with the best calibrated chance against their actual price, one per player,
   calibrated chance 40-60% and BOTH posted prices within about -150 to +150, not low confidence, no injury, games not started.
   Calibrated chance = the market blended with the calibrated model by the ungated walk-forward fit (props-core build: cal).
   The model alone is shown next to the market's view, never used to rank. A pick is a bet only if the market-anchored final
   chance grades B or better at the price; every other pick is labeled unproven. (The old rule ranked by the model alone, which
   picked the props where the model was most wrong.) */
/* the live version of the rule (scripts/engine/top10rule.mjs tunes it automatically): margin = projection must sit this far on
   the pick's side of the line; shrink = share of the calibrated chance's gap from the no-vig chance kept for ranking */
const T10R=(()=>{const R=readJSON("data/engine/models/top10rule.json"),v=R&&R.versions.find(x=>x.id===R.current);return v?{id:v.id,margin:v.margin,rel:v.rel||0,shrink:v.shrink,agree:!!v.agree,noTpm:!!v.noTpm}:{id:"r1",margin:0,rel:0,shrink:1,agree:false,noTpm:false}})();
const cand=[];out.games.filter(g=>g.state==="live").forEach(g=>g.players.forEach(p=>Object.entries(p.market||{}).forEach(([st,m])=>{const c=m.cal;if(!c||c.ev==null||!c.near||m.conf==="Low"||p.injury)return;
  const gap=m.mean==null?null:c.side==="o"?m.mean-m.l:m.l-m.mean;if((T10R.margin>0||T10R.rel>0)&&(gap==null||gap<T10R.margin||gap<T10R.rel*m.l))return;
  if(T10R.noTpm&&st==="tpm")return;if(T10R.agree){const M4=["A","B","C","D"].map(k=>m.models&&m.models[k]).filter(v=>v!=null);if(M4.length<4||!M4.every(v=>c.side==="o"?v>m.l:v<m.l))return}
  const so=v=>v==null?null:+(c.side==="o"?v:1-v).toFixed(4),aiSame=m.ai&&m.ai.side===c.side;
  cand.push({gid:g.id,ath:p.ath,name:p.name,st,team:p.team,opp:p.opp,line:m.l,side:c.side,price:c.price,p:c.p,ev:c.ev,rankBy:"calibrated chance vs price",
    pModel:so(m.pAi),evModel:aiSame?m.ai.ev:null,pMkt:so(m.pMkt),pFinal:so(m.pFinal),evFinal:m.side===c.side?m.ev:null,
    grade:m.grade,conf:m.conf,proj:m.mean,fair:p.lines[st].fair,models:m.models,gap:gap==null?null:+gap.toFixed(2),
    evRank:(()=>{const q=so(m.pMkt);if(q==null||T10R.shrink===1)return c.ev;const pa=q+T10R.shrink*(c.p-q),d=c.price>0?1+c.price/100:1+100/Math.abs(c.price);return+(pa*d-1).toFixed(4)})()})})));
const seen=new Set(),top=[];cand.sort((a,b)=>b.evRank-a.evRank).forEach(c=>{if(top.length>=10||seen.has(c.ath))return;seen.add(c.ath);const bet=c.evFinal!=null&&["S","A","B"].includes(c.grade);
  top.push({...c,rank:top.length+1,id:idOf(date,c.gid,c.ath,c.st,out.version),bet,unproven:!bet,ruleVersion:T10R.id})});
out.top10=top;
const RULE=`ranked by calibrated chance against the actual price${T10R.shrink!==1?` (keeping ${Math.round(T10R.shrink*100)}% of its gap from the no-vig price)`:""}, one per player, calibrated chance 40-60% and both prices about -150 to +150, not low confidence${T10R.margin>0?`, the model projection at least ${T10R.margin} on the side of the pick`:""}${T10R.rel>0?`, the model projection at least ${Math.round(T10R.rel*100)}% of the line on the side of the pick`:""}${T10R.agree?", all four sub-models on the side of the pick":""}${T10R.noTpm?", no 3-pointers":""}; bet = the market-anchored final chance grades B or better, otherwise unproven; rule version ${T10R.id}, tuned automatically`;
const firstTip=slate.filter(g=>g.hid).map(g=>Date.parse(g.tip)).sort((a,b)=>a-b)[0],tP=`${OUT}/top10/${date}.json`;
/* freeze: the first run within 6 hours of the first tip. If every run in that window was missed (Dec 1: GitHub skipped the
   evening runs), the first later run still freezes, from games not yet started, marked late. */
const inWindow=firstTip&&NOW.getTime()>=firstTip-6*3600e3;
out.top10Gate={firstTip:firstTip?new Date(firstTip).toISOString():null,inWindow:!!inWindow,dataComplete,candidates:top.length};
/* missing box scores from yesterday block the freeze until 1 hour before the first tip; after that it freezes, flagged */
const topOk=dataComplete||(firstTip&&NOW.getTime()>=firstTip-3600e3);out.top10Gate.topOk=!!topOk;
if(top.length&&firstTip&&topOk&&inWindow){if(!fs.existsSync(tP))writeOnce(tP,{date,frozen:NOW.toISOString(),version:out.version,staking:"1 unit flat per pick at the listed price",rule:RULE,late:NOW.getTime()>firstTip||undefined,dataIncomplete:dataComplete?undefined:missingYest.length,list:top,revisions:[]});
  else{const T=readJSON(tP);const now=top.map(x=>x.id).join(),last=(T.revisions.at(-1)||{ids:T.list.map(x=>x.id)}).ids.join();if(now!==last){T.revisions.push({ts:NOW.toISOString(),ids:top.map(x=>x.id),list:top});fs.writeFileSync(tP,JSON.stringify(T))}}}
out.top10Frozen=fs.existsSync(tP);out.data.complete=dataComplete;out.data.missingYesterday=missingYest.length;
writeJSON(`${OUT}/lines/latest.json`,out);
console.log(`${date}: ${out.games.length} games, ${out.games.reduce((s,g)=>s+g.players.length,0)} players, ${cand.length} candidate sides, top10 ${top.length}${out.top10Frozen?" (frozen)":""}, ledger games ${Object.keys(ledger.games).length}`);
