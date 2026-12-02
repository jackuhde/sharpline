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
  /* counts */
  w.go("top");await H.settle(300,5000);const C=w.eval("topItems.counts");
  if(C){t("counts: priced + unpriced = props",C.priced+C.unpriced===C.props,C);t("counts: subsets in order",C.props<=C.markets&&C.posEV<=C.priced&&C.qualified<=C.priced&&C.shown<=C.qualified,C)}
  else t("counts exist when props are loaded",w.eval("PROPS.length")===0);
  /* grades vs EV, S cap */
  const G=w.eval(`(computeRel(),Object.entries(REL).map(([k,r])=>[k,r.g,r.ev]))`);
  t("every grade matches its EV range (an S past the cap shows A)",G.every(([k,g,ev])=>{const want=w.SLProps.gradeFromEv(ev);return g===want||(want==="S"&&g==="A")}),G.find(([k,g,ev])=>g!==w.SLProps.gradeFromEv(ev)));
  t("at most 3 S grades",G.filter(x=>x[1]==="S").length<=3);
  /* EV sort */
  w.eval(`PSORT="ev";propGame="all";propStat="all";PSIDE="all";PLIM=100000;`);w.go("props");await H.settle(500,15000);
  const evs=[...doc.querySelectorAll("#propList .list > .row[data-ev]")].map(r=>r.dataset.ev===""?null:+r.dataset.ev);let sorted=true,seenNull=false;for(let i=1;i<evs.length;i++){if(evs[i-1]==null)seenNull=true;if(evs[i]!=null&&(seenNull||evs[i]>evs[i-1]+1e-9)){sorted=false;break}}
  t("Props 'Highest expected value' is in EV order",sorted,evs.slice(0,12));
  /* the same prop on two tabs */
  const rows={};doc.querySelectorAll("#propList .row[data-k]").forEach(r=>{rows[r.dataset.k]=r.dataset});
  w.go("top");await H.settle(400,8000);let mism=[];doc.querySelectorAll("#topList .top[data-k]").forEach(c=>{const r=rows[c.dataset.k];if(!r)return;["final","ev","med"].forEach(f=>{if(c.dataset[f]!==r[f])mism.push([c.dataset.k,f,c.dataset[f],r[f]])});if(c.dataset.grade&&c.dataset.grade!==r.grade)mism.push([c.dataset.k,"grade",c.dataset.grade,r.grade])});
  t("Board and Props show identical numbers for the same prop",!mism.length,mism.slice(0,5));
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
   t("Board: Best Available ranked list shows when nothing qualifies, labeled not profitable",w.topItems().length>0||(tl.querySelectorAll(".best-av .top").length>0&&/None of these is profitable/.test(txt)));
   t("Potential Value entries really clear min EV on the model alone at the actual price",(w.topItems.potential||[]).every(c=>c.evModel>=w.eval("SET.minEdge")&&Math.abs(c.evModel-w.SLProps.evSide(c.pRaw,c.rec.push||0,c.price))<1e-9))}
  w.go("top");await H.settle(500,10000);
  t("NFL: no slate-grade letters and no numbers or badges on near misses",!doc.querySelector("#nflTop .grade.rel")&&![...doc.querySelectorAll("#nflTop .top.lean .rank")].some(r=>r.textContent.trim())&&!doc.querySelector("#nflTop .top.lean .grade"));
  t("Board (NBA and NFL): no 'value grade' second letter",!/value grade/i.test((()=>{const c=doc.body.cloneNode(true);c.querySelectorAll("script,style").forEach(n=>n.remove());return c.textContent})()));
  const N=w.NFL&&w.NFL.N,hd=w.NFL&&w.NFL.header();
  if(N&&N.events.length){t("NFL week on screen still has games to play, or is the last week",!(N.week===N.curWeek&&N.events.every(e=>e.state==="post")&&N.stype===2&&N.week<18),{week:N.week});
    t("NFL header shows the NFL count",doc.getElementById("when").textContent.includes(`${hd.games} game`),doc.getElementById("when").textContent)}
  t("NFL: no page errors",!H.errors.length,H.errors.slice(0,5));H.close()}
console.log(`${pass} passed, ${fail} failed`);process.exitCode=fail?1:0;setTimeout(()=>process.exit(fail?1:0),100);
