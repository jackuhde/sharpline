/* NFL Prop Top 10 tracker (Dec 7 2026): built by the app's own NFL code in jsdom, frozen once per game day, record by week.
   Uses the recorded slate fixtures plus fake prop lines (tests/fixtures/nfltop/inject.js). Run: node tests/nfltop.test.mjs */
import fs from "fs";import os from "os";import path from "path";import {execFileSync} from "child_process";
let pass=0,fail=0;const t=(n,ok,x)=>{if(ok)pass++;else{fail++;console.log("FAIL",n,x!==undefined?JSON.stringify(x):"")}};
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"nt-")),run=now=>execFileSync("node",["scripts/engine/nfltop.mjs"],{env:{...process.env,NT_OUT:tmp,NT_FIXTURES:"tests/fixtures/slate",NT_INJECT:"tests/fixtures/nfltop/inject.js",NT_NOW:now}}).toString();
run("2026-12-06T08:00:00Z");t("no list more than 6 hours before the first kickoff",!fs.existsSync(`${tmp}/2026-12-06.json`));
const out=run("2026-12-06T15:00:00Z");const F=JSON.parse(fs.readFileSync(`${tmp}/2026-12-06.json`,"utf8"));
t("freezes the game day's Top 10 inside the window",F.list.length===10&&F.frozen&&F.week===13,out);
t("one pick per player",new Set(F.list.map(x=>x.ath)).size===F.list.length);
t("picks are near 50/50 and carry what grading needs",F.list.every(x=>x.p>=.4&&x.p<=.6&&x.evid&&x.ath&&x.st&&x.line!=null&&(x.side==="o"||x.side==="u")));
t("ranked by EV",F.list.every((x,i)=>!i||F.list[i-1].ev>=x.ev));
{const MJ=JSON.parse(fs.readFileSync("data/nfl/model.json","utf8"));const ok=st=>{const b=MJ.byStat[st];return b&&(b.trusted!=null?b.trusted:b.picks>=100&&b.hit>=.54)};
  t("stats with No lean (untrusted, k = 0) never reach the Top 10",F.list.every(x=>ok(x.st)&&MJ.k[x.st]>0),F.list.map(x=>x.st));
  t("every untrusted stat has k = 0, so the app shows No lean",Object.keys(MJ.byStat).every(st=>ok(st)||MJ.k[st]===0))}
const before=fs.readFileSync(`${tmp}/2026-12-06.json`,"utf8");run("2026-12-06T17:00:00Z");t("a later run never rewrites the saved day",fs.readFileSync(`${tmp}/2026-12-06.json`,"utf8")===before);
const R=JSON.parse(fs.readFileSync(`${tmp}/record.json`,"utf8"));t("record.json groups by NFL week",R.weeks.length===1&&R.weeks[0].week===13&&R.weeks[0].days[0].date==="2026-12-06"&&R.total.picks===10,R.weeks);
fs.rmSync(tmp,{recursive:true,force:true});
console.log(`${pass} passed, ${fail} failed`);process.exit(fail?1:0);
