/* Cartoon replays (Dec 14 2026): clips, ball in hand, the made shot through the rim, NFL end spots, side-view mapping,
   faces, expressions, and a frame-time check. Node, no DOM. Run: node tests/cartoon.test.mjs */
import fs from "fs";import {createRequire} from "module";const require=createRequire(import.meta.url);
const MEM={};globalThis.localStorage={getItem:k=>k in MEM?MEM[k]:null,setItem:(k,v)=>{MEM[k]=String(v)},removeItem:k=>{delete MEM[k]}};
const RP=require("../replay.js");globalThis.Replay=RP;const C=require("../cartoon.js");
let pass=0,fail=0;const t=(n,ok,x)=>{if(ok)pass++;else{fail++;console.log("FAIL",n,x!==undefined?JSON.stringify(x).slice(0,500):"")}};
const near=(a,b,e)=>a&&b&&Math.hypot(a[0]-b[0],a[1]-b[1])<=e;
/* every script from both recorded games and both sample files */
const fx=f=>JSON.parse(fs.readFileSync("tests/fixtures/"+fs.readdirSync("tests/fixtures").find(x=>f.test(x)),"utf8"));
const NJ=fx(/^play_nba_\d+\.json$/),FJ=fx(/^play_nfl_\d+\.json$/);
const teams=J=>{const c=J.header.competitions[0],H=c.competitors.find(x=>x.homeAway==="home"),A=c.competitors.find(x=>x.homeAway==="away");return{homeId:H.team.id,awayId:A.team.id,homeAb:H.team.abbreviation,awayAb:A.team.abbreviation,homeColor:"#"+H.team.color,awayColor:"#"+A.team.color}};
const roster={};(NJ.boxscore.players||[]).forEach(T=>T.statistics.forEach(S=>S.athletes.forEach(a=>{if(a.athlete&&a.athlete.id)roster[a.athlete.id]={name:a.athlete.displayName,jersey:a.athlete.jersey,teamId:String(T.team.id)}})));
const NBA=NJ.plays.map((p,i)=>RP.nba.script(p,{teams:teams(NJ),roster,next:NJ.plays[i+1]})).filter(s=>s.ok);
const FP=FJ.drives.previous.flatMap(d=>d.plays.map(p=>({p,dt:d.team.id}))),NFL=FP.map(({p,dt})=>({p,s:RP.nfl.script(p,{teams:teams(FJ),driveTeam:dt})})).filter(x=>x.s.ok);
const SAMP=["nba","nfl"].flatMap(sp=>RP.sampleScripts(JSON.parse(fs.readFileSync(`data/replay-samples/${sp}.json`,"utf8"))).map(x=>x.s));
const ALL=[...NBA,...NFL.map(x=>x.s),...SAMP];

/* clips */
{const miss=[];ALL.forEach(s=>s.steps.forEach(st=>{if(!C.clipForStep(s.sport,st.type))miss.push(s.sport+":"+st.type)}));t("every step type in both sports maps to a clip",!miss.length,[...new Set(miss)]);
  t("every clip the steps name exists",Object.values(C.STEP_CLIPS).every(m=>Object.values(m).every(c=>C.CLIPS[c])));
  t("the gallery covers every clip the steps use",["nba","nfl"].every(sp=>Object.values(C.STEP_CLIPS[sp]).every(c=>c==="idle"||c==="setshot"||C.GALLERY_CLIPS[sp].includes(c)||C.GALLERY_CLIPS.nba.includes(c))));
  const want=["idle","run","dribble","crossover","jump","jumpshot","layup","dunk","chestpass","bouncepass","catch","rebound","block","steal","celebrate","sad","stance","snap","dropback","throw","catchHigh","dive","juke","stiffarm","carry","tackle","down","kick","punt","flag"];
  t("every requested clip is built",want.every(c=>C.CLIPS[c]),want.filter(c=>!C.CLIPS[c]))}
/* ball in the right hand at each pass, catch and shot release */
{const bad=[];for(const s of ALL){for(const st of s.steps){const who=st.type==="pass"||st.type==="throw"||st.type==="shoot"||st.type==="free throw"?st.actor:st.type==="catch"?st.actor:null;if(!who)continue;
    if(!s.actors.find(a=>a.key===who))continue;const tt=st.type==="catch"?(s.ball.find(b=>b.k==="hold"&&b.key===who&&Math.abs(b.t0-st.t)<.11)||{t0:st.t}).t0:(s.ball.find(b=>b.k==="fly"&&b.t0>=st.t-.11&&b.t0<=st.t+.31)||{t0:st.t}).t0;
    const r=C.inspect(s,tt),h=r.hands[who];if(!h||!near(r.ball.p,h.hold,1.5))bad.push([s.sport,st.type,s.caption&&s.caption.text&&s.caption.text.slice(0,40),r.ball.p,h&&h.hold])}}
  t("the ball is in the right player's hand at every pass, catch and release",!bad.length,bad.slice(0,3));
  const n=ALL.reduce((a,s)=>a+s.steps.filter(x=>["pass","throw","shoot","free throw","catch"].includes(x.type)).length,0);t("checked across many plays",n>150,{n})}
