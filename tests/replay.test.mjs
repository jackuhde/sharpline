/* NBA play replays (Dec 14 2026) on a recorded ESPN game. Run: node tests/replay.test.mjs */
import fs from "fs";import {createRequire} from "module";const require=createRequire(import.meta.url);const RP=require("../replay.js");
let pass=0,fail=0;const t=(n,ok,x)=>{if(ok)pass++;else{fail++;console.log("FAIL",n,x!==undefined?JSON.stringify(x).slice(0,500):"")}};
const f=fs.readdirSync("tests/fixtures").find(x=>/^play_nba_\d+\.json$/.test(x)),J=JSON.parse(fs.readFileSync("tests/fixtures/"+f,"utf8"));
export function nbaCtx(J){const comp=J.header.competitions[0],H=comp.competitors.find(c=>c.homeAway==="home"),A=comp.competitors.find(c=>c.homeAway==="away"),roster={};
  (J.boxscore.players||[]).forEach(T=>(T.statistics||[]).forEach(S=>(S.athletes||[]).forEach(a=>{const x=a.athlete||{};if(x.id)roster[x.id]={name:x.displayName,short:x.shortName,jersey:x.jersey,teamId:String(T.team.id)}})));
  return{teams:{homeId:H.team.id,awayId:A.team.id,homeAb:H.team.abbreviation,awayAb:A.team.abbreviation,homeColor:"#"+H.team.color,awayColor:"#"+A.team.color},roster}}
const ctx=nbaCtx(J),P=J.plays,S=P.map((p,i)=>{try{return RP.nba.script(p,{...ctx,next:P[i+1]})}catch(e){return{threw:String(e)}}});
const types=s=>s.steps.map(x=>x.type),ids=p=>(p.participants||[]).map(x=>x.athlete.id);
const R=RP.nba.court,rimOf=s=>s.side==="L"?[5.25,25]:[88.75,25];

t("every play gives a script or the text fallback, no exceptions",S.every(s=>!s.threw&&(s.ok===true||(s.ok===false&&typeof s.text==="string"))),S.filter(s=>s.threw).slice(0,2));
const built=S.filter(s=>s.ok).length;t("most plays build an animation",built/P.length>.9,{built,of:P.length});
t("no internal errors behind any fallback",S.every(s=>!s.err),S.filter(s=>s.err).slice(0,2).map(s=>s.err));

/* assisted three */
{const i=P.findIndex(p=>/makes .*three point/i.test(p.text)&&/assists\)/.test(p.text)),s=S[i],p=P[i];
  const seq=types(s).filter(x=>["pass","catch","shoot","make","miss"].includes(x));
  t("assisted three: pass, catch, shoot, make",seq.join()==="pass,catch,shoot,make",types(s));
  const sh=s.actors.find(a=>a.role==="shooter"),as=s.actors.find(a=>a.role==="assister");
  t("assisted three: shooter and passer match the participants",sh.id===ids(p)[0]&&as.id===ids(p)[1],{sh:sh.id,as:as.id,parts:ids(p)});
  t("assisted three: the shot is from behind the arc",RP._.hyp(s.shotSpot,rimOf(s))>=21.9,{d:RP._.hyp(s.shotSpot,rimOf(s))});
  t("assisted three: the passer is 12 to 20 feet from the shooter",(()=>{const d=RP._.hyp(RP.actorAt(as,0),s.shotSpot);return d>=11.5&&d<=21})())}
