/* Honest track record (Dec 2 2026): sample sizes, repeated windows, small-sample warning, 95% intervals. Run: node tests/record.test.mjs */
import fs from "fs";let pass=0,fail=0;const t=(n,ok,x)=>{if(ok)pass++;else{fail++;console.log("FAIL",n,x===undefined?"":JSON.stringify(x))}};
const A=JSON.parse(fs.readFileSync("data/engine/audit.json","utf8")),W=A.ledger.windows,ai=fs.readFileSync("ailines.js","utf8");
t("audit reports slates covered",A.sample&&typeof A.sample.slates==="number");
t("small-sample warning until 14 slates",A.sample.slates>=14?!A.sample.warning:/Small sample/.test(A.sample.warning));
for(const [k,s] of Object.entries(W)){if(!s.n)continue;
  t(k+": slates counted",s.slates>=1);
  t(k+": win-rate interval contains the rate",!s.winCi||(s.winCi[0]<=s.winPct&&s.winPct<=s.winCi[1]),[s.winPct,s.winCi]);
  t(k+": ROI interval contains ROI",!s.roiCi||(s.roiCi[0]<=s.roi+.01&&s.roi-.01<=s.roiCi[1]),[s.roi,s.roiCi])}
const dates=["days7","days14","days30","season","allTime"];
for(let i=1;i<dates.length;i++){const s=W[dates[i]],p=W[dates[i-1]];if(s.n&&p.n&&s.n===p.n&&s.firstDay===p.firstDay)t(dates[i]+" marked as repeating a shorter window",!!s.sameAs)}
["last10","last25","last50","last100"].forEach(k=>{if(W[k].n&&W[k].slates<=1)t(k+" flagged as one slate",W[k].oneSlate===true)});
t("UI shows slates, intervals, greys repeats and the warning",/<th>Slates<\/th>/.test(ai)&&/95%:/.test(ai)&&/no extra data yet/.test(ai)&&/SM\.warning/.test(ai));
console.log(`${pass} passed, ${fail} failed`);process.exit(fail?1:0);
