/* NBA: who's on the court now (live.js onCourt). Run: node tests/oncourt.test.mjs */
import fs from "fs";import {createRequire} from "module";const L=createRequire(import.meta.url)("../live.js");
let pass=0,fail=0;const t=(n,ok,x)=>{if(ok)pass++;else{fail++;console.log("FAIL",n,x!==undefined?JSON.stringify(x).slice(0,300):"")}};
const j=JSON.parse(fs.readFileSync("tests/fixtures/"+fs.readdirSync("tests/fixtures").find(f=>/^play_nba_\d+\.json$/.test(f)),"utf8"));
const B=L.parseBox(j);t("five per team",B.onCourt&&Object.values(B.onCourt.teams).every(a=>a.length===5),B.onCourt);
/* without ESPN's live flags, the lineups come from starters plus every substitution, and they agree with ESPN's */
const noAct=JSON.parse(JSON.stringify(j));noAct.boxscore.players.forEach(T=>T.statistics.forEach(S=>S.athletes.forEach(A=>{delete A.active})));
const D=L.onCourt(noAct);t("from the play-by-play when ESPN has no live flags",D.source==="plays"&&D.fixes===0);
t("the play-by-play lineups match ESPN's on-court flags",Object.keys(B.onCourt.teams).every(k=>[...B.onCourt.teams[k]].sort().join()===[...D.teams[k]].sort().join()),{espn:B.onCourt.teams,plays:D.teams});
/* at every point of the game: five a side, and everyone in a play is on the court */
let bad=0;for(let n=20;n<j.plays.length;n+=37){const cut={...noAct,plays:noAct.plays.slice(0,n)},O=L.onCourt(cut);const team={};noAct.boxscore.players.forEach(T=>T.statistics.forEach(S=>S.athletes.forEach(A=>team[A.athlete.id]=String(T.team.id))));
  if(!Object.values(O.teams).every(a=>a.length===5))bad++;const p=cut.plays[cut.plays.length-1];if(!/substitution|timeout/i.test(p.type.text))(p.participants||[]).forEach(x=>{const id=x.athlete.id;if(team[id]&&!O.teams[team[id]].includes(id))bad++})}
t("five a side and every player in a play is on the court, all game long",!bad,bad);
console.log(`${pass} passed, ${fail} failed`);process.exit(fail?1:0);
