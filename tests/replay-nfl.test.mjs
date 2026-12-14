/* NFL play replays (Dec 14 2026) on a recorded ESPN game. Run: node tests/replay-nfl.test.mjs */
import fs from "fs";import {createRequire} from "module";const require=createRequire(import.meta.url);const RP=require("../replay.js");
let pass=0,fail=0;const t=(n,ok,x)=>{if(ok)pass++;else{fail++;console.log("FAIL",n,x!==undefined?JSON.stringify(x).slice(0,500):"")}};
const f=fs.readdirSync("tests/fixtures").find(x=>/^play_nfl_\d+\.json$/.test(x)),J=JSON.parse(fs.readFileSync("tests/fixtures/"+f,"utf8"));
const c=J.header.competitions[0],H=c.competitors.find(x=>x.homeAway==="home"),A=c.competitors.find(x=>x.homeAway==="away");
const ctx={teams:{homeId:H.team.id,awayId:A.team.id,homeAb:H.team.abbreviation,awayAb:A.team.abbreviation,homeColor:"#"+H.team.color,awayColor:"#"+A.team.color}};
const P=J.drives.previous.flatMap(d=>d.plays.map(p=>({p,dt:d.team.id})));
const S=P.map(({p,dt})=>{try{return RP.nfl.script(p,{...ctx,driveTeam:dt})}catch(e){return{threw:String(e)}}});
const ty=s=>s.steps.map(x=>x.type),find=re=>P.findIndex(({p})=>re.test(p.text));

t("every play gives a script or the text fallback, no exceptions",S.every(s=>!s.threw&&(s.ok===true||(s.ok===false&&typeof s.text==="string"))),S.filter(s=>s.threw).slice(0,2));
t("every play in this game builds (no fallbacks)",S.every(s=>s.ok),P.filter((x,i)=>!S[i].ok).map(x=>x.p.text).slice(0,3));
/* the result must be exact */
{const bad=[];P.forEach(({p},i)=>{const s=S[i];if(!s.ok||p.end.yardLine==null)return;const b=RP.ballAt(s,s.dur);if(b[0]!==p.end.yardLine||s.end.yardLine!==p.end.yardLine)bad.push([p.text.slice(0,60),b[0],p.end.yardLine])});
  t("for every play with an end spot, the final ball is exactly ESPN's end yard line",!bad.length,bad.slice(0,3))}
t("the shown yardage equals statYardage on every play",P.every(({p},i)=>!S[i].ok||(S[i].end.yards===p.statYardage&&S[i].caption.yards===p.statYardage)));
/* direction: home moves toward 100, away toward 0, in every quarter and after every change of possession */
{let bad=[];P.forEach(({p},i)=>{const s=S[i];if(!s.ok||!["run","pass","passTD","rushTD","scramble"].includes(s.kind)||/penalty/i.test(p.text)||/fumble/i.test(p.text))return;
    if((p.end.yardLine-p.start.yardLine)*s.dir!==p.statYardage)bad.push([p.text.slice(0,60),s.dir,p.start.yardLine,p.end.yardLine,p.statYardage])});
  t("direction is right for both teams on every scrimmage play",!bad.length,bad.slice(0,3));
  const qs=new Set(P.map(x=>x.p.period.number)),teams=new Set(S.filter(s=>s.ok&&s.dir).map(s=>s.offense+":"+s.dir));t("checked across all four quarters and both offenses",qs.size>=4&&teams.size===2,{qs:[...qs],teams:[...teams]});
  const hp=S.filter(s=>s.ok&&s.offense===ctx.teams.homeId),ap=S.filter(s=>s.ok&&s.offense===ctx.teams.awayId);t("home moves toward 100, away toward 0",hp.every(s=>s.dir===1)&&ap.every(s=>s.dir===-1))}
/* passing touchdown */
{const i=find(/pass .*TOUCHDOWN/),s=S[i],p=P[i].p;const seq=ty(s).filter(x=>["snap","drop","throw","catch","run","touchdown"].includes(x));
  t("passing TD: snap, drop, throw, catch, run, touchdown",seq.join()==="snap,drop,throw,catch,run,touchdown",ty(s));
  const qb=s.actors.find(a=>a.role==="passer"),wr=s.actors.find(a=>a.role==="receiver"),m=p.text.match(/(\w\.\w+) pass .* to (\w\.[\w.]+)/);
  t("passing TD: the right passer and receiver",qb.label===m[1].split(".")[1]&&wr.label===m[2].split(".")[1],{qb:qb.label,wr:wr.label,text:p.text.slice(0,60)})}
/* deep right lands deep and right of the line of scrimmage */
{const i=P.findIndex(({p})=>/pass (incomplete )?deep right/.test(p.text)),s=S[i];const th=s.ball.find(b=>b.k==="fly"&&b.t0>=1.4);const tx=th.to[0],tyy=th.to[1];
  t("deep right: lands 15+ yards past the line",(tx-s.los)*s.dir>=15,{tx,los:s.los,dir:s.dir});t("deep right: lands right of center (offense's right)",(tyy-26.65)*s.dir<0,{tyy,dir:s.dir})}
