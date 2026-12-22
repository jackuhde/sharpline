/* Pregame injury log (Dec 22 2026). Run: node tests/injlog.test.mjs */
import {parseReport,addRead,statusAt,outAt} from "../scripts/engine/injlog.mjs";
let pass=0,fail=0;const t=(n,ok,x)=>{if(ok)pass++;else{fail++;console.log("FAIL",n,x!==undefined?JSON.stringify(x):"")}};
const rep=list=>({injuries:[{id:"1",injuries:list.filter(x=>x.tm==="1").map(x=>({athlete:{id:x.id,displayName:x.n},status:x.s,shortComment:x.c||""}))},
  {id:"2",injuries:list.filter(x=>x.tm==="2").map(x=>({athlete:{id:x.id,displayName:x.n},status:x.s,shortComment:x.c||""}))}]});
const r1=rep([{id:"10",n:"A",tm:"1",s:"Questionable"},{id:"20",n:"B",tm:"2",s:"Out"}]);
t("parses id, team and status",parseReport(r1)["10"].team==="1"&&parseReport(r1)["20"].status==="Out");
let L=addRead(null,r1,"2026-12-22T15:00:00Z","2026-12-22");
t("first read logs both players",L.reads.length===1&&L.players["10"].hist.length===1&&L.players["20"].hist.length===1);
L=addRead(L,r1,"2026-12-22T18:00:00Z","2026-12-22");
t("an unchanged read adds no entries",L.reads.length===2&&L.players["10"].hist.length===1);
const before=JSON.stringify(L);
const L2=addRead(L,rep([{id:"10",n:"A",tm:"1",s:"Out"}]),"2026-12-22T22:00:00Z","2026-12-22");
t("the earlier log object is not changed",JSON.stringify(L)===before);
t("a status change is appended, old entry kept",L2.players["10"].hist.length===2&&L2.players["10"].hist[0][1]==="Questionable");
t("a player who drops off gets an off-report entry",L2.players["20"].hist.at(-1)[1]==="off report");
t("status as of an earlier time uses only what was known then",statusAt(L2,"10","2026-12-22T19:00:00Z").status==="Questionable"&&statusAt(L2,"10","2026-12-22T23:00:00Z").status==="Out");
t("before the first read: unknown",statusAt(L2,"10","2026-12-22T10:00:00Z")===null);
t("teammates out as of a time",outAt(L2,"1","2026-12-22T19:00:00Z").length===0&&outAt(L2,"1","2026-12-22T23:00:00Z")[0]==="10");
t("off report means not out",outAt(L2,"2","2026-12-22T23:00:00Z").length===0&&outAt(L2,"2","2026-12-22T16:00:00Z")[0]==="20");
t("a failed or empty read records nothing",addRead(L2,{},"2026-12-23T00:00:00Z","2026-12-22").reads.length===3);
console.log(`${pass} passed, ${fail} failed`);process.exit(fail?1:0);
