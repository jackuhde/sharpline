/* Headless Chrome screenshots of the app with the recorded slate (no server: requests are answered from the repo and
   tests/fixtures/slate). Used for visual checks and the layout test. Not part of the app. */
import fs from "fs";import path from "path";import crypto from "crypto";import {fileURLToPath} from "url";
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");const SITE="https://jackuhde.github.io/sharpline/";const FIX=path.join(ROOT,"tests/fixtures/slate");
const CHROME=process.env.CHROME_PATH||"/usr/bin/google-chrome";
const keyOf=u=>{const x=new URL(u);["t","v","_"].forEach(k=>x.searchParams.delete(k));return crypto.createHash("sha1").update(x.toString()).digest("hex").slice(0,16)};
const TYPES={html:"text/html",js:"application/javascript",json:"application/json",css:"text/css",png:"image/png",svg:"image/svg+xml",webmanifest:"application/json"};
export async function open({width=390,height=844,hash="",sport,storage={},clock=true}={}){const {chromium}=await import("playwright-core");
  const b=await chromium.launch({executablePath:CHROME,args:["--no-sandbox"]});
  const ctx=await b.newContext({viewport:{width,height},deviceScaleFactor:2,isMobile:true,hasTouch:true,serviceWorkers:"block"});
  const meta=JSON.parse(fs.readFileSync(path.join(FIX,"meta.json"),"utf8"));const errors=[];
  await ctx.route("**/*",async route=>{const u=route.request().url();
    if(u.startsWith(SITE)){let rel=new URL(u).pathname.replace("/sharpline/","")||"index.html";const pin=path.join(FIX,"local",rel),p=fs.existsSync(pin)?pin:path.join(ROOT,rel);
      if(!fs.existsSync(p)||fs.statSync(p).isDirectory())return route.fulfill({status:404,body:""});return route.fulfill({status:200,body:fs.readFileSync(p),contentType:TYPES[path.extname(p).slice(1)]||"application/octet-stream"})}
    if(/^data:|^blob:/.test(u))return route.continue();
    const f=path.join(FIX,keyOf(u)+".json");if(fs.existsSync(f))return route.fulfill({status:200,body:fs.readFileSync(f),contentType:"application/json"});return route.fulfill({status:404,body:""})});
  const page=await ctx.newPage();page.on("pageerror",e=>errors.push("pageerror: "+e.message));page.on("console",m=>{if(m.type()==="error")errors.push("console: "+m.text())});
  const st={...storage};if(sport)st.sl_sport=JSON.stringify(sport);
  await page.addInitScript(([off,st,clock])=>{if(clock){const RD=Date;const o=off-RD.now();class FD extends RD{constructor(...a){if(!a.length)super(RD.now()+o);else super(...a)}static now(){return RD.now()+o}}window.Date=FD}
    Object.entries(st).forEach(([k,v])=>localStorage.setItem(k,v))},[meta.capturedAt,st,clock]);
  await page.goto(SITE+"index.html"+hash);await page.waitForTimeout(2500);return{b,page,errors}}
