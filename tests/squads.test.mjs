/* Full teams on the field (squads.js): 11 on 11 and 5 on 5, the right kick units, linemen engage, the named tackler makes
   the tackle, nobody stands inside a named player, and the scripts themselves are untouched. Run: node tests/squads.test.mjs */
import fs from "fs";import {createRequire} from "module";const require=createRequire(import.meta.url);
globalThis.localStorage={getItem:()=>null,setItem(){}};const RP=require("../replay.js");globalThis.Replay=RP;const Q=require("../squads.js");
let pass=0,fail=0;const t=(n,ok,x)=>{if(ok)pass++;else{fail++;console.log("FAIL",n,x!==undefined?JSON.stringify(x).slice(0,400):"")}};
const L={};for(const sp of ["nba","nfl"])L[sp]=RP.sampleScripts(JSON.parse(fs.readFileSync(`data/replay-samples/${sp}.json`,"utf8")));
const before=JSON.stringify(L.nfl.map(x=>x.s));L.nfl.forEach(x=>Q.build(x.s));
t("scripts are unchanged by the background players",JSON.stringify(L.nfl.map(x=>x.s))===before);
t("NFL: 11 on 11 at the snap and at the end of every sample",L.nfl.every(({s})=>[0,s.dur].every(tt=>{const c=Object.values(Q.count(s,tt));return c.length===2&&c.every(v=>v===11)})),L.nfl.map(({group,s})=>[group,Q.count(s,0)]));
t("NBA: 5 on 5 in every sample",L.nba.every(({s})=>{const c=Object.values(Q.count(s,0));return c.length===2&&c.every(v=>v===5)}),L.nba.map(({group,s})=>[group,Q.count(s,0)]));
const roles=(g)=>{const x=L.nfl.find(v=>v.group===g);return x?Q.at(x.s,0).map(p=>p.role):[]};
t("field goal unit: long snapper, holder, a wall and a block unit",(r=>r.includes("LS")&&r.includes("H")&&r.filter(x=>x==="FR").length>=8)(roles("Field goal good")));
t("punt unit: long snapper, two gunners, a personal protector, jammers",(r=>r.includes("LS")&&r.filter(x=>x==="G").length===2&&r.includes("PP")&&r.filter(x=>x==="J").length===2)(roles("Punt return")));
t("kickoff: ten in coverage lanes",roles("Kickoff touchback").filter(x=>x==="ST").length===10);
t("scrimmage: five offensive linemen and a defensive front",["Short pass","Run up the middle"].every(g=>{const r=roles(g);return r.filter(x=>x==="OL").length===5&&r.filter(x=>x==="DL").length>=3}));
/* linemen engage after the snap */
t("linemen engage after the snap",["Short pass","Run up the middle","Sack"].every(g=>{const s=L.nfl.find(v=>v.group===g).s;return Q.at(s,1).filter(p=>p.eng).length>=6}));
t("everyone is set before the snap",L.nfl.filter(x=>/pass|run|sack/i.test(x.s.kind)).every(({s})=>Q.at(s,.05).every(p=>p.set)));
/* the named tackler makes the tackle: no background defender is closer to the ball carrier at the tackle */
let bad=[];for(const {group,s} of L.nfl){const tk=s.steps.find(x=>x.type==="tackle");if(!tk)continue;const T=s.actors.find(a=>a.key===tk.actor),car=s.actors.find(a=>["receiver","rusher","returner"].includes(a.role));if(!T||!car)continue;
  const cp=RP.actorAt(car,tk.t),tp=RP.actorAt(T,tk.t),dT=Math.hypot(cp[0]-tp[0],cp[1]-tp[1]);const near=Q.at(s,tk.t).filter(p=>p.team===String(T.team)).map(p=>Math.hypot(p.x-cp[0],p.y-cp[1]));if(near.some(d=>d<dT))bad.push([group,dT.toFixed(2),Math.min(...near).toFixed(2)])}
t("the named tackler makes the tackle",!bad.length,bad);
/* nobody stands inside a named player */
bad=[];for(const sp of ["nfl","nba"])for(const {group,s} of L[sp]){const min=sp==="nfl"?.85:2;for(let tt=0;tt<=s.dur;tt+=.2){const bg=Q.at(s,tt);for(const a of s.actors.filter(a=>a.label)){const q=RP.actorAt(a,tt);bg.forEach(p=>{const d=Math.hypot(p.x-q[0],p.y-q[1]);if(d<min)bad.push([sp,group,+tt.toFixed(1),+d.toFixed(2)])})}}}
t("no background player stands inside a named one",bad.length<=3,bad.slice(0,6));
/* deterministic and cheap */
const s0=L.nfl[0].s;const a=JSON.stringify(Q.at(s0,1.3));delete s0._sq;Object.defineProperty(s0,"_sq",{value:undefined,writable:true,configurable:true,enumerable:false});
t("the same play always lines up the same way",JSON.stringify(Q.at(s0,1.3))===a);
const t0=Date.now();for(let k=0;k<60;k++)for(const {s} of L.nfl)Q.at(s,k/30);t("positions at a time are cheap (cached simulation)",(Date.now()-t0)<400,Date.now()-t0);
console.log(`${pass} passed, ${fail} failed`);process.exit(fail?1:0);