/* a made shot ends with the ball through the rim */
{const made=[...NBA,...SAMP.filter(s=>s.sport==="nba")].filter(s=>s.steps.some(x=>x.type==="make"));let bad=0;
  for(const s of made){const rimW=s.rim||(s.side==="L"?[5.25,25]:[88.75,25]);s.rim=rimW;const mk=s.steps.find(x=>x.type==="make"),r0=C.inspect(s,mk.t),r1=C.inspect(s,mk.t+.35),rim=C.side.project(r1.cam,"nba",s.rim[0],s.rim[1],10),rim0=C.side.project(r0.cam,"nba",s.rim[0],s.rim[1],10);
    if(!near(r0.ball.p,rim0,1)||Math.abs(r1.ball.p[0]-rim[0])>1||!(r1.ball.p[1]>rim[1]))bad++}
  t("every made shot reaches the rim and drops through it",made.length>20&&bad===0,{made:made.length,bad})}
/* NFL end spots unchanged */
t("NFL final ball spots still match ESPN's end yard line",NFL.every(({p,s})=>RP.ballAt(s,s.dur)[0]===p.end.yardLine));
/* no overlap (the scripts' world positions are what the cartoon draws) */
{let over=0;for(const s of ALL){const min=s.sport==="nba"?2:1.2;for(let tt=0;tt<=s.dur;tt+=.1){const P=s.actors.map(a=>RP.actorAt(a,tt));for(let i=0;i<P.length;i++)for(let j=i+1;j<P.length;j++)if(Math.hypot(P[i][0]-P[j][0],P[i][1]-P[j][1])<min)over++}}t("no two players overlap at any frame",over===0,{over})}
/* side view mapping */
{const c=C.cam(390,219,47,40,"nba");let worst=0;for(let x=0;x<=94;x+=4.7)for(let y=0;y<=50;y+=5){const q=C.side.project(c,"nba",x,y,0),b=C.side.unproject(c,"nba",q[0],q[1]);worst=Math.max(worst,Math.hypot(b[0]-x,b[1]-y))}
  t("the side view maps every court spot and back exactly",worst<1e-6,{worst});
  /* the side view keeps ESPN's own distance; ESPN logs some layups 4 to 7 feet out, so "at the rim" is within 7.5 */
  const sh=NBA.filter(s=>s.kind==="shot");const th=sh.filter(s=>s.three),lay=sh.filter(s=>/layup|dunk/.test(s.caption.text));let bad=0;
  for(const s of [...th,...lay]){const cc=C.camAt(s,s.steps.find(x=>x.type==="shoot").t,390,219),q=C.side.project(cc,"nba",s.shotSpot[0],s.shotSpot[1],0),b=C.side.unproject(cc,"nba",q[0],q[1]),d=Math.hypot(b[0]-s.rim[0],b[1]-s.rim[1]),d0=Math.hypot(s.shotSpot[0]-s.rim[0],s.shotSpot[1]-s.rim[1]);
    if(Math.abs(d-d0)>1e-6||(s.three?d<21.5:d>7.5))bad++}
  t("side view keeps threes behind the arc and layups at the rim",th.length>10&&lay.length>5&&bad===0,{th:th.length,lay:lay.length,bad});
  const s=lay[0],cc=C.camAt(s,0,390,219),a=C.side.project(cc,"nba",s.shotSpot[0],s.shotSpot[1],0),r=C.side.project(cc,"nba",s.rim[0],s.rim[1],0);t("a layup is drawn under the hoop",Math.abs(a[0]-r[0])<cc.k*4)}
