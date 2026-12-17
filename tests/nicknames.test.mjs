/* Nickname looks (Dec 17 2026): the costumes draw for every listed player in every pose without errors, players with
   no nickname look are unchanged, and the setting turns them off. Node, no DOM. Run: node tests/nicknames.test.mjs */
import {createRequire} from "module";const require=createRequire(import.meta.url);
const MEM={};globalThis.localStorage={getItem:k=>k in MEM?MEM[k]:null,setItem:(k,v)=>{MEM[k]=String(v)},removeItem:k=>{delete MEM[k]}};
const C=require("../cartoon.js");let pass=0,fail=0;const t=(n,ok,x)=>{if(ok)pass++;else{fail++;console.log("FAIL",n,x!==undefined?JSON.stringify(x).slice(0,300):"")}};
/* a canvas context that accepts every call and counts them */
function ctx(){let calls=0;const g=new Proxy({},{get:(o,k)=>{if(k==="calls")return calls;if(k in o)return o[k];if(k==="measureText")return()=>({width:10});if(k==="createLinearGradient"||k==="createRadialGradient")return()=>({addColorStop(){}});return(...a)=>{calls++}},set:(o,k,v)=>{o[k]=v;return true}});return g}
const keys=Object.keys(C.SIG);
t("23 players have a nickname look (24 keys: St. Brown is written two ways)",keys.length===24,keys.length);
t("keys are nba:ID or nfl:TEAM:Name",keys.every(k=>/^nba:\d+$/.test(k)||/^nfl:\d+:[A-Z]\.[A-Za-z]+$/.test(k)));
const looks=new Set(Object.values(C.SIG));
t("every look is one of the drawn costumes",[...looks].every(l=>["chef","reaper","crown","ant","alien","laurel","wizard","beard","brow","unicorn","ice","klaw","spida","flames","bucket","watch","arrow","yeti","sun","spotlight","shades","action"].includes(l)),[...looks]);
const clips=Object.keys(C.CLIPS);let errs=[];
for(const k of keys)for(const cl of clips){try{const pose=C.clipPose(cl,.37);C.drawCharacter(ctx(),100,200,120,pose,{face:C.faceFor(k),faceKey:k,color:"#c8102e",sport:k.split(":")[0],facing:-1,number:"1",t:2.1,clip:cl})}catch(e){errs.push(k+" "+cl+": "+e.message)}}
t("every costume draws in every pose",!errs.length,errs.slice(0,3));
/* costumes add drawing for listed players only */
const n=(k,on)=>{C.setSig(on);const g=ctx();C.drawCharacter(g,0,0,100,C.clipPose("idle",0),{face:C.faceFor(k),faceKey:k,color:"#333",sport:k.split(":")[0],t:0,clip:"idle"});return g.calls};
t("Chef Curry's look adds drawing",n("nba:3975",true)>n("nba:3975",false));
t("a player with no nickname look is unchanged",n("nba:999999",true)===n("nba:999999",false));
C.setSig(false);t("the setting turns the looks off",C.sigOf("nba:3975")===null);C.setSig(true);t("and back on",C.sigOf("nba:3975")==="chef");
t("NFL looks match on team and last name",C.sigOf("nfl:12:P.Mahomes")==="spotlight"&&C.sigOf("nfl:33:D.Henry")==="crown");
console.log(`${pass} passed, ${fail} failed`);process.exit(fail?1:0);
