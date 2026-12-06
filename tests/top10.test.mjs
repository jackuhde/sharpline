/* Pregame Top 10 rule (Dec 2 2026) and its freeze gate. Run: node tests/top10.test.mjs */
import fs from "fs";let pass=0,fail=0;const t=(n,ok)=>{if(ok)pass++;else{fail++;console.log("FAIL",n)}};
const d=fs.readFileSync("scripts/engine/daily.mjs","utf8"),a=fs.readFileSync("ailines.js","utf8"),wf=fs.readFileSync(".github/workflows/pregame.yml","utf8");
t("candidates come from the calibrated chance, not the model alone",/const c=m\.cal;if\(!c\|\|c\.ev==null\|\|!c\.near/.test(d)&&!/cand\.push\(\{[^}]*side:m\.ai\.side/.test(d));
t("ranked by calibrated EV at the actual price (shrink applies only when the tuned rule says so)",/cand\.sort\(\(a,b\)=>b\.evRank-a\.evRank\)/.test(d)&&/T10R.shrink===1\)return c\.ev/.test(d)&&/price:c\.price,p:c\.p,ev:c\.ev/.test(d));
t("near 50/50 checks both posted prices",/const both=x\.o!=null&&x\.u!=null&&x\.o>=-150&&x\.o<=150&&x\.u>=-150&&x\.u<=150/.test(d)&&/near:R\.cal\.price!=null&&R\.cal\.p>=\.4&&R\.cal\.p<=\.6&&both/.test(d));
t("one per player, ten at most",/if\(top\.length>=10\|\|seen\.has\(c\.ath\)\)return/.test(d));
t("bets only when the market-anchored grade is B or better; others unproven",/bet=c\.evFinal!=null&&\["S","A","B"\]\.includes\(c\.grade\)/.test(d)&&/unproven:!bet/.test(d));
t("model alone is shown next to the market, not used to rank",/pModel:so\(m\.pAi\)/.test(d)&&/pMkt:so\(m\.pMkt\)/.test(d));
t("freeze window: first run within 6 h of first tip, late freeze if missed",/inWindow=firstTip&&NOW\.getTime\(\)>=firstTip-6\*3600e3/.test(d)&&/late:NOW\.getTime\(\)>firstTip/.test(d));
t("missing box scores no longer block the Top 10 past 1 h before tip",/topOk=dataComplete\|\|\(firstTip&&NOW\.getTime\(\)>=firstTip-3600e3\)/.test(d));
t("gate state is published for debugging",/out\.top10Gate=/.test(d));
t("frozen file is write-once",/writeOnce\(tP,/.test(d)&&/refusing to overwrite permanent record/.test(d));
t("pregame runs start early enough for matinee slates",/cron: "11 13,15,17,19,20,21,22,23/.test(wf));
t("UI caps the displayed EV",/const CAP=\.10/.test(a)&&/evCap\(x\.ev\)/.test(a));
t("UI labels old-rule lists and unproven picks",/Frozen under the old rule/.test(a)&&/Unproven/.test(a));
/* every frozen Top 10 keeps its fields (permanent records are never rewritten by this change) */
for(const f of fs.readdirSync("data/engine/top10")){const T=JSON.parse(fs.readFileSync("data/engine/top10/"+f,"utf8"));t("frozen "+f+" has list and frozen time",Array.isArray(T.list)&&T.frozen)}
/* the page reads each Top 10 pick's own result ("top:"+id, graded on the Top 10's side and price) before the ledger
   pick's result under the bare id (graded on the model's side, which can differ). Dec 4: reading the bare id first flipped results. */
{const src=fs.readFileSync(new URL("../ailines.js",import.meta.url),"utf8");const uses=src.match(/R\[[^\]]*x\.id\][^;,)]*/g)||[];
  const bad=uses.filter(u=>!/^R\["top:"\+x\.id\]/.test(u));t("Top 10 results: the page reads the top: entry first",uses.length>=2&&!bad.length,uses)}
console.log(`${pass} passed, ${fail} failed`);process.exit(fail?1:0);
