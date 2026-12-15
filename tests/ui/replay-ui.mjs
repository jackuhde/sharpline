// Play replays in the app (Dec 14 2026), headless on the recorded slate (tests/ui/harness.mjs): the Replay Preview loads both
// sample files and "Play all" finishes; the Games card shows only when no game is live; a replay mounted in a live view shows
// no undefined, NaN or null and logs no errors, for both sports; switching sport stops the other sport's replay timers.
// Run: node tests/ui/replay-ui.mjs
import fs from "fs";import {boot} from "./harness.mjs";
let pass=0,fail=0;const t=(n,ok,x)=>{if(ok)pass++;else{fail++;console.log("FAIL",n,x!==undefined?JSON.stringify(x).slice(0,400):"")}};
const H=await boot(),w=H.w,doc=H.doc,words=s=>[...s.matchAll(/.{0,40}\b(undefined|NaN|null)\b.{0,30}/g)].map(m=>m[0]);
/* fast clock for animations: each frame advances 100 ms */
/* jsdom has no canvas: a stub 2D context, so the drawing code runs too (a throw inside it would show as a page error) */
const stub=()=>new Proxy({},{get:(o,k)=>k in o?o[k]:(typeof k==="string"?()=>{}:undefined),set:(o,k,v)=>(o[k]=v,true)});w.HTMLCanvasElement.prototype.getContext=function(){return this._g||(this._g=stub())};
let now=0;w.requestAnimationFrame=cb=>setTimeout(()=>cb(now+=100),0);w.cancelAnimationFrame=id=>clearTimeout(id);
const shown=el=>!!el&&w.getComputedStyle(el).display!=="none";
await H.settle(800,20000);const errs0=H.errors.length;

/* Games card */
{w.go("lines");await H.settle(500,10000);const c=doc.getElementById("rpCard");
  t("Games: the preview card shows when no NBA game is live",shown(c));
  const L=w.eval("LIVE");const k=Object.keys(L.ev||{})[0]||"fake";L.ev=L.ev||{};const was=L.ev[k];L.ev[k]={...(was||{}),state:"in"};w.rpCard();t("Games: the card hides when a game is live",!shown(c));
  if(was)L.ev[k]=was;else delete L.ev[k];w.rpCard();t("Games: and comes back after",shown(c))}

/* Replay Preview, both sports */
for(const sp of ["nba","nfl"]){doc.querySelector('[data-rpprev]').click();await H.settle(600,10000);const sheet=doc.getElementById("rpSheet");t(`${sp}: the preview sheet opens`,sheet.classList.contains("on"));
  if(sp==="nfl"){doc.querySelector('[data-rpvs="nfl"]').click();await H.settle(600,10000)}
  const RPV=w.eval("RPV"),body=doc.getElementById("rpBody").textContent;const D=JSON.parse(fs.readFileSync(`data/replay-samples/${sp}.json`,"utf8"));
  t(`${sp}: the note names the recorded game`,body.includes(`Preview using plays from ${D.label}. Live games replay each play as it happens.`),body.slice(0,160));
  t(`${sp}: every sample builds (no fallbacks)`,RPV.scripts.length===D.plays.length&&RPV.scripts.every(x=>x.s.ok),RPV.scripts.filter(x=>!x.s.ok).length);
  t(`${sp}: plays are listed by type with ESPN's text`,D.plays.every(x=>body.includes(x.play.text.trim().slice(0,40))));
  t(`${sp}: no undefined/NaN/null in the preview`,!words(body).length,words(body).slice(0,3));
  doc.querySelector("[data-rpvall]").click();const lastS=RPV.scripts[RPV.scripts.length-1].s;
  for(let i=0;i<600&&!(RPV.player.script===lastS&&!RPV.player.playing);i++)await new Promise(r=>setTimeout(r,25));
  t(`${sp}: Play all runs through every sample and stops at the end`,RPV.player.script===lastS&&!RPV.player.playing,{at:RPV.scripts.findIndex(x=>x.s===RPV.player.script),of:RPV.scripts.length});
  const cap=doc.querySelector("#rpBody .rp-cap").textContent;t(`${sp}: the last caption shows the play text`,cap.includes(D.plays[D.plays.length-1].play.text.trim().slice(0,30)),cap.slice(0,120));
  doc.querySelector('[data-rpclose]').click();await H.settle(200,3000);t(`${sp}: closing the preview removes its player`,!doc.querySelector("#rpBody .rp"))}

