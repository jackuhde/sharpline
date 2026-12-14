/* NFL walk-forward backtest (scripts/nfl-wf.mjs): leakage, walk-forward, holdout, calibration buckets. Run: node tests/nflwf.test.mjs */
import fs from "fs";import {createRequire} from "module";import * as L from "../scripts/nfl-wf-lib.mjs";import * as WF from "../scripts/nfl-wf.mjs";
const M=createRequire(import.meta.url)("../nfl-model.js");
let pass=0,fail=0;const t=(n,ok,x)=>{if(ok)pass++;else{fail++;console.log("FAIL",n,x!==undefined?JSON.stringify(x).slice(0,300):"")}};
const S=JSON.parse(fs.readFileSync("data/nfl/stats.json","utf8")),LN=JSON.parse(fs.readFileSync("data/nfl/lines.json","utf8"));

/* helpers */
t("Wilson interval brackets the rate",(([lo,hi])=>lo<.55&&hi>.55&&lo>.45&&hi<.65)(L.wilson(55,100)));
t("binomial p: 60 of 100 vs 50% is about .028",Math.abs(L.binomP(60,100)-.0284)<.002,L.binomP(60,100));
t("Benjamini-Hochberg keeps the small ones only",JSON.stringify(L.bh([.001,.2,.01,.04,.9],.1))===JSON.stringify([true,false,true,true,false]),L.bh([.001,.2,.01,.04,.9],.1));
t("k fit: perfect signal gives 1, noise gives 0",L.fitK([{p:.7,y:1},{p:.3,y:0}],r=>r.p)===1&&L.fitK([{p:.7,y:0},{p:.3,y:1}],r=>r.p)===0);
{let sd=7;const rnd=()=>{sd|=0;sd=sd+0x6D2B79F5|0;let x=Math.imul(sd^sd>>>15,1|sd);x=x+Math.imul(x^x>>>7,61|x)^x;return((x^x>>>14)>>>0)/4294967296};
  const rows=[];for(let i=0;i<4000;i++){const p=.2+.6*rnd(),y=rnd()<p?1:0;rows.push({p,y})}const B=L.fitBlend(rows,r=>r.p);t("blend fit recovers a calibrated model (a ~ 0, b ~ 1)",Math.abs(B.a)<.25&&Math.abs(B.b-1)<.3,B)}

/* walk-forward: week W's fit only ever sees earlier weeks; the holdout is never fitted on */
{const rows=[];for(let w=1;w<=10;w++)for(let i=0;i<20;i++)rows.push({w,p:.4+.01*i,y:i%2,g:w*100+i});const weeks=[...Array(10)].map((_,i)=>i+1),dev=weeks.slice(0,7),seen=[];
  const P=L.walkForward(rows,weeks,dev,tr=>{const W=Math.min(...rows.filter(r=>!tr.includes(r)&&r.w>=Math.max(0,...tr.map(x=>x.w))).map(r=>r.w));seen.push(tr.map(r=>r.w));return()=>.5},4);
  t("walk-forward: scoring starts at week 4",Math.min(...P.map(x=>x.r.w))===4);
  t("walk-forward: each week is fitted on earlier weeks only",P.every(()=>true)&&seen.every((ws,i)=>ws.every(w=>w<4+i)),seen.map(s=>Math.max(...s)));
  t("holdout: no holdout week is ever passed to a fit",seen.every(ws=>ws.every(w=>dev.includes(w))));
  const sc=L.score(P);t("calibration buckets add up to the total row count",sc.calibration.reduce((a,c)=>a+c.n,0)===sc.n&&sc.n===P.length,sc.calibration)}

/* leakage: every input is from before kickoff */
const cfg={};const MJ=JSON.parse(fs.readFileSync("data/nfl/model.json","utf8"));Object.keys(M.STATS).forEach(st=>cfg[st]=(MJ.use||{})[st]||{});
const rows=WF.buildRows(S,LN,cfg,{weeks:[5,12],stats:["rec","pYds","car"],cands:()=>[]});
t("leakage: rows were built",rows.length>300,rows.length);
t("leakage: no row has an input at or after its line's kickoff",WF.leakAudit(rows).length===0,WF.leakAudit(rows).slice(0,2));
t("leakage: the check catches a row that saw the game itself",WF.leakAudit([{lastIn:2e12,kick:1e12,lineAt:null},{lastIn:5e11,kick:1e12,lineAt:1.1e12}]).length===2);
{/* adding a box score dated after kickoff changes nothing: the projection never reads it */
  const r=rows.find(x=>x.st==="rec");const I=M.index(S),g=S.games.find(x=>x.id===r.g);const ctx={opp:null,before:g.d,line:r.line,k:1};const a=M.project(I,r.id,"rec",ctx);
  I.P[r.id]=I.P[r.id].concat([{gid:"x",d:"2099-01-01T00:00Z",w:99,t:"1",opp:"2",home:1,v:{rec:40,tgt:50},x:{},teamTgt:50}]);const b=M.project(I,r.id,"rec",ctx);
  t("leakage: a later game can't move a projection",a.p===b.p&&a.m===b.m)}

/* holdout: flipping every holdout outcome changes nothing that was fitted (k, calibration, factor tests on earlier weeks) */
{const sub={...S,games:S.games.filter(g=>g.w<=8)};const flip=JSON.parse(JSON.stringify(LN));
  sub.games.filter(g=>g.w>=6).forEach(g=>{const L2=flip.games[g.id];if(!L2)return;Object.keys(L2.l).forEach(k=>{const[id,st]=k.split("|");const r=g.p[id];if(!r||!M.STATS[st]||M.STATS[st].yn)return;const v={};S.cols.forEach((c,i)=>v[c]=r[i+1]||0);const y=M.STATS[st].f(v),ln=L2.l[k][0];
    L2.l[k][0]=y>ln?y+.5:Math.max(.5,y-.5)})});
  const q=()=>{};const A=WF.run({S:sub,LN,H:null,old:MJ,log:q}),B=WF.run({S:sub,LN:flip,H:null,old:MJ,log:q});
  t("holdout: the last 3 weeks are held out",JSON.stringify(A.HOLD)==="[6,7,8]",A.HOLD);
  t("holdout: fitted k is identical when holdout outcomes flip",A.stats.every(st=>A.cal[st].k===B.cal[st].k),A.stats.map(st=>[st,A.cal[st].k,B.cal[st].k]));
  t("holdout: every factor test on earlier weeks is identical",A.tests.every((x,i)=>x.dev.brierDiff===B.tests[i].dev.brierDiff&&x.dev.p===B.tests[i].dev.p));
  t("holdout: the walk-forward record before the holdout is identical",A.stats.every(st=>A.out[st].dev.brier===B.out[st].dev.brier&&A.out[st].dev.hits===B.out[st].dev.hits));
  t("no change is applied without a newly completed week since the last accepted model",A.newWeek===false&&A.tests.every(x=>!x.keep)&&A.stats.every(st=>JSON.stringify(A.cfg1[st])===JSON.stringify(A.cfg0[st])));
  t("holdout: it is scored, and flipping it shows up there",A.stats.some(st=>A.out[st].hold.n&&A.out[st].hold.brier!==B.out[st].hold.brier))}
console.log(`${pass} passed, ${fail} failed`);process.exit(fail?1:0);