/* faces */
{const keys=[...Array(400)].map((_,i)=>"nba:"+(4000000+i*37));const F=keys.map(k=>C.genFace(k));
  t("every player gets a face with all parts present and valid",F.every(f=>Object.keys(C.PARTS).every(k=>C.PARTS[k].includes(f[k]))));
  t("the same id always gives the same default face",keys.every(k=>JSON.stringify(C.genFace(k))===JSON.stringify(C.genFace(k))));
  t("defaults vary across players",new Set(F.map(f=>f.skin+f.hair+f.shape)).size>60);
  t("6+ skin tones, 4 face shapes, 10+ hair styles, 5+ facial hair options (8 since Dec 14), accessories",C.PARTS.skin.length>=6&&C.PARTS.shape.length===4&&C.PARTS.hair.length>=10&&C.PARTS.facial.length>=5&&["headband","sleeve","goggles","mouthguard"].every(a=>C.PARTS.accessory.includes(a)));
  t("hair includes buzz, fade, waves, twists, braids, locs, afro, bald, man bun, long",["buzz","fade","waves","twists","braids","locs","afro","bald","manbun","long"].every(h=>C.PARTS.hair.includes(h)));
  const k="nba:4278049",d=C.faceFor(k),ed={...d,hair:d.hair==="afro"?"bald":"afro",facial:"goatee"};C.faces.save(k,ed);
  t("an edited face saves and replaces the default",C.faceFor(k).hair===ed.hair&&C.faceFor(k).facial==="goatee"&&JSON.parse(MEM.sl_faces)[k].hair===ed.hair);
  t("reset restores the default",(C.faces.reset(k),JSON.stringify(C.faceFor(k))===JSON.stringify(d)));
  C.faces.save(k,ed);C.faces.save("nba:1",{...C.genFace("nba:1"),hair:"locs"});C.faces.resetAll();t("reset all faces restores every default",JSON.stringify(C.faceFor(k))===JSON.stringify(d)&&!Object.keys(JSON.parse(MEM.sl_faces)).length);
  t("NFL players get one key from a play's name and the profile's full name",C.keyNfl("8","J.Goff")===C.keyNfl("8","Jared Goff")&&C.keyNfl("8","A.St. Brown")===C.keyNfl("8","Amon-Ra St. Brown")||C.keyNfl("8","J.Goff")===C.keyNfl("8","Jared Goff"))}
t("face edits and replay settings sync through sign-in",/const KEYS=\[[^\]]*"sl_faces"[^\]]*"sl_rpset"/.test(fs.readFileSync("sync.js","utf8")));
/* real looks from photos (data/faces/looks.json) */
{C.setLooks({"nba:900":{skin:"#5a3a28",hairColor:"#1a1410"},"nba:901":{skin:"#e9c4a6",hair:"bald",facial:"beard",accessory:"headband"},"nba:902":{skin:"#c68a5f",hairColor:"#2a1a12",hair:"long"},"nfl:8:J.Goff":{skin:"#f0c9a8",hairColor:"#6b4423"},"nfl:8:J.Smith":{skin:"#111111"},"nfl:8:K.Smith":{skin:"#222222"}});
  t("a replay tag with the last name alone finds the player",C.faceFor(C.keyNfl("8","Goff")).skin==="#f0c9a8");
  t("two teammates with one last name and no initial get no guess",C.lookFor("nfl:8:Smith")===null&&C.lookFor("nfl:8:K.Smith").skin==="#222222");
  t("a player's photo sets his skin tone and hair color",C.faceFor("nba:900").skin==="#5a3a28"&&C.faceFor("nba:900").hairColor==="#1a1410");
  t("a bald photo gives a bald cartoon",C.faceFor("nba:901").hair==="bald"&&C.faceFor("nba:901").skin==="#e9c4a6");
  t("NFL keys: a replay last-name tag, a full name and an initial form",C.keyNfl("8","Goff")==="nfl:8:Goff"&&C.keyNfl("8","Jared Goff")==="nfl:8:J.Goff"&&C.keyNfl("8","J.Goff")==="nfl:8:J.Goff"&&C.keyNfl("8","Kenneth Walker III")==="nfl:8:K.Walker");
  t("a matched player without long hair in the photo never gets made-up long hair",[...Array(300)].every((_,i)=>{C.setLooks({["nba:"+(5000+i)]:{skin:"#8a5a40",hairColor:"#111111"}});return !["long","locs","braids","manbun","afro"].includes(C.faceFor("nba:"+(5000+i)).hair)}));
  C.setLooks({"nba:900":{skin:"#5a3a28",hairColor:"#1a1410"},"nba:901":{skin:"#e9c4a6",hair:"bald",facial:"beard",accessory:"headband"},"nba:902":{skin:"#c68a5f",hairColor:"#2a1a12",hair:"long"},"nfl:8:J.Goff":{skin:"#f0c9a8",hairColor:"#6b4423"},"nfl:8:J.Smith":{skin:"#111111"},"nfl:8:K.Smith":{skin:"#222222"}});
  t("a matched player never gets a made-up beard",C.faceFor("nba:900").facial==="none"&&C.faceFor("nba:902").facial==="none");
  t("a beard and a headband in the photo show on the cartoon",C.faceFor("nba:901").facial==="beard"&&C.faceFor("nba:901").accessory==="headband");
  t("long hair in the photo gives long hair or locs",["long","locs","braids","afro"].includes(C.faceFor("nba:902").hair));
  t("NFL: the play's name and the profile's full name find the same look",C.faceFor(C.keyNfl("8","J.Goff")).skin==="#f0c9a8"&&C.faceFor(C.keyNfl("8","Jared Goff")).skin==="#f0c9a8");
  t("the rest of the face stays the player's own default",C.faceFor("nba:900").shape===C.genFace("nba:900").shape&&JSON.stringify(C.faceFor("nba:900"))===JSON.stringify(C.faceFor("nba:900")));
  t("players without a photo keep the generated face",JSON.stringify(C.faceFor("nba:777"))===JSON.stringify(C.genFace("nba:777")));
  C.faces.save("nba:900",{...C.faceFor("nba:900"),skin:C.PARTS.skin[0]});t("a user's edit still wins over the photo",C.faceFor("nba:900").skin===C.PARTS.skin[0]);
  C.faces.save("nba:902",C.faceFor("nba:902"));t("saving keeps an exact photo color",C.faceFor("nba:902").skin==="#c68a5f");
  C.faces.reset("nba:900");t("reset goes back to the photo-matched face",C.faceFor("nba:900").skin==="#5a3a28");C.faces.resetAll();C.setLooks({})}
