// Headless Sharpline: loads index.html and every script in jsdom, serves the repo's own data files, and serves ESPN responses
// from a recorded fixture (tests/fixtures/slate/). With RECORD=1 it fetches ESPN live and writes the fixture (run in CI,
// where the network is open). The page clock is set to the fixture's capture time so "today" matches the recorded slate.
import fs from "fs";import path from "path";import crypto from "crypto";import {fileURLToPath} from "url";
import {JSDOM,ResourceLoader,VirtualConsole} from "jsdom";
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../..");const SITE="https://jackuhde.github.io/sharpline/";
export const FIX=path.join(ROOT,"tests/fixtures/slate");
const PINNED=["data/engine/lines/latest.json"];
const keyOf=u=>{const x=new URL(u);["t","v","_"].forEach(k=>x.searchParams.delete(k));return crypto.createHash("sha1").update(x.toString()).digest("hex").slice(0,16)};
class Loader extends ResourceLoader{fetch(url){if(url.startsWith(SITE)){const p=path.join(ROOT,new URL(url).pathname.replace("/sharpline/",""));return Promise.resolve(fs.existsSync(p)?fs.readFileSync(p):Buffer.from(""))}return Promise.resolve(Buffer.from(""))}}
export async function boot(o={}){const record=!!process.env.RECORD,meta=fs.existsSync(path.join(FIX,"meta.json"))?JSON.parse(fs.readFileSync(path.join(FIX,"meta.json"),"utf8")):null;
  if(record)fs.mkdirSync(FIX,{recursive:true});
  const now=record?Date.now():meta?meta.capturedAt:Date.now(),offset=now-Date.now(),errors=[],pending=new Set();let missing=0;
  const vc=new VirtualConsole();vc.on("jsdomError",e=>errors.push("jsdom: "+(e.message||e)));vc.on("error",(...a)=>errors.push("console.error: "+a.map(String).join(" ")));
  const html=fs.readFileSync(path.join(ROOT,"index.html"),"utf8");
  const dom=new JSDOM(html,{url:SITE+(o.hash||""),runScripts:"dangerously",resources:new Loader(),pretendToBeVisual:true,virtualConsole:vc,
    beforeParse(w){
      const RD=w.Date;class FD extends RD{constructor(...a){if(!a.length)super(RD.now()+offset);else super(...a)}static now(){return RD.now()+offset}}w.Date=FD;
      if(o.sport)w.localStorage.setItem("sl_sport",JSON.stringify(o.sport));
      /* a "refresh": carry local storage over from an earlier page */
      if(o.storage)Object.entries(o.storage).forEach(([k,v])=>w.localStorage.setItem(k,v));
      w.scrollTo=()=>{};w.matchMedia=w.matchMedia||(()=>({matches:false,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){}}));
      w.HTMLElement.prototype.scrollIntoView=function(){};w.requestAnimationFrame=f=>setTimeout(f,0);
      w.fetch=async(u,opt)=>{const url=new URL(String(u),SITE).toString();const id={};pending.add(id);
        try{if(url.startsWith(SITE)){const rel=new URL(url).pathname.replace("/sharpline/",""),pin=path.join(FIX,"local",rel);
          /* files that change every day are pinned to the recorded slate (tests/fixtures/slate/local/), so the result does not
             depend on what the live pipeline committed last (Dec 9 2026: an empty pregame lines file blanked the Board) */
          if(PINNED.includes(rel)){if(record){fs.mkdirSync(path.dirname(pin),{recursive:true});fs.copyFileSync(path.join(ROOT,rel),pin)}if(fs.existsSync(pin))return new w.Response(fs.readFileSync(pin,"utf8"),{status:200,headers:{"content-type":"application/json"}})}
          const p=path.join(ROOT,rel);if(!fs.existsSync(p))return new w.Response("",{status:404});return new w.Response(fs.readFileSync(p,"utf8"),{status:200,headers:{"content-type":"application/json"}})}
          const f=path.join(FIX,keyOf(url)+".json");
          if(!record){if(fs.existsSync(f))return new w.Response(fs.readFileSync(f,"utf8"),{status:200});missing++;throw new w.TypeError("offline fixture: "+url)}
          const r=await fetch(url);const t=await r.text();if(r.ok)fs.writeFileSync(f,t);return new w.Response(t,{status:r.status})}
        finally{pending.delete(id)}};
      if(!w.Response)w.Response=globalThis.Response;}});
  const w=dom.window;w.addEventListener("error",e=>errors.push("window error: "+(e.message||e.error)));
  const settle=async(ms=1500,max=60000)=>{const t0=Date.now();let quiet=0;while(Date.now()-t0<max){await new Promise(r=>setTimeout(r,250));if(pending.size)quiet=0;else{quiet+=250;if(quiet>=ms)break}}};
  await new Promise(r=>w.addEventListener("load",r));await settle(2500,120000);
  if(record)fs.writeFileSync(path.join(FIX,"meta.json"),JSON.stringify({capturedAt:now,date:new Date(now).toISOString()}));
  return{dom,w,doc:w.document,errors,settle,missing:()=>missing,close:()=>w.close()}}
