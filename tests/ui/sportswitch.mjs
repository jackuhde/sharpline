// Switching between NBA and NFL (Dec 14 2026). Loads the app headless on the recorded slate (tests/ui/harness.mjs) and
// fails if: an NBA Board sub-view (Best Bets, Prop Top 10) stays visible on NFL; one switch to NFL starts more than one NFL
// load; a fast NBA, NFL, NBA switch leaves NFL content in the Game Top 10; or the Board isn't redrawn on return to NBA.
// Run: node tests/ui/sportswitch.mjs
import {boot} from "./harness.mjs";
let pass=0,fail=0;const t=(n,ok,x)=>{if(ok)pass++;else{fail++;console.log("FAIL",n,x!==undefined?JSON.stringify(x).slice(0,400):"")}};
const H=await boot(),w=H.w,doc=H.doc;
const shown=el=>!!el&&w.getComputedStyle(el).display!=="none";
const sport=async sp=>{doc.querySelector(`[data-sport="${sp}"]`).click();await H.settle(600,20000)};
w.go("top");await H.settle(800,20000);
const errs0=H.errors.length;

/* 1. Board sub-views don't leak into NFL */
for(const [bv,id] of [["best","bestBets"],["model","modelOnly"]]){
  await sport("nba");w.go("top");await H.settle(300,5000);doc.querySelector(`[data-bview="${bv}"]`).click();await H.settle(600,10000);
  t(`NBA ${bv}: #${id} shows on NBA`,shown(doc.getElementById(id)));
  await sport("nfl");
  t(`NFL after ${bv}: #bestBets hidden`,!shown(doc.getElementById("bestBets")));t(`NFL after ${bv}: #modelOnly hidden`,!shown(doc.getElementById("modelOnly")));
  await sport("nba");t(`back to NBA: the ${bv} sub-view is restored`,shown(doc.getElementById(id))&&doc.querySelector(`[data-bview="${bv}"]`).classList.contains("on"))}
doc.querySelector('[data-bview="bets"]').click();await H.settle(300,5000);

/* 2. one NFL load per switch */
{await sport("nba");const before=w.NFL.N.loads||0;doc.querySelector('[data-sport="nfl"]').click();await H.settle(800,20000);
  t("one switch to NFL starts exactly one NFL load",(w.NFL.N.loads||0)-before===1,{loads:(w.NFL.N.loads||0)-before})}

/* 3. Game Top 10: NBA, NFL, NBA quickly ends on NBA content */
{await sport("nba");w.go("lines");await H.settle(400,10000);doc.querySelector('[data-gview="top"]').click();await H.settle(800,15000);
  doc.querySelector('[data-sport="nfl"]').click();doc.querySelector('[data-sport="nba"]').click();await H.settle(1200,20000);
  const s=doc.getElementById("gameTop").textContent;
  t("fast NBA, NFL, NBA: the Game Top 10 shows NBA",/nights/i.test(s)&&!/game days/i.test(s),s.slice(0,200));
  doc.querySelector('[data-gview="games"]').click();await H.settle(300,5000)}

/* 5. returning to NBA redraws the Board */
{await sport("nfl");let n=0;const orig=w.renderAll;w.renderAll=function(){n++;return orig.apply(this,arguments)};
  await sport("nba");w.go("top");await H.settle(600,10000);w.renderAll=orig;
  t("returning to NBA calls the NBA render",n>=1,{calls:n});
  const s=doc.getElementById("topList").textContent;t("Board has content after returning to NBA",s.trim().length>50);
  t("Board after returning: no undefined/NaN/null",!/\b(undefined|NaN|null)\b/.test(s))}

/* 4. background work: NBA live polling stops on NFL */
{await sport("nfl");t("NBA live polling stops on NFL",!w.LiveUI.LV.timer);await sport("nba")}

t("no page errors while switching",H.errors.length===errs0,H.errors.slice(errs0,errs0+5));
console.log(`${pass} passed, ${fail} failed`);process.exit(fail?1:0);