/* interception, sack, no play, field goals */
{const i=find(/INTERCEPTED/),s=S[i],p=P[i].p;const end=RP.ballAt(s,s.dur),d=s.actors.find(a=>a.role==="interceptor");
  t("interception: ends with the defense holding the ball",ty(s).includes("intercept")&&d.team!==s.offense&&s.ball.filter(b=>b.k==="hold").pop().key==="d")}
{const i=find(/sacked at/),s=S[i],p=P[i].p;t("sack: ends behind the line",(p.end.yardLine-s.los)*s.dir<=0&&ty(s).includes("sack"))}
{const i=find(/No Play/),s=S[i],p=P[i].p;t("no play penalty: flag, back to the start spot, then marched to the end spot",s.kind==="penalty"&&s.noPlay&&s.ball[0].at[0]===p.start.yardLine&&RP.ballAt(s,s.dur)[0]===p.end.yardLine&&s.marks.some(m=>m.type==="flag"))}
{const g=P.map((x,i)=>[x.p,S[i]]).filter(([p,s])=>s.kind==="fieldGoal");t("field goals: good or no good matches the text",g.length>=3&&g.every(([p,s])=>s.good===(/is GOOD/i.test(p.text)&&!/no good/i.test(p.text))&&ty(s).includes(s.good?"good":"no good")))}
{const i=find(/punts .* for \d+ yards/),s=S[i];t("punt return: kick, catch, return",["kick","catch","return"].every(x=>ty(s).includes(x)))}
{const i=find(/kicks .* Touchback|kicks.*touchback/i);if(i>=0)t("kickoff touchback",ty(S[i]).includes("touchback"))}
{const i=find(/FUMBLES/),s=S[i];t("fumble: the ball pops loose and is recovered",ty(s).includes("fumble")&&ty(s).includes("recover"))}
{const i=find(/left guard for \d+ yards, TOUCHDOWN/),s=S[i];t("rushing TD: handoff, run, touchdown",["handoff","run","touchdown"].every(x=>ty(s).includes(x)))}
/* only named players, on the field, apart */
{let off=0,over=0;for(const s of S.filter(s=>s.ok))for(let tt=0;tt<=s.dur;tt+=.1){const ps=s.actors.map(a=>RP.actorAt(a,tt));ps.forEach(p=>{if(p[0]<-10||p[0]>110||p[1]<0||p[1]>53.3)off++});
    for(let a=0;a<ps.length;a++)for(let b=a+1;b<ps.length;b++)if(Math.hypot(ps[a][0]-ps[b][0],ps[a][1]-ps[b][1])<1.2)over++}
  t("all players stay on the field",off===0,{off});t("no two players overlap",over===0,{over})}
t("replays run 3 to 6 seconds (caption cards aside)",S.filter(s=>s.ok&&s.kind!=="caption").every(s=>s.dur>=3&&s.dur<=6.2),S.filter(s=>s.ok&&s.kind!=="caption"&&(s.dur<3||s.dur>6.2)).map(s=>[s.kind,s.dur]).slice(0,4));
const stubCtx=()=>new Proxy({},{get:(o,k)=>k in o?o[k]:(typeof k==="string"?()=>{}:undefined),set:(o,k,v)=>(o[k]=v,true)});
{let bad=0,first=null;for(const s of S.filter(s=>s.ok)){for(let k=0;k<=20;k++){try{RP.drawFrame(stubCtx(),640,360,s,s.dur*k/20,{arrows:k===20})}catch(e){bad++;first=first||String(e)}}}t("every NFL replay draws without errors",bad===0,first)}
{const D=JSON.parse(fs.readFileSync("data/replay-samples/nfl.json","utf8")),L=RP.sampleScripts(D);
  t("NFL sample file is under 100 KB",fs.statSync("data/replay-samples/nfl.json").size<100*1024);
  t("every NFL sample play builds a script (no fallbacks)",L.length>=12&&L.every(x=>x.s.ok&&x.s.kind!=="caption"),L.filter(x=>!x.s.ok).map(x=>x.text));
  const g=new Set(L.map(x=>x.group));t("NFL samples cover every type",["Short pass","Deep touchdown pass","Interception","Run up the middle","Rushing touchdown","Sack","Field goal good","Field goal no good","Punt return","Kickoff touchback","Fumble","Penalty"].every(x=>g.has(x)),[...g]);
  t("every NFL sample ends on ESPN's end spot",D.plays.every((x,i)=>RP.ballAt(L[i].s,L[i].s.dur)[0]===x.play.end.yardLine))}
console.log(`${pass} passed, ${fail} failed`);process.exit(fail?1:0);
