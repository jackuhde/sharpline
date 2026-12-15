/* Broadcast scorebug (Dec 14 2026): its numbers match ESPN's play data, scores flip only on scoring plays, it never hides
   the ball or a named player, team-color text is readable, and the ticker lists only scoreboard games.
   Node, no DOM. Run: node tests/scorebug.test.mjs */
import fs from "fs";import {createRequire} from "module";const require=createRequire(import.meta.url);
const MEM={};globalThis.localStorage={getItem:k=>k in MEM?MEM[k]:null,setItem:(k,v)=>{MEM[k]=String(v)},removeItem:k=>{delete MEM[k]}};
const RP=require("../replay.js");globalThis.Replay=RP;const SB=require("../scorebug.js");globalThis.Scorebug=SB;const C=require("../cartoon.js");
let pass=0,fail=0;const t=(n,ok,x)=>{if(ok)pass++;else{fail++;console.log("FAIL",n,x!==undefined?JSON.stringify(x).slice(0,500):"")}};
const fx=f=>JSON.parse(fs.readFileSync("tests/fixtures/"+fs.readdirSync("tests/fixtures").find(x=>f.test(x)),"utf8"));
const NJ=fx(/^play_nba_\d+\.json$/),FJ=fx(/^play_nfl_\d+\.json$/);
const teams=J=>{const c=J.header.competitions[0],H=c.competitors.find(x=>x.homeAway==="home"),A=c.competitors.find(x=>x.homeAway==="away");
  return{homeId:H.team.id,awayId:A.team.id,homeAb:H.team.abbreviation,awayAb:A.team.abbreviation,homeColor:"#"+H.team.color,awayColor:"#"+A.team.color,homeAlt:"#"+H.team.alternateColor,awayAlt:"#"+A.team.alternateColor}};
const NP=NJ.plays,FP=(FJ.drives.previous||[]).flatMap(d=>(d.plays||[]).map(p=>({...p,driveTeam:String(d.team.id)})));
const nT=teams(NJ),fT=teams(FJ);
/* every play of both recorded games */
let bad=[];NP.forEach((p,i)=>{const s=SB.state("nba",NP,i,{teams:nT});if(s.home.post!==p.homeScore||s.away.post!==p.awayScore||s.clock!==p.clock.displayValue||s.period!==p.period.number)bad.push(i)});
t("NBA: score, clock and period match every play",!bad.length,bad.slice(0,5));
bad=[];NP.forEach((p,i)=>{const s=SB.state("nba",NP,i,{teams:nT});const moved=s.home.pre!==s.home.post||s.away.pre!==s.away.post;if(moved!==!!(p.scoringPlay&&p.scoreValue))bad.push([i,p.text])});
t("NBA: the score moves only on scoring plays",!bad.length,bad.slice(0,4));
bad=[];FP.forEach((p,i)=>{const s=SB.state("nfl",FP,i,{teams:fT});if(s.home.post!==p.homeScore||s.away.post!==p.awayScore||s.clock!==p.clock.displayValue||s.period!==p.period.number)bad.push(i)});
t("NFL: score, clock and period match every play",!bad.length,bad.slice(0,5));
bad=[];FP.forEach((p,i)=>{const s=SB.state("nfl",FP,i,{teams:fT});const moved=s.home.pre!==s.home.post||s.away.pre!==s.away.post;if(moved&&!p.scoringPlay)bad.push([i,p.text.slice(0,60)])});
t("NFL: the score moves only on scoring plays",!bad.length,bad.slice(0,4));
bad=[];FP.forEach((p,i)=>{const s=SB.state("nfl",FP,i,{teams:fT}),dd=(p.start||{}).downDistanceText||"";if(p.start&&p.start.down>0&&s.dd&&!/GOAL/.test(s.dd)&&!dd.startsWith(s.dd))bad.push([i,s.dd,dd])
  /* red zone from the spot text: inside the defense's 20 (ESPN's yardsToEndzone is unreliable on some plays) */
  const m=(dd.match(/ at ([A-Z]{2,3}) (\d+)$/)||[]),offAb=p.driveTeam===String(fT.homeId)?fT.homeAb:fT.awayAb,red=!!(p.start&&p.start.down>0&&m[1]&&m[1]!==offAb&&+m[2]<=20);
  if(p.start&&p.start.down>0&&m[1]&&!/timeout/i.test(p.type.text)&&s.red!==red)bad.push([i,"red",dd])});