/* a fetch that fails during a quick NBA, NFL, NBA tap can't wipe out the list the last tap loaded */
{w.eval("Replay").loadSamples.length;const RP=w.eval("Replay");const host=doc.createElement("div");doc.body.appendChild(host);const of=w.fetch;let n=0;
  w.fetch=(u,...a)=>String(u).includes("replay-samples/nfl")&&n++<2?Promise.reject(new TypeError("Load failed")):of(u,...a);
  const pv=RP.preview(host,"nba",{});await pv.ready;host.querySelector('[data-rpvs="nfl"]').click();host.querySelector('[data-rpvs="nba"]').click();await H.settle(1500,10000);w.fetch=of;
  const tx=host.textContent;t("preview: a stale failed load doesn't replace the latest list with an error",!tx.includes("Couldn't load")&&host.querySelectorAll("[data-rpvi]").length>0,tx.slice(0,140));pv.destroy();host.remove()}

/* a replay in a live game view (mounted on the recorded games' plays) */
for(const sp of ["nba","nfl"]){const f=fs.readdirSync("tests/fixtures").find(x=>new RegExp(`^play_${sp}_\\d+\\.json$`).test(x)),J=JSON.parse(fs.readFileSync("tests/fixtures/"+f,"utf8"));
  const c=J.header.competitions[0],Hm=c.competitors.find(x=>x.homeAway==="home"),Aw=c.competitors.find(x=>x.homeAway==="away");
  const ctx={teams:{homeId:Hm.team.id,awayId:Aw.team.id,homeAb:Hm.team.abbreviation,awayAb:Aw.team.abbreviation,homeColor:"#"+Hm.team.color,awayColor:"#"+Aw.team.color},roster:{}};
  const plays=sp==="nba"?J.plays.slice(-25).reverse():J.drives.previous.flatMap(d=>d.plays.map(p=>({...p,driveTeam:d.team.id}))).slice(-25).reverse();
  const slot=doc.createElement("div");doc.getElementById(sp==="nba"?"v-lines":"v-lines").appendChild(slot);
  const P=w.Replay.attach(slot,"test:"+sp,{sport:sp,live:true,plays:plays.slice(3),ctx});w.Replay.attach(slot,"test:"+sp,{sport:sp,live:true,plays,ctx});await H.settle(300,3000);
  const s=slot.textContent;t(`${sp} live: the player and previous plays render`,!!slot.querySelector("canvas")&&slot.querySelectorAll(".rp-list li").length>=10);
  t(`${sp} live: no undefined/NaN/null`,!words(s).length,words(s).slice(0,3));
  {const lb=slot.querySelector(".rp-latest");t(`${sp} live: the latest play shows above the replay, newest first`,lb&&!lb.hidden&&lb.textContent.includes("Watch")&&plays.slice(0,12).some(p=>lb.textContent.includes(String(p.text).replace(/\s+/g," ").trim().slice(0,25))),lb&&lb.textContent.slice(0,120));
    t(`${sp} live: the most recent play starts playing as soon as the replay appears`,!!P.script&&P.script.ok&&(P.playing||P.time>0));
    P.stop();P.load(P.script,{still:true});const before=P.playing;w.Replay.attach(slot,"test:"+sp,{sport:sp,live:true,plays,ctx,open:true});
    t(`${sp} live: opening the game again replays the most recent play`,!before&&P.playing);
    P.stop();lb.click();t(`${sp} live: tapping Latest play watches it`,P.playing)}
  slot.querySelector(".rp-list li").click();await H.settle(200,2000);t(`${sp} live: tapping a previous play replays it`,!!P.script);
  w.Replay.attach(slot,"test:"+sp,{sport:sp,live:true,plays,ctx});
  /* switching sport stops this sport's timers */
  const other=sp==="nba"?"nfl":"nba";if(!P.playing&&P.script&&P.script.ok)P.load(P.script);doc.querySelector(`[data-sport="${other}"]`).click();await H.settle(400,8000);
  t(`${sp} live: switching sport stops its replay`,!P.playing);doc.querySelector(`[data-sport="nba"]`).click();await H.settle(400,8000);slot.remove()}

t("no page errors with replays open",H.errors.length===errs0,H.errors.slice(errs0,errs0+5));
console.log(`${pass} passed, ${fail} failed`);process.exit(fail?1:0);
