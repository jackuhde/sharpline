// Game Top 10 and the game-prediction record (Dec 5 2026). Run with the pregame job (several times a day).
//   data/engine/gametop/latest.json   today's draft, rewritten each run
//   data/engine/gametop/DATE.json     PERMANENT: frozen once, at the first run within 6 hours of the first tip. list = the Game Top 10,
//                                     all = every game prediction (the model's side in each market) at the prices seen then.
//   data/engine/gameresults/DATE.json results, added once each game is final (keyed by pick id); never edits the frozen list.
// Rule and grading: scripts/engine/gamerule.mjs. Lines and scores: ESPN's scoreboard (DraftKings' lines).
import fs from "node:fs";import {createRequire} from "node:module";
import * as GR from "./gamerule.mjs";
const require=createRequire(import.meta.url);const LV=require("../../live.js");
const SPORT=(process.argv.find(x=>x.startsWith("--sport="))||"--sport=nba").slice(8)==="nfl"?"nfl":"nba",SFX=SPORT==="nfl"?"-nfl":"";
const BASE=`https://site.api.espn.com/apis/site/v2/sports/${SPORT==="nfl"?"football/nfl":"basketball/nba"}`,OUTR=process.env.GT_OUT||"data/engine",DIR=`${OUTR}/gametop${SFX}`,RES=`${OUTR}/gameresults${SFX}`;
/* tests: GT_SCOREBOARD=<recorded scoreboard JSON>, GT_NOW=<ISO time>, GT_OUT=<scratch folder> */
const ARGD=process.argv.slice(2).find(x=>/^\d{4}-\d{2}-\d{2}$/.test(x)),NOW=process.env.GT_NOW?new Date(process.env.GT_NOW):new Date(),today=ARGD?ARGD:NOW.toLocaleDateString("en-CA",{timeZone:"America/New_York"});
const readJSON=p=>{try{return JSON.parse(fs.readFileSync(p,"utf8"))}catch(e){return null}};
const writeJSON=(p,o)=>{fs.mkdirSync(p.replace(/\/[^/]+$/,""),{recursive:true});fs.writeFileSync(p,JSON.stringify(o))};
async function board(d){const j=process.env.GT_SCOREBOARD?JSON.parse(fs.readFileSync(process.env.GT_SCOREBOARD,"utf8")):await (await fetch(`${BASE}/scoreboard?dates=${d.replace(/-/g,"")}`)).json();const P=LV.parseScoreboard(j);
  const raw=Object.fromEntries((j.events||[]).map(e=>{const cs=((e.competitions||[])[0]||{}).competitors||[];const ab=s=>((cs.find(x=>x.homeAway===s)||{}).team||{}).abbreviation;return[e.id,{h:ab("home"),a:ab("away")}]}));
  return P.map(e=>({...e,hRaw:raw[e.id]&&raw[e.id].h,aRaw:raw[e.id]&&raw[e.id].a}))}

/* 1. today's list */
const M=readJSON(`data/${SPORT}/gamemodel.json`);const games=await board(today);
/* NFL: usual starting QB out or doubtful on ESPN's injury report -> the model's QB adjustment (data/nfl/gamemodel.json qb) */
/* NBA (Dec 11 2026): regulars Out or Doubtful -> the missing-players adjustment (data/nba/gamemodel.json inj), when its test
   switched it on. GT_INJ (test hook) is a JSON list of athlete ids to treat as out. */
const NBAINJ=SPORT==="nba"&&M.inj&&M.inj.on&&M.inj.teams;
let INJ={};const INJN={};if(process.env.GT_INJ)JSON.parse(process.env.GT_INJ).forEach(id=>INJ[id]="Out");
else if(((SPORT==="nfl"&&M.qb&&M.qb.on)||NBAINJ)&&!process.env.GT_SCOREBOARD){try{const j=await (await fetch(`${BASE}/injuries`)).json();(j.injuries||[]).forEach(t=>(t.injuries||[]).forEach(i=>{const href=((i.athlete||{}).links||[]).map(l=>l.href).find(x=>/\/id\/\d+/.test(x||""))||"",m=href.match(/\/id\/(\d+)/);
  if(m&&/^out|injured reserve|^ir|suspend|doubt/i.test(i.status||"")){INJ[m[1]]=i.status;INJN[m[1]]=(i.athlete||{}).displayName}}))}catch(e){console.log("injuries unavailable")}}
const proj=(h,a)=>{const H=M.R[h],A=M.R[a];if(!H||!A)return null;let hs=M.avg+M.hfa/2+H[0]-A[1],as=M.avg-M.hfa/2+A[0]-H[1];const qbOut=[];
  if(SPORT==="nfl"&&M.qb&&M.qb.on){const o=t=>{const id=M.qb.usual&&M.qb.usual[t];return id&&INJ[id]};if(o(h)){hs+=M.qb.beta;qbOut.push(h)}if(o(a)){as+=M.qb.beta;qbOut.push(a)}}
  const injOut=[];if(NBAINJ){const x=t=>(M.inj.teams[t]||[]).reduce((q,r)=>{const out=!!INJ[r.id];if(out&&r.rate>=.5)injOut.push(r.name||INJN[r.id]||"a regular");return q+r.v*(r.rate-(out?0:1))},0),xh=x(h),xa=x(a);
    hs+=M.inj.bo*xh+M.inj.bp*xa;as+=M.inj.bo*xa+M.inj.bp*xh}
  return{m:hs-as,t:hs+as,hs,as,qbOut,injOut}};
