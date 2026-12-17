/* Player face looks (Dec 16 2026): data/faces/looks.json and overrides.json hold only valid cartoon options, a user's own
   face edits still win, overrides win over looks, and nobody gets a beard, long hair or a headband without a confident
   detection. Node, no DOM. Run: node tests/faces.test.mjs */
import fs from "fs";import {createRequire} from "module";const require=createRequire(import.meta.url);
const MEM={};globalThis.localStorage={getItem:k=>k in MEM?MEM[k]:null,setItem:(k,v)=>{MEM[k]=String(v)},removeItem:k=>{delete MEM[k]}};
const C=require("../cartoon.js");const P=C.PARTS;
let pass=0,fail=0;const t=(n,ok,x)=>{if(ok)pass++;else{fail++;console.log("FAIL",n,x!==undefined?JSON.stringify(x).slice(0,400):"")}};
const isHex=v=>/^#[0-9a-f]{6}$/i.test(String(v||""));
const LONG=["long","locs","braids","manbun","afro","ponytail","shaggy"],BEARDS=P.facial.filter(f=>f!=="none");
const J=f=>{try{return JSON.parse(fs.readFileSync(f,"utf8"))}catch(e){return null}};
const LK=J("data/faces/looks.json")||{looks:{}},OV=J("data/faces/overrides.json"),RV=J("data/faces/review.json");
/* every value is something the cartoon can draw */
function badFields(L){const bad=[];for(const[k,v]of Object.entries(L)){if(k[0]==="_")continue;
    if(["hair","facial","shape","eyes","brows","accessory"].includes(k)){if(!P[k].includes(v))bad.push(k)}
    else if(k==="hairFam"){if(!C.HAIRFAM[v])bad.push(k)}
    else if(k==="famPick"){if(!P.hair.includes(v)||!Object.values(C.HAIRFAM).some(f=>f.includes(v)&&(!L.hairFam||C.HAIRFAM[L.hairFam].includes(v))))bad.push(k)}
    else if(["skin","hairColor","beardColor"].includes(k)){if(!isHex(v)&&!(P[k]||[]).includes(v))bad.push(k)}
    else if(["hairLen","beardDensity","browThick"].includes(k)){if(!(typeof v==="number"&&v>=0&&v<=1))bad.push(k)}
    else if(k==="calm"){if(typeof v!=="boolean")bad.push(k)}
    else bad.push(k)}return bad}
const lb=Object.entries(LK.looks||{}).map(([k,L])=>[k,badFields(L)]).filter(x=>x[1].length);
t("looks.json: every trait is a valid cartoon option",!lb.length,lb.slice(0,5));
t("looks.json: keys are nba:ID or nfl:TEAM:Name",Object.keys(LK.looks||{}).every(k=>/^nba:\d+$/.test(k)||/^nfl:\d+:.+/.test(k)));
t("overrides.json exists and parses",!!OV&&typeof (OV.players||OV)==="object");
const ob=Object.entries((OV&&OV.players)||{}).map(([k,L])=>[k,badFields(L)]).filter(x=>x[1].length);
t("overrides.json: every fix is a valid cartoon option",!ob.length,ob.slice(0,5));
/* confidence: a beard, long hair or a headband in looks.json only with a confident detection in review.json */
if(RV&&RV.players&&RV.players.length&&LK.thresholds){const T=LK.thresholds,by=Object.fromEntries(RV.players.map(r=>[r.k,r]));
  const weak=Object.entries(LK.looks).filter(([k,L])=>{const r=by[k],c=r&&r.conf||{};
    if(L.facial&&L.facial!=="none"&&!(c.facial>=T.facial))return true;
    if(L.hair&&LONG.includes(L.hair)&&!(c.hair>=T.hair))return true;
    if(L.hairFam==="long"&&!(c.hairFam>=T.hairFam))return true;
    if(L.famPick&&LONG.includes(L.famPick)&&!(c.hairFam>=T.hairFam))return true;
    if(L.accessory==="headband"&&!(c.accessory>=T.headband))return true;return false});
  t("no beard, long hair or headband in looks.json without a confident detection",!weak.length,weak.slice(0,5).map(x=>x[0]));
  t("review.json has a confidence for every chosen hairstyle and facial hair",RV.players.every(r=>!r.look||((!r.look.hair||r.conf.hair!=null)&&(!r.look.facial||r.conf.facial!=null))));
  t("looks.json stats list photos per player, detection shares and confidence",Object.values(LK.stats||{}).every(s=>s.photosPerPlayer!=null&&s.detected&&s.confidence))}
