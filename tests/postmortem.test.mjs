/* Postgame audit (Dec 9 2026): every graded pick gets one cause when it loses, and the counts add up. Run: node tests/postmortem.test.mjs */
import fs from "fs";import {execFileSync} from "child_process";
let pass=0,fail=0;const t=(n,ok,x)=>{if(ok)pass++;else{fail++;console.log("FAIL",n,x!==undefined?JSON.stringify(x):"")}};
const night=fs.readdirSync("data/engine/results").filter(f=>/^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().pop().slice(0,10);
const keep=fs.existsSync(`data/engine/postmortem/${night}.json`)?fs.readFileSync(`data/engine/postmortem/${night}.json`):null,keepL=fs.existsSync("data/engine/postmortem/latest.json")?fs.readFileSync("data/engine/postmortem/latest.json"):null;
execFileSync("node",["scripts/engine/postmortem.mjs",night],{env:{...process.env,PM_NO_SEASON:"1"}});
const O=JSON.parse(fs.readFileSync(`data/engine/postmortem/${night}.json`,"utf8")),L=O.ledger;
const causes=Object.values(L.byCause.all).reduce((s,v)=>s+v.n,0);
t("every losing pick has exactly one cause",causes===L.all.L,{causes,losses:L.all.L});
t("last night's causes add up to last night's losses",Object.values(L.byCause.lastNight).reduce((s,v)=>s+v.n,0)===L.lastNight.L);
t("Top 10 picks are a subset of the ledger",L.top10All.n<=L.all.n&&O.tonight.top10.every(x=>x.top10>=1&&x.top10<=10));
t("each Top 10 pick keeps line, price, projection, chance, grade, version and timestamp",O.tonight.top10.every(x=>x.line!=null&&x.price!=null&&x.proj!=null&&x.p!=null&&x.grade&&x.version&&x.ts));
t("breakdowns cover both sides",L.breakdown.side.Over&&L.breakdown.side.Under);
{const D=O.top10Dash;t("Top 10 dashboard: recommended + shadow = all",D&&D.recommended.n+D.shadow.n===D.all.n,D&&{a:D.all.n,r:D.recommended.n,s:D.shadow.n});
  t("Top 10 dashboard: grades, stats and sides each add up to all",["byGrade","byStat","bySide","byOdds","byWeek","byRuleVersion"].every(k=>Object.values(D[k]).reduce((q,v)=>q+v.n,0)===D.all.n));
  t("Top 10 dashboard: last 7 days is within last 30",D.last7.n<=D.last30.n&&D.last30.n<=D.all.n)}
if(keep)fs.writeFileSync(`data/engine/postmortem/${night}.json`,keep);if(keepL)fs.writeFileSync("data/engine/postmortem/latest.json",keepL);
console.log(`${pass} passed, ${fail} failed`);process.exit(fail?1:0);
