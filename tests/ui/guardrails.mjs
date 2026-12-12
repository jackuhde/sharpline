// UI guardrails (Dec 1 2026 review, phase 9). Loads the whole app headless (tests/ui/harness.mjs) on a recorded slate and
// fails if: any rendered text has undefined / NaN / null or a price beyond +/-10000; the slate counts don't add up; a grade
// falls outside its EV range or the EV sort is out of order; the same prop shows different numbers on two tabs; an all-empty
// data table is rendered; the NFL week shows no games left while a later week has them; a game projection is past the
// disagreement limits without a warning; the page logs an error.
// Run: node tests/ui/guardrails.mjs   (RECORD=1 re-records the ESPN fixture; needs the network, done in CI)
import {boot} from "./harness.mjs";
let pass=0,fail=0;const t=(n,ok,x)=>{if(ok)pass++;else{fail++;console.log("FAIL",n,x!==undefined?JSON.stringify(x).slice(0,400):"")}};
const vis=doc=>{const c=doc.querySelector(".view.on").cloneNode(true);c.querySelectorAll("script,style,template").forEach(n=>n.remove());return c.textContent};
const words=s=>[...s.matchAll(/.{0,50}\b(undefined|NaN|null)\b.{0,30}/g)].map(m=>m[0]),bigPrice=s=>[...s.matchAll(/(?:^|[\s(·])[+\-−]\d{5,}(?![\d.,%])/g)].map(m=>m[0]);
const emptyTables=doc=>[...doc.querySelectorAll(".view.on table")].filter(tb=>{const tds=[...tb.querySelectorAll("td")];return tds.length&&tds.every(td=>/^\s*(–|-|)\s*$/.test(td.textContent))}).length;
async function view(H,v,label){H.w.go(v);await H.settle(600,15000);const s=vis(H.doc);t(`${label} ${v}: no undefined/NaN/null`,!words(s).length,words(s).slice(0,3));t(`${label} ${v}: no price beyond +/-10000`,!bigPrice(s).length,bigPrice(s).slice(0,3));t(`${label} ${v}: no all-empty table`,emptyTables(H.doc)===0)}
/* ---------- NBA ---------- */
{const H=await boot({sport:"nba"}),{w,doc}=H;
  for(const v of ["top","props","lines","track","more"])await view(H,v,"NBA");
  /* model-only view */
  w.go("top");await H.settle(300,5000);const mb=doc.querySelector('[data-bview="model"]');if(mb){mb.click();await H.settle(600,8000);const s=doc.getElementById("modelOnly").textContent;t("NBA model-only: no undefined/NaN/null",!words(s).length,words(s).slice(0,3));doc.querySelector('[data-bview="bets"]').click()}
  /* Best Bets (Dec 12 2026): both tabs render, every listed straight is validated and positive at the low end, or the empty state says why */
  {const bb=doc.querySelector('[data-bview="best"]');t("Board has a Best Bets tab",!!bb);if(bb){bb.click();await H.settle(500,8000);const el=doc.getElementById("bestBets"),s=el.textContent;
    t("Best Bets: Straight Bets and Parlays tabs",/Straight Bets/.test(s)&&/Parlays/.test(s));t("Best Bets: no undefined/NaN/null",!words(s).length,words(s).slice(0,3));
    const R=w.eval("SLBest.build([...BestUI.nbaCands(),...BestUI.nflCands()])");
    t("Best Bets: every straight is validated with a positive low-end EV",R.straights.every(b=>b.validated&&b.evLo>0));
    t("Best Bets: the tab always lists bets when the slate has a Top 10, or explains itself",R.straights.length>0||(/Best available tonight/.test(s)&&doc.querySelectorAll("#bestBets .bb-card").length>0)||/No straight bets qualify/.test(s));
    t("Best Bets: unproven picks are labeled unproven and graded C or D",[...doc.querySelectorAll("#bestBets .bb-card:not(.bb-play)")].every(c=>R.straights.length||/C|D/.test(c.querySelector(".bb-g").textContent)));
    if(!R.straights.length&&doc.querySelector("#bestBets .bb-play")){const pl=doc.querySelector("#bestBets .bb-play").textContent;
      t("Best Bets: tonight's play names the bets and says straight or parlay",/Tonight's play/.test(pl)&&/(as straights|as a straight|2-leg parlay)/.test(pl)&&/Why (straights|a parlay)\?/.test(pl),pl.slice(0,200));
      const ad=doc.querySelector("#bestBets [data-bbslip]");if(ad){const k="xp:"+ad.dataset.bbslip.split("+")[0];ad.click();await H.settle(200,2000);t("Best Bets: Add to bet slip adds the pick",w.TR2.hasKey(k));if(w.TR2.hasKey(k))w.TR2.toggleLeg({key:k});await H.settle(100,1000)}}
    doc.querySelector('[data-bbtab="parlay"]').click();await H.settle(200,3000);const s2=doc.getElementById("bestBets").textContent;
    t("Best Bets: parlays tab shows parlays or says why none qualify",/-leg parlay/.test(s2)||/No parlays qualify/.test(s2));t("Best Bets parlays: no undefined/NaN/null",!words(s2).length,words(s2).slice(0,3));
    doc.querySelector('[data-bview="bets"]').click()}}
  /* counts */
  w.go("top");await H.settle(300,5000);const C=w.eval("topItems.counts");
  if(C){t("counts: priced + unpriced = props",C.priced+C.unpriced===C.props,C);t("counts: subsets in order",C.props<=C.markets&&C.posEV<=C.priced&&C.qualified<=C.priced&&C.shown<=C.qualified,C)}
  else t("counts exist when props are loaded",w.eval("PROPS.length")===0);
  /* grades vs EV, S cap */
  const G=w.eval(`(computeRel(),Object.entries(REL).map(([k,r])=>[k,r.g,r.ev]))`);
  /* Dec 2 2026: grades rank the slate (near 50/50 first, then EV) by share: S 3% (max 3), A 12%, B 30%, C 60%, D 80% */
  {const L=w.eval(`(computeRel(),Object.entries(REL).map(([k,r])=>[k,r.g,r.ev,r.rank,r.near]).sort((a,b)=>a[3]-b[3]))`),n=L.length,want=(j,s)=>{const q=(j+.5)/n;return q<.03?(s>=3?"A":"S"):q<.12?"A":q<.30?"B":q<.60?"C":q<.80?"D":"F"};
   let sN=0,bad=L.find((r,j)=>{const g=want(j,sN);if(g==="S")sN++;return r[1]!==g});
   t("every prop grade matches its slate rank",!bad,bad);
   t("slate order: near-50/50 first, then EV descending",L.every((r,j)=>!j||(L[j-1][4]&&!r[4])||(L[j-1][4]===r[4]&&L[j-1][2]>=r[2]-1e-12)));
   const set=new Set(L.map(r=>r[1]));console.log("GRADES:",["S","A","B","C","D","F"].map(g=>g+" "+L.filter(r=>r[1]===g).length).join(", "));
   t("grades spread S to F on a full slate",n<40||["S","A","B","C","D","F"].every(g=>set.has(g)))}
  t("at most 3 S grades",G.filter(x=>x[1]==="S").length<=3);
  /* EV sort */
  w.eval(`PSORT="ev";propGame="all";propStat="all";PSIDE="all";PLIM=100000;`);w.go("props");await H.settle(500,15000);
  const evs=[...doc.querySelectorAll("#propList .list > .row[data-ev]")].map(r=>r.dataset.ev===""?null:+r.dataset.ev);let sorted=true,seenNull=false;for(let i=1;i<evs.length;i++){if(evs[i-1]==null)seenNull=true;if(evs[i]!=null&&(seenNull||evs[i]>evs[i-1]+1e-9)){sorted=false;break}}
  t("Props 'Highest expected value' is in EV order",sorted,evs.slice(0,12));
  /* the same prop on two tabs */
  const rows={};doc.querySelectorAll("#propList .row[data-k]").forEach(r=>{rows[r.dataset.k]=r.dataset});
  w.go("top");await H.settle(400,8000);let mism=[];doc.querySelectorAll("#topList .top[data-k]").forEach(c=>{const r=rows[c.dataset.k];if(!r)return;["final","ev","med"].forEach(f=>{if(c.dataset[f]!==r[f])mism.push([c.dataset.k,f,c.dataset[f],r[f]])});if(c.dataset.grade&&c.dataset.grade!==r.grade)mism.push([c.dataset.k,"grade",c.dataset.grade,r.grade])});
  t("Board and Props show identical numbers for the same prop",!mism.length,mism.slice(0,5));
  {const cards=[...doc.querySelectorAll("#topList .top[data-k]")];t("every Board card has a price button (Track / parlay / odds sheet)",cards.length>0&&cards.every(c=>c.querySelector("[data-psheet]")),cards.length);
   t("every Board card shows a letter grade",cards.every(c=>c.querySelector(".grade")&&c.dataset.grade));
   t("watch cards still say Not recommended",[...doc.querySelectorAll("#topList .top.lean")].every(c=>/Not recommended/.test(c.textContent)));}
  {/* parlay from the Board: two legs through the price sheet, then track the parlay */
   const cards=[...doc.querySelectorAll("#topList .top[data-k]")].filter((c,i,A)=>A.findIndex(d=>d.dataset.k===c.dataset.k)===i).slice(0,2),nB=w.eval("BETS.length");
   const click=el=>el.dispatchEvent(new w.MouseEvent("click",{bubbles:true}));
   let sheetStuck=false;for(const c0 of cards){const c=doc.querySelector(`#topList .top[data-k="${c0.dataset.k}"]`);click(c.querySelector("[data-psheet]"));await H.settle(50,500);const b=doc.querySelector("#actBody [data-pleg]");if(b)click(b);await H.settle(50,500);if(doc.getElementById("actSheet").classList.contains("on"))sheetStuck=true}
   t("the action sheet closes after Add to parlay",!sheetStuck);
   const bar=doc.getElementById("slipBar");t("2 Board legs show the Parlay slip bar",cards.length===2&&bar&&bar.classList.contains("on")&&/2 legs/.test(bar.textContent),bar&&bar.textContent);
   if(bar&&bar.querySelector("[data-slipopen]"))click(bar.querySelector("[data-slipopen]"));await H.settle(50,500);const odds=doc.getElementById("slipOdds");if(odds){odds.value="260";odds.dispatchEvent(new w.Event("input",{bubbles:true}))}
   const tb=doc.querySelector("[data-sliptrack]");if(tb)click(tb);await H.settle(100,1000);
   const P=w.eval("BETS[0]");t("tracking the parlay saves a 2-leg parlay",w.eval("BETS.length")===nB+1&&P&&P.type==="parlay"&&(P.legs||[]).length===2,P&&{type:P.type,legs:(P.legs||[]).length});
   t("parlay legs carry what auto-grading needs (grading spec, teams, ESPN event id)",P&&(P.legs||[]).every(l=>l.spec&&l.home&&l.away&&l.evid),P&&(P.legs||[]).map(l=>[!!l.spec,l.home,l.evid]));
   {const S=w.TR2._settle;t("auto-grading settles a parlay from its legs",S({legs:[{res:"W",odds:-110},{res:"W",odds:120}]})&&S({legs:[{res:"W",odds:-110},{res:"W",odds:120}]}).res==="W"&&S({legs:[{res:"L",odds:-110},{res:null,odds:120}]}).res==="L")}
   t("parlay legs keep a numeric EV (not an event id)",P&&(P.legs||[]).every(l=>l.ev==null||typeof l.ev==="number"&&Math.abs(l.ev)<1),P&&(P.legs||[]).map(l=>[l.ev,l.evid]));
   {/* the tracked parlay as a ticket on the Tracker */
    w.go("track");await H.settle(100,1000);const tk=P&&doc.querySelector(`.tk[data-tid="${P.id}"]`);
    t("the parlay shows as a ticket: number, tear line, one row per leg, Total risk / Total payout / Chance to cash",tk&&tk.querySelector(".tk-no")&&tk.querySelector(".tk-perf")&&tk.querySelectorAll(".tk-leg").length===2&&/Total risk/.test(tk.textContent)&&/Total payout/.test(tk.textContent)&&/Chance to cash/.test(tk.textContent),tk&&tk.textContent.slice(0,200));
    t("tickets drop the old clutter (est %, Grades itself, expected return sentence)",tk&&!/est \d|Grades itself|expected return|PREGAME CHANCE|pregame estimate/i.test(tk.textContent),tk&&tk.textContent.slice(0,300));
    t("footer says how legs are combined",tk&&/Legs (treated as independent|correlated, same game)/.test(tk.textContent));
    if(tk)click(tk.querySelector("[data-tkmenu]"));await H.settle(50,300);const tk2=P&&doc.querySelector(`.tk[data-tid="${P.id}"]`);
    t("the ⋯ menu holds Won / Lost / Push / Void and Edit",tk2&&tk2.querySelectorAll(".tk-menu [data-res]").length===4&&tk2.querySelector(".tk-menu [data-tkedit]"));
    const ed=tk2&&tk2.querySelector(".tk-menu [data-tkedit]");if(ed)click(ed);await H.settle(50,300);const tk3=P&&doc.querySelector(`.tk[data-tid="${P.id}"]`);
    t("Edit opens odds and stake fields on the ticket",tk3&&tk3.querySelector(`[data-todds="${P.id}"]`)&&tk3.querySelector(`[data-tstake="${P.id}"]`));
    w.go("top");await H.settle(100,1000)}
   w.eval("BETS.shift()");const cl=doc.querySelector("[data-slipclear]");if(cl)click(cl);}
  t("the record and the Props row agree",w.eval(`PROPS.every((x,i)=>{const R=SUG[i].rec;if(!R||R.ev==null||hasMine("p"+i))return true;const el=document.querySelector('#propList [data-k="p'+i+'"]');if(!el)return true;return el.dataset.ev===R.ev.toFixed(4)&&el.dataset.final===R.final_prob.toFixed(4)})`));
  /* game model disagreement guard */
  w.go("lines");await H.settle(500,10000);
  const need=w.eval(`SNAP.filter((G,gi)=>!movedOff(gi)).map(G=>{const sp=G.mk.find(m=>/spread/i.test(m.k)),tt=G.mk.find(m=>/total/i.test(m.k)),num=t=>{const x=String(t||"").match(/[+-]?\\d+(\\.\\d+)?/);return x?+x[0]:null};const c=window.GameModel&&GameModel.check("nba",team(G.home)[0],team(G.away)[0],sp?num(String(sp.b).split(" ").pop()):null,tt?num(String(tt.k).split(" ").pop()):null);return c&&c.warn?1:0}).reduce((a,b)=>a+b,0)`);
  t("every game past the disagreement limits shows a warning and no chance",doc.querySelectorAll("#lineList .gm-box.warn").length>=need,{need,shown:doc.querySelectorAll("#lineList .gm-box.warn").length});
  t("NBA: no page errors",!H.errors.length,H.errors.slice(0,5));
  console.log(`NBA slate: ${w.eval("SNAP.length")} games, ${w.eval("PROPS.length")} props, ESPN fixture misses ${H.missing()}`);H.close()}
/* ---------- NFL ---------- */
{const H=await boot({sport:"nfl"}),{w,doc}=H;
  for(const v of ["top","props","lines","track","more"])await view(H,v,"NFL");
  {const tl=doc.getElementById("topList"),txt=tl?tl.textContent:"";console.log("BOARD:",/Best Available/.test(txt)?"best "+tl.querySelectorAll(".best-av .top").length:"no best",/Potential Value/.test(txt)?"potential "+(w.topItems.potential||[]).length:"no potential");
   {const O="SABCDF",gs=[...tl.querySelectorAll(".best-av .top")].map(c=>O.indexOf(c.dataset.grade));t("Best Available follows the grade order",gs.every((g,i)=>!i||g>=gs[i-1]),gs)}
   t("Board: Best Available ranked list shows when nothing qualifies, labeled not profitable",w.topItems().length>0||(tl.querySelectorAll(".best-av .top").length>0&&/None of these is profitable/.test(txt)));
   t("Potential Value entries are positive on the calibrated chance, same side as the final chance, not Low confidence",(w.topItems.potential||[]).every(c=>c.evCal>0&&c.rec.cal.side===c.side&&c.conf&&c.conf.lv!=="Low"));
   t("Potential Value shows the model alone capped",!/[+]\d{2,}\.\d% EV/.test((doc.getElementById("topList")||{}).textContent||""))}
  w.go("top");await H.settle(500,10000);
  t("NFL: no slate-grade letters and no numbers or badges on near misses",!doc.querySelector("#nflTop .grade.rel")&&![...doc.querySelectorAll("#nflTop .top.lean .rank")].some(r=>r.textContent.trim())&&!doc.querySelector("#nflTop .top.lean .grade"));
  t("Board (NBA and NFL): no 'value grade' second letter",!/value grade/i.test((()=>{const c=doc.body.cloneNode(true);c.querySelectorAll("script,style").forEach(n=>n.remove());return c.textContent})()));
  const N=w.NFL&&w.NFL.N,hd=w.NFL&&w.NFL.header();
  if(N&&N.events.length){t("NFL week on screen still has games to play, or is the last week",!(N.week===N.curWeek&&N.events.every(e=>e.state==="post")&&N.stype===2&&N.week<18),{week:N.week});
    t("NFL header shows the NFL count",doc.getElementById("when").textContent.includes(`${hd.games} game`),doc.getElementById("when").textContent)}
  t("NFL: no page errors",!H.errors.length,H.errors.slice(0,5));H.close()}
console.log(`${pass} passed, ${fail} failed`);process.exitCode=fail?1:0;setTimeout(()=>process.exit(fail?1:0),100);
