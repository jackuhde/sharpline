/* Prop Top 10 automatic tuning (Dec 6 2026): changes ship only on walk-forward evidence. Run: node tests/top10rule.test.mjs */
import fs from "fs";import os from "os";import path from "path";import {execFileSync} from "child_process";
let pass=0,fail=0;const t=(n,ok,x)=>{if(ok)pass++;else{fail++;console.log("FAIL",n,x!==undefined?JSON.stringify(x):"")}};
const root=process.cwd(),script=path.join(root,"scripts/engine/top10rule.mjs");
const mk=wf=>({top10Tuning:{live:"m0k1",best:{key:"m1.5k1",margin:1.5,shrink:1},variants:{"m1.5k1":{n:254}},walkForward:{days:12,dailyDiff:.6,se:1.2,selected:{roi:{mean:0}},live:{roi:{mean:-.07}},...wf}}});
function run(dir,B){fs.mkdirSync(path.join(dir,"data/engine/models"),{recursive:true});fs.writeFileSync(path.join(dir,"data/engine/backtest.json"),JSON.stringify(B));
  fs.symlinkSync(path.join(root,"scripts"),path.join(dir,"scripts"),"dir");execFileSync("node",[script],{cwd:dir});return JSON.parse(fs.readFileSync(path.join(dir,"data/engine/models/top10rule.json"),"utf8"))}
const tmp=()=>fs.mkdtempSync(path.join(os.tmpdir(),"t10r-"));
let R=run(tmp(),mk({}));t("weak evidence (z 0.5): the live rule stays",R.current==="r1"&&R.versions.length===1&&R.checks.at(-1).changed===false,R.checks);
R=run(tmp(),mk({dailyDiff:.6,se:.4}));t("strong evidence (z 1.5, 12 days, better ROI): changes to the best version",R.current==="r2"&&R.versions[1].margin===1.5&&R.versions[1].parent==="r1",R.current);
t("the new version records its evidence and reason",R.versions[1].evidence&&/walk-forward over 12 test days/.test(R.versions[1].reason));
t("the first version is kept unchanged",R.versions[0].margin===0&&R.versions[0].shrink===1);
R=run(tmp(),mk({dailyDiff:.6,se:.4,days:8}));t("fewer than 10 test days: no change",R.current==="r1");
R=run(tmp(),mk({dailyDiff:.6,se:.4,selected:{roi:{mean:-.1}}}));t("worse ROI: no change",R.current==="r1");
R=run(tmp(),mk({dailyDiff:-.6,se:.4}));t("worse units per day: no change",R.current==="r1");
console.log(`${pass} passed, ${fail} failed`);process.exit(fail?1:0);
