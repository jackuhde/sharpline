/* Layout guard (Dec 14 2026), real Chrome: at 375, 390 and 430 px, for NBA and NFL and every tab, the page never scrolls
   sideways, nothing sticks out past the screen, the gutters match, the header buttons are fully on screen and the last card
   clears the bottom nav. Run: node tests/ui/layout.mjs (needs Chrome: CHROME_PATH, default /usr/bin/google-chrome) */
import fs from "fs";import {open} from "../../tools/shot.mjs";
let pass=0,fail=0;const t=(n,ok,x)=>{if(ok)pass++;else{fail++;console.log("FAIL",n,x!==undefined?JSON.stringify(x).slice(0,400):"")}};
if(!fs.existsSync(process.env.CHROME_PATH||"/usr/bin/google-chrome")){console.log("Chrome not found: layout test skipped");process.exit(0)}
const check=()=>{const vw=document.documentElement.clientWidth;const bad=[];
  const clipped=e=>{let p=e.parentElement;while(p&&p!==document.body){const s=getComputedStyle(p);if(/(hidden|clip|auto|scroll)/.test(s.overflowX)){const r=p.getBoundingClientRect();if(r.left>=-.5&&r.right<=vw+.5)return true}p=p.parentElement}return false};
  document.querySelectorAll("body *").forEach(e=>{const s=getComputedStyle(e);if(s.display==="none"||s.visibility==="hidden"||e.closest("[hidden]"))return;const r=e.getBoundingClientRect();if(!r.width||!r.height)return;
    if((r.right>vw+.5||r.left<-.5)&&!clipped(e))bad.push(e.tagName.toLowerCase()+"."+[...e.classList].join(".")+" "+Math.round(r.left)+".."+Math.round(r.right))});
  const hb=[...document.querySelectorAll(".hd .mark2,.hd .sport,.hd .scanbtn,.hd .gear")].map(e=>{const r=e.getBoundingClientRect();return{c:e.className,l:r.left,r:r.right,w:r.width}});
  const w=document.querySelector(".wrap"),ws=getComputedStyle(w);const nav=document.querySelector(".nav").getBoundingClientRect();
  const views=[...document.querySelectorAll(".view.on")];const last=views.length?views[0].getBoundingClientRect():null;
  return{sw:document.documentElement.scrollWidth,vw,bad:bad.slice(0,6),hb,pl:ws.paddingLeft,pr:ws.paddingRight,wrapW:w.getBoundingClientRect().width,
    bottomPad:parseFloat(ws.paddingBottom),navH:window.innerHeight-nav.top,scrollers:[...document.querySelectorAll("body *")].filter(e=>{const s=getComputedStyle(e);return s.display!=="none"&&/(auto|scroll)/.test(s.overflowY)&&e.scrollHeight>e.clientHeight+2&&!e.closest(".sheet,.prof,#faceSheet,.sheet-in")}).map(e=>e.tagName+"."+e.className).slice(0,3)}};
for(const width of [375,390,430])for(const sport of ["nba","nfl"]){const {b,page,errors}=await open({sport,width});
  for(const v of ["top","props","lines","track","more"]){await page.evaluate(v=>document.querySelector(`.nav [data-v="${v}"]`).click(),v);await page.waitForTimeout(900);
    const subs=await page.evaluate(()=>[...document.querySelectorAll(".view.on .seg button")].filter(b=>b.offsetParent).map((b,i)=>i));
    for(const si of [-1,...subs]){if(si>=0){await page.evaluate(i=>[...document.querySelectorAll(".view.on .seg button")].filter(b=>b.offsetParent)[i].click(),si);await page.waitForTimeout(500)}
      const r=await page.evaluate(check);const tag=`${width}px ${sport} ${v}${si>=0?" sub "+si:""}`;
      t(tag+": no sideways scroll",r.sw===r.vw,[r.sw,r.vw]);t(tag+": nothing past the screen edge",!r.bad.length,r.bad);
      t(tag+": header buttons fully visible",r.hb.length>=5&&r.hb.every(x=>x.l>=0&&x.r<=r.vw+.5&&x.w>20),r.hb);
      t(tag+": left and right gutters match",r.pl===r.pr&&Math.abs(r.wrapW-r.vw)<1,[r.pl,r.pr,r.wrapW]);
      t(tag+": the page is the only scroller",!r.scrollers.length,r.scrollers);
      t(tag+": bottom padding clears the nav",r.bottomPad>=r.navH,[r.bottomPad,r.navH])}}
  const real=errors.filter(e=>!/Failed to load resource/.test(e));/* 404s are requests the recorded slate does not hold */
  t(`${width}px ${sport}: no console errors`,!real.length,real);await b.close()}
console.log(`${pass} passed, ${fail} failed`);process.exit(fail?1:0);