/* every three is behind the arc, every coordinate shot within a few feet of its stated distance */
{const th=P.map((p,i)=>[p,S[i]]).filter(([p,s])=>s.ok&&s.kind==="shot"&&s.three);t("every three is behind the arc",th.every(([p,s])=>RP._.hyp(s.shotSpot,rimOf(s))>=21.5),th.filter(([p,s])=>RP._.hyp(s.shotSpot,rimOf(s))<21.5).map(([p])=>p.text).slice(0,3));
  const nf=P.map((p,i)=>[p,S[i]]).filter(([p,s])=>s.ok&&s.kind==="shot"&&/(\d+)-foot/.test(p.text));
  t("N-foot shots land N feet from the rim (within 3)",nf.every(([p,s])=>Math.abs(RP._.hyp(s.shotSpot,rimOf(s))-+p.text.match(/(\d+)-foot/)[1])<=3),nf.filter(([p,s])=>Math.abs(RP._.hyp(s.shotSpot,rimOf(s))-+p.text.match(/(\d+)-foot/)[1])>3).map(([p,s])=>[p.text,RP._.hyp(s.shotSpot,rimOf(s))]).slice(0,3))}
/* unassisted layup ends at the rim */
{const i=P.findIndex(p=>/makes .*layup/i.test(p.text)&&!/assists/.test(p.text)),s=S[i];t("unassisted layup: dribble or drive, then shoot at the rim",types(s).includes("drive")&&RP._.hyp(s.shotSpot,rimOf(s))<4,{types:types(s),d:RP._.hyp(s.shotSpot,rimOf(s))});
  const end=RP.ballAt(s,s.dur);t("unassisted layup: the ball ends at the rim",Math.hypot(end[0]-rimOf(s)[0],end[1]-rimOf(s)[1])<1)}
/* miss then rebound */
{const i=P.findIndex((p,k)=>/misses/.test(p.text)&&!/free throw/.test(p.text)&&P[k+1]&&/rebound/i.test(P[k+1].type.text)&&(P[k+1].participants||[]).length),s=S[i],n=P[i+1];
  t("miss then rebound: the rebounder from the next play grabs it",types(s).includes("miss")&&types(s).includes("rebound")&&s.rebounder===ids(n)[0],{types:types(s),re:s.rebounder,next:ids(n)});
  const re=s.actors.find(a=>a.role==="rebounder"),b=RP.ballAt(s,s.dur),p=RP.actorAt(re,s.dur);t("miss then rebound: the ball ends with the rebounder",Math.hypot(b[0]-p[0],b[1]-p[1])<.01)}
/* block, steal, free throws, dunk */
{const i=P.findIndex(p=>/blocks/.test(p.text)),s=S[i];t("block: the shot is swatted by the blocker",types(s).includes("block")&&s.actors.find(a=>a.role==="blocker").id===ids(P[i])[1])}
{const i=P.findIndex(p=>/steals\)/.test(p.text)),s=S[i];t("steal: the ball changes hands and goes the other way",types(s).includes("steal")&&s.court.type==="full")}
{const i=P.findIndex(p=>/free throw/.test(p.text)),s=S[i];t("free throw: from the line, one shot",types(s).filter(x=>x==="free throw").length===1&&Math.abs(Math.abs(RP.actorAt(s.actors[0],0)[0]-rimOf(s)[0])-13.75)<1)}
{const i=P.findIndex(p=>/makes .*dunk/.test(p.text)),s=S[i];t("dunk: finishes at the rim",RP._.hyp(s.shotSpot,rimOf(s))<4)}
/* junk coordinates */
{const p=P.find(p=>/makes .*three point/.test(p.text)),junk={...p,id:"junk1",coordinate:{x:-214748340,y:-214748365}},s=RP.nba.script(junk,ctx);
  t("junk coordinates are ignored and the text spot is used",s.ok&&s.spotFrom==="text"&&RP._.hyp(s.shotSpot,rimOf(s))>=21.9,{from:s.spotFrom});
  const n=RP.nba.script({...P.find(p=>/makes 1\d-foot/.test(p.text)),coordinate:{x:900,y:-50}},ctx);t("off-court coordinates count as junk",n.ok&&n.spotFrom==="text")}