/* the app's rules, with made-up looks */
{C.setLooks({"nba:1":{skin:"#5a3a28",hairColor:"#1a1410",hair:"locs",facial:"beard",shape:"square",eyes:"sleepy",brows:"thick",accessory:"headband",hairLen:.9,beardDensity:.7,browThick:.8},
    "nba:2":{skin:"#e9c4a6",hairColor:"#3a2416"},"nba:3":{skin:"#c68a5f",hairFam:"short"},"nba:4":{skin:"#8a5636",hairFam:"bald"}},
    {"nba:1":{_n:"Test",hair:"cornrows",facial:"goatee"},"nba:5":{hair:"afro",facial:"stubble"}});
  const f1=C.faceFor("nba:1");
  t("every detected trait shows on the cartoon",f1.shape==="square"&&f1.eyes==="sleepy"&&f1.brows==="thick"&&f1.accessory==="headband"&&f1.skin==="#5a3a28"&&f1.hairLen===.9&&f1.browThick===.8);
  t("overrides.json wins over looks.json",f1.hair==="cornrows"&&f1.facial==="goatee");
  t("an override works for a player with no look",C.faceFor("nba:5").hair==="afro"&&C.faceFor("nba:5").facial==="stubble");
  t("a hair family steers the pick to that family",C.HAIRFAM.short.includes(C.faceFor("nba:3").hair)&&C.HAIRFAM.bald.includes(C.faceFor("nba:4").hair));
  C.faces.save("nba:1",{...f1,hair:"mohawk",facial:"none",skin:P.skin[0]});
  t("a user's own edit wins over overrides and looks",C.faceFor("nba:1").hair==="mohawk"&&C.faceFor("nba:1").facial==="none"&&C.faceFor("nba:1").skin===P.skin[0]);
  C.faces.reset("nba:1");t("reset goes back to the override",C.faceFor("nba:1").hair==="cornrows");
  /* nobody gets a beard, long hair or a headband the photos didn't show, whatever the random face would have been */
  const many=[...Array(400)].map((_,i)=>"nba:"+(9000+i)),L={};many.forEach((k,i)=>L[k]=i%2?{skin:"#8a5a40",hairColor:"#111111"}:{skin:"#e0b090",hairFam:"short"});C.setLooks(L,{});
  const fs_=many.map(k=>C.faceFor(k));
  t("no made-up beard on a matched player",fs_.every(f=>f.facial==="none"));
  t("no made-up long hair on a matched player",fs_.every(f=>!LONG.includes(f.hair)));
  t("no made-up headband or goggles on a matched player",fs_.every(f=>f.accessory!=="headband"&&f.accessory!=="goggles"));
  t("players without any look keep the generated face",JSON.stringify(C.faceFor("nba:77777"))===JSON.stringify(C.genFace("nba:77777")));
  C.faces.resetAll();C.setLooks({},{})}
/* the build script's decisions: a beard needs the model and the jaw check to agree */
{const B=await import("../scripts/build-face-looks.mjs");const Q={long:1.5,mid:1.3,round:1.1,square:.9,jawMid:.85,sleepy:.2,roundEye:.35,arch:.03,angle:.05,thick:.03,btLo:.01,btHi:.05,jawDark:.85,jawClean:.95,jawTex:1.6,jawTexLo:1.1,lipDark:.85,hang:.15};
  const clipOf=(hair,facial,o={})=>({hair:{...Object.fromEntries(P.hair.map(h=>[h,.01])),[hair]:.8},facial:{...Object.fromEntries(P.facial.map(h=>[h,.02])),[facial]:.85},headband:{yes:o.hb?.9:.05,no:o.hb?.1:.95},goggles:{yes:.02,no:.98}});
  const m=(x={})=>({skin:[180,130,100],hairRgb:[20,20,20],hairCover:.8,faceRatio:1.3,jaw:.85,eyeAR:.28,browArch:.02,browSlope:.02,browThick:.03,jawDark:.98,jawTex:1,sideDark:.98,lipDark:.98,hang:0,...x});
  const ph=(cl,mm,src="espn")=>({src,w:1,r:{clip:cl,m:mm}});
  const shadow=B.decide({},[ph(clipOf("fade","beard"),m({jawDark:.97,jawTex:1}))],Q).look;
  t("the model alone can't add a beard (a jaw shadow)",shadow.facial!=="beard");
  const real=B.decide({},[ph(clipOf("fade","beard"),m({jawDark:.7,jawTex:1.8})),ph(clipOf("fade","beard"),m({jawDark:.72,jawTex:1.7}),"nba.com")],Q).look;
  t("the model and the jaw check together give a beard",real.facial==="beard"&&real.beardDensity>0);
  const longNo=B.decide({},[ph(clipOf("locs","none"),m({hang:0}))],Q).look;
  t("long hair needs hair seen beside the face",!LONG.includes(longNo.hair)&&longNo.hairFam!=="long");
  const longYes=B.decide({},[ph(clipOf("locs","none"),m({hang:.4})),ph(clipOf("locs","none"),m({hang:.35}),"nba.com")],Q).look;
  t("locs seen in the photos and beside the face give locs",longYes.hair==="locs");
  t("a decided look only uses valid options",!badFields(real).length&&!badFields(longYes).length,[badFields(real),badFields(longYes)])}
console.log(`${pass} passed, ${fail} failed`);process.exit(fail?1:0);