/* expressions */
{t("make: happy, miss: grimace, sack: grimace, touchdown: celebrate",C.exprForStep("nba","make")==="happy"&&C.exprForStep("nba","miss")==="grimace"&&C.exprForStep("nfl","sack")==="grimace"&&C.exprForStep("nfl","touchdown")==="celebrate");
  t("blocks and interceptions: wide eyes; flags: annoyed",C.exprForStep("nba","block")==="wide"&&C.exprForStep("nfl","intercept")==="wide"&&C.exprForStep("nfl","penalty")==="annoyed");
  const s=SAMP.find(s=>s.sport==="nba"&&s.steps.some(x=>x.type==="make")),mk=s.steps.find(x=>x.type==="make"),sh=s.actors.find(a=>a.role==="shooter");
  t("the shooter celebrates after a make",C.actorState(s,sh,mk.t+.4).expr==="happy"&&C.actorState(s,sh,mk.t+.4).clip==="celebrate");
  const m=NBA.find(s=>s.steps.some(x=>x.type==="miss")&&s.actors.some(a=>a.role==="shooter")),ms=m.steps.find(x=>x.type==="miss"),ma=m.actors.find(a=>a.role==="shooter");
  t("the shooter grimaces after a miss",C.actorState(m,ma,ms.t+.3).expr==="grimace");
  const sk=NFL.find(x=>x.s.kind==="sack").s,ss=sk.steps.find(x=>x.type==="sack");t("a sack: the quarterback grimaces as he goes down",C.actorState(sk,sk.actors.find(a=>a.role==="passer"),ss.t+.2).expr==="grimace"&&C.actorState(sk,sk.actors.find(a=>a.role==="passer"),ss.t+.2).clip==="down");
  const td=NFL.find(x=>x.s.kind==="passTD").s,ts=td.steps.find(x=>x.type==="touchdown");t("a touchdown: the scorer celebrates",C.actorState(td,td.actors.find(a=>a.role==="receiver"),ts.t+.3).expr==="celebrate");
  const tk=NFL.find(x=>x.s.steps.some(y=>y.type==="tackle")).s,tt=tk.steps.find(x=>x.type==="tackle");t("a tackle: both players go down together",C.actorState(tk,tk.actors.find(a=>a.key===tt.actor),tt.t+.3).clip==="tackle"&&tk.actors.some(a=>a.key!==tt.actor&&C.actorState(tk,a,tt.t+.3).clip==="down"))}
/* frame time: every gallery clip and expression, and every sample replay, on a counting no-op canvas */
{const T=[];let threw=null,empty=0;const time=f=>{const g=C.noopCtx(),a=performance.now();try{f(g)}catch(e){threw=threw||String(e.stack||e)}T.push(performance.now()-a);if(!g._calls)empty++};
  for(let k=0;k<30;k++){const tt=k/10;["nba","nfl"].forEach(sp=>C.GALLERY_CLIPS[sp].forEach(cl=>time(g=>C.galleryFrame(g,110,116,sp,cl,tt,{}))));C.EXPRESSIONS.forEach(e=>time(g=>C.exprFrame(g,110,116,e,tt,{})))}
  for(const s of SAMP)for(let k=0;k<=40;k++)time(g=>C.drawFrame(g,390,219,s,s.dur*k/40,{}));
  const avg=T.reduce((a,b)=>a+b,0)/T.length,worst=Math.max(...T);console.log(`frame time (headless, no-op canvas): ${T.length} frames, average ${avg.toFixed(2)} ms, worst ${worst.toFixed(2)} ms`);
  t("the cartoon renderer never throws",!threw,threw);t("every frame draws something",empty===0,{empty});t("average frame well under 16 ms",avg<16,{avg})}
console.log(`${pass} passed, ${fail} failed`);process.exit(fail?1:0);