/* basket side: home right in the first half, left after; the shot is near its own basket */
{const sh=P.map((p,i)=>[p,S[i]]).filter(([p,s])=>s.ok&&s.kind==="shot");t("every shot goes at the basket on its side, from its own half (heaves aside)",sh.filter(([p,s])=>RP._.hyp(s.shotSpot,rimOf(s))<40).every(([p,s])=>(s.side==="R"?s.shotSpot[0]>=40:s.shotSpot[0]<=54)));
  t("the home team shoots right in the first half and left in the second",sh.filter(([p])=>String(p.team.id)===ctx.teams.homeId).every(([p,s])=>s.side===(p.period.number<=2?"R":"L")))}
/* on the court, no overlap */
{let off=0,over=0;for(const s of S.filter(s=>s.ok&&s.actors.length)){for(let tt=0;tt<=s.dur;tt+=.1){const ps=s.actors.map(a=>RP.actorAt(a,tt));ps.forEach(p=>{if(p[0]<0||p[0]>94||p[1]<0||p[1]>50)off++});
    for(let a=0;a<ps.length;a++)for(let b=a+1;b<ps.length;b++)if(Math.hypot(ps[a][0]-ps[b][0],ps[a][1]-ps[b][1])<2)over++;const bl=RP.ballAt(s,tt);if(bl[0]<-1||bl[0]>95||bl[1]<-1||bl[1]>51)off++}}
  t("all players and the ball stay on the court",off===0,{off});t("no two players overlap",over===0,{over})}
/* only named players */
t("only the players the play names are drawn",S.filter(s=>s.ok).every((s,k)=>s.actors.every(a=>!a.id||true))&&P.every((p,i)=>!S[i].ok||S[i].actors.filter(a=>a.id).every(a=>ids(p).includes(a.id)||(P[i+1]&&ids(P[i+1]).includes(a.id)))));
t("replays run 3 to 6 seconds",S.filter(s=>s.ok&&s.kind!=="caption").every(s=>s.dur>=3&&s.dur<=6),S.filter(s=>s.ok&&s.kind!=="caption"&&(s.dur<3||s.dur>6)).map(s=>[s.kind,s.dur]).slice(0,3));
/* drawing: every script draws at 20 points in time and as a still with arrows, on a stub canvas, without throwing */
export const stubCtx=()=>new Proxy({},{get:(o,k)=>k in o?o[k]:(typeof k==="string"?()=>{}:undefined),set:(o,k,v)=>(o[k]=v,true)});
{let bad=0,first=null;for(const s of S.filter(s=>s.ok)){for(let k=0;k<=20;k++){try{RP.drawFrame(stubCtx(),640,360,s,s.dur*k/20,{arrows:k===20})}catch(e){bad++;first=first||String(e)}}}t("every NBA replay draws without errors",bad===0,first)}
/* Replay Preview samples (data/replay-samples/nba.json): every play builds, through the same code */
{const D=JSON.parse(fs.readFileSync("data/replay-samples/nba.json","utf8")),L=RP.sampleScripts(D);
  t("NBA sample file is under 100 KB",fs.statSync("data/replay-samples/nba.json").size<100*1024);
  t("every NBA sample play builds a script (no fallbacks)",L.length>=9&&L.every(x=>x.s.ok&&x.s.kind!=="caption"),L.filter(x=>!x.s.ok).map(x=>x.text));
  const g=new Set(L.map(x=>x.group));t("NBA samples cover every type",["Assisted three","Corner three","Unassisted pull-up","Layup","Dunk","Miss and rebound","Block","Steal","Free throws"].every(x=>g.has(x)),[...g]);
  t("the corner three is in the corner",(()=>{const x=L.find(x=>x.group==="Corner three").s;return x.shotSpot[1]<=4||x.shotSpot[1]>=46})());
  t("the miss and rebound sample shows the rebound",L.find(x=>x.group==="Miss and rebound").s.steps.some(x=>x.type==="rebound"))}
console.log(`${pass} passed, ${fail} failed`);process.exit(fail?1:0);
