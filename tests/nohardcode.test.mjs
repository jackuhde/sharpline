/* No accuracy result is typed into the front end (Dec 2 2026, step 8): log losses, Briers, records and ROIs come from
   data/engine/backtest.json or audit.json. Run: node tests/nohardcode.test.mjs */
import fs from "fs";let pass=0,fail=0;const t=(n,ok,x)=>{if(ok)pass++;else{fail++;console.log("FAIL",n,x===undefined?"":JSON.stringify(x))}};
const files=["index.html","ailines.js","nfl.js","gamemodel.js","recs.js","tracker2.js","profile.js","nfl-profile.js","livegame.js"];
for(const f of files){const s=fs.readFileSync(f,"utf8").replace(/\/\*[\s\S]*?\*\//g,"");
  /* a log loss or Brier written as a literal (0.6xx / 0.7xx / 0.2xx with 3+ decimals), other than the coin-flip 0.693 */
  const lits=(s.match(/(^|[^0-9.a-zA-Z_])0\.(?:6[0-9]|7[0-9]|2[0-9])[0-9]{1,2}(?![0-9])/g)||[]).map(x=>x.replace(/^[^0]/,"")).filter(x=>x!=="0.693");
  t(f+": no typed log-loss or Brier numbers",!lits.length,lits);
  t(f+": no typed records or ROI claims",!/\b\d+ of last \d+|went \d+-\d+|\+\d+(\.\d)?% ROI/.test(s))}
const ix=fs.readFileSync("index.html","utf8");
t("Potential Value reads the accuracy sentence from the files",/Model alone vs DraftKings so far: \$\{modelVsMarket\(\)\}/.test(ix)&&/data\/engine\/backtest\.json/.test(ix)&&/data\/engine\/audit\.json/.test(ix));
console.log(`${pass} passed, ${fail} failed`);process.exit(fail?1:0);