t("NFL: down and distance and the red zone match the play's start",!bad.length,bad.slice(0,4));
/* samples: the recorded bar state at each sample equals a fresh read of the whole game */
for(const sp of ["nba","nfl"]){const D=JSON.parse(fs.readFileSync(`data/replay-samples/${sp}.json`,"utf8")),L=RP.sampleScripts(D);
  t(`${sp} samples: every sample carries the game's score, clock, period and situation`,L.every((x,i)=>{const b=x.s.bug,p=D.plays[i].play;return b&&b.home.post===p.homeScore&&b.away.post===p.awayScore&&b.clock===p.clock.displayValue&&b.period===p.period.number}));
  /* score flips only on scoring plays, at the scoring moment */
  let ok=true,flips=0;L.forEach(({s})=>{const b=s.bug,T=SB.times(s,b);for(let tt=0;tt<=s.dur;tt+=.1){const v=SB.scoreAt(b,s,tt);const changed=v.home!==(b.home.pre)||v.away!==(b.away.pre);if(changed){flips++;if(!b.scoring||tt<T.score)ok=false}}});
  t(`${sp} samples: the score flips only on scoring plays, at the score`,ok&&flips>0);
  /* the bar never covers the ball or a named player: the scene is framed above it (top view and cartoon) */
  let cov=[];const W=380,H=214,res=SB.barH(H)+Math.round(SB.barH(H)*.12)+2;
  L.forEach(({s},i)=>{for(let tt=0;tt<=s.dur;tt+=.1){const r=C.drawFrame(C.noopCtx(),W,H,s,tt,{reserve:res});if(r.pts.some(p=>p[1]>H-res+.5))cov.push([i,+tt.toFixed(1),"cartoon"]);
    const r2=RP.drawFrame(C.noopCtx(),W,H,s,tt,{reserve:res});if(r2.pts.some(p=>p[1]>H-res+.5))cov.push([i,+tt.toFixed(1),"top"])}});
  t(`${sp} samples: the bar never covers the ball or a named player`,!cov.length,cov.slice(0,6))}
/* contrast: text on every team color reads (3:1 for the bar's large bold text) */
const cols=new Set();for(const f of fs.readdirSync("tests/fixtures/slate").filter(f=>f.endsWith(".json"))){const s=fs.readFileSync("tests/fixtures/slate/"+f,"utf8");for(const m of s.matchAll(/"(?:color|alternateColor)":"([0-9a-fA-F]{6})"/g))cols.add("#"+m[1].toLowerCase())}
["#ffffff","#000000","#c9a227","#888888","#777777","#7f7f7f"].forEach(c=>cols.add(c));
const low=[...cols].filter(c=>SB.contrast(SB.textOn(c),c)<3);t(`team-color text passes contrast on ${cols.size} colors`,cols.size>20&&!low.length,low);
t("a team with no colors gets the black and gold theme",SB.teamColors(null,null).main==="#1c1c1e"&&SB.teamColors(null,null).alt==="#d4af37");
/* ticker: only games from the scoreboard it is given, never the one on screen */
const evs=[{id:"1",state:"in",awayAb:"A",homeAb:"B",awayScore:3,homeScore:4,period:2,clock:"5:00",date:"2026-12-14T00:00Z"},{id:"2",state:"post",awayAb:"C",homeAb:"D",awayScore:90,homeScore:99,date:"2026-12-14T00:00Z"},{id:"3",state:"pre",awayAb:"E",homeAb:"F",date:"2026-12-14T03:00Z"}];
const T=SB.tickerItems("nba",evs,"1");t("ticker: lists only scoreboard games, minus the one playing",T.length===2&&T.every(x=>evs.some(e=>e.id===x.id))&&!T.some(x=>x.id==="1"));
t("ticker: finals say FINAL, live games show the quarter",/FINAL/.test(T[0].text)&&/2ND 5:00/.test(SB.tickerItems("nba",evs)[0].text));
/* no undefined, NaN or null text anywhere on the bar */
const texts=[];const g=new Proxy({},{get:(o,k)=>k==="fillText"||k==="strokeText"?(s)=>texts.push(String(s)):k==="measureText"?(s)=>({width:String(s).length*6}):k==="createLinearGradient"?()=>({addColorStop(){}}):typeof k==="string"&&/^[a-z]/.test(k)&&!["fillStyle","strokeStyle","font","globalAlpha","lineWidth","textAlign","textBaseline","fontStretch"].includes(k)?()=>{}:o[k],set:(o,k,v)=>{o[k]=v;return true}});
for(const sp of ["nba","nfl"]){const D=JSON.parse(fs.readFileSync(`data/replay-samples/${sp}.json`,"utf8"));RP.sampleScripts(D).forEach(({s})=>{for(let tt=0;tt<=s.dur;tt+=.25)SB.draw(g,380,214,s.bug,tt,s,{})})}
t("no undefined, NaN or null text on the bar",texts.length>50&&!texts.some(x=>/undefined|NaN|null/.test(x)),texts.filter(x=>/undefined|NaN|null/.test(x)).slice(0,4));
console.log(`${pass} passed, ${fail} failed`);process.exit(fail?1:0);