const all=[],skipped=[];
for(const e of games){if(e.state!=="pre"||!e.odds)continue;const P=proj(e.hRaw,e.aRaw);if(!P){skipped.push({gid:e.id,why:"no team ratings"});continue}
  const o=e.odds,L={spH:o.spread.home,spHo:o.spread.homeOdds,spAo:o.spread.awayOdds,tot:o.total.line,ov:o.total.over,un:o.total.under,mlh:o.ml.home,mla:o.ml.away};
  const C=GR.candidates(e.id,e.hRaw,e.aRaw,P,L,M.sdM,M.sdT,M.limits);
  C.list.forEach(c=>all.push({...c,tip:e.date,hs:Math.round(P.hs*10)/10,as:Math.round(P.as*10)/10,qbOut:P.qbOut&&P.qbOut.length?P.qbOut:undefined,injOut:P.injOut&&P.injOut.length?P.injOut:undefined}))}
const RV=(()=>{try{const R=JSON.parse(fs.readFileSync(`data/engine/models/gametop-rule-${SPORT}.json`,"utf8"));return R.versions.find(v=>v.id===R.current)}catch(e){return null}})();
const list=GR.top10(GR.adjust(all,RV&&{shrink:RV.shrink,dropBig:RV.dropBig})).map(c=>({...c,ruleVersion:RV?RV.id:"g1"})),tips=games.map(e=>Date.parse(e.date)).filter(Boolean),firstTip=tips.length?Math.min(...tips):null;
const meta={sport:SPORT,date:today,generated:NOW.toISOString(),rule:GR.RULE,staking:"1 unit flat per pick at the listed price",model:{updated:M.updated,hl:M.hl,trusted:Object.fromEntries(Object.entries(M.markets||{}).map(([k,v])=>[k,!!v.trusted]))},
  backtest:M.top10Backtest||null,skipped};
writeJSON(`${DIR}/latest.json`,{...meta,draft:true,list,all});
const fP=`${DIR}/${today}.json`,inWindow=firstTip&&NOW.getTime()>=firstTip-6*3600e3;
if(list.length&&inWindow&&!fs.existsSync(fP)){writeJSON(fP,{...meta,frozen:NOW.toISOString(),late:NOW.getTime()>firstTip||undefined,note:"Permanent record. Frozen once; results are in data/engine/gameresults.",list,all});console.log(`froze ${fP}: ${list.length} picks, ${all.length} predictions`)}

/* 2. grade frozen nights whose games are final */
fs.mkdirSync(RES,{recursive:true});
for(const f of fs.existsSync(DIR)?fs.readdirSync(DIR).filter(f=>/^\d{4}-\d{2}-\d{2}\.json$/.test(f)):[]){const d=f.slice(0,10),T=readJSON(`${DIR}/${f}`),rP=`${RES}/${f}`,R=readJSON(rP)||{};
  const ids=[...new Set([...(T.all||[]),...(T.list||[])].map(c=>c.id))];if(ids.every(id=>R[id]))continue;
  let G;try{G=d===today?games:await board(d)}catch(e){console.log("scoreboard failed for",d);continue}let n=0;
  for(const c of [...(T.all||[]),...(T.list||[])]){if(R[c.id])continue;const e=G.find(x=>x.id===c.gid);if(!e||!e.completed)continue;R[c.id]={...GR.grade(c,e.homeScore,e.awayScore),gradedAt:NOW.toISOString()};n++}
  if(n){writeJSON(rP,R);console.log(`graded ${n} on ${d}`)}}
/* 3. the running record over every frozen night (read by the app) */
{const nights=(fs.existsSync(DIR)?fs.readdirSync(DIR):[]).filter(f=>/^\d{4}-\d{2}-\d{2}\.json$/.test(f)).map(f=>f.slice(0,10)).sort();const top=[],al=[],byN=[];
  nights.forEach(d=>{const T=readJSON(`${DIR}/${d}.json`),R=readJSON(`${RES}/${d}.json`)||{};const t=(T.list||[]).map(c=>R[c.id]||null),a=(T.all||[]).map(c=>R[c.id]||null);top.push(...t);al.push(...a);byN.push({d,...GR.summary(t)})});
  writeJSON(`${DIR}/record.json`,{updated:NOW.toISOString(),nights,top10:GR.summary(top),allPredictions:GR.summary(al),byNight:byN})}
console.log(`${SPORT} ${today}: ${games.length} games, ${all.length} predictions, game top 10 ${list.length}${fs.existsSync(fP)?" (frozen)":""}, skipped ${skipped.length}`);
