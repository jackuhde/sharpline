// Evidence-based self-improvement with version control (rule tightened Dec 1 2026 after the review).
// RULE: a parameter change ships only if it improves walk-forward log loss on AT LEAST 3 HELD-OUT WEEKS (weeks never used to
// choose it), with the improvement and its 95% interval reported, the interval entirely below zero, and no stat
// significantly worse. Candidate changes are chosen on the earlier validation weeks only.
//  1. Score the current version walk-forward (Sharpline's own chance at DraftKings' opening line, every line).
//  2. Coordinate search, one parameter at a time, scored on the validation weeks (all evaluated weeks except the last 3).
//  3. Score the winner once on the 3 held-out weeks; paired line-by-line against the current version.
//  4. Promote only if the rule passes. Every promotion or revert writes a new version entry; old entries are never edited.
//  5. Revert: the current version is re-checked against its parent on the held-out weeks under the same rule, and from the
//     live record (data/engine/audit.json, shadow predictions). If it fails, the parent's parameters return as a new version.
// Usage: node scripts/engine/improve.mjs [--force]  (runs every morning from the props-history workflow with --force since Dec 9;
// without --force it runs only on Mondays)
import {E,readJSON,writeJSON,loadParams,ll} from "./core.mjs";import {run} from "./backtest.mjs";
const REG="data/engine/models/registry.json",HELD=3;
const reg=readJSON(REG)||{current:"v1",versions:[{id:"v1",created:new Date().toISOString(),params:{...E.DEFAULTS},parent:null,reason:"initial independent engine",evidence:null}]};
const today=new Date(),force=process.argv.includes("--force");
if(!force&&today.getUTCDay()!==1){console.log("not Monday; skipping (use --force)");process.exit(0)}
const cur=loadParams();const P0={...E.DEFAULTS,...cur.params};
function score(params){const R=run(params);const W=[...new Set(R.entries.map(e=>e.w))].sort((a,b)=>a-b),held=W.slice(-HELD),valW=W.slice(0,-HELD);
  const per=R.entries.filter(e=>e.act!==e.open.l).map(e=>({w:e.w,st:e.st,key:e.gid+"|"+e.ath+"|"+e.st,l:ll(e.open.p,e.act>e.open.l?1:0)}));
  const mean=sel=>{const a=per.filter(sel);return{ll:a.length?a.reduce((s,x)=>s+x.l,0)/a.length:9,n:a.length}};
  return{per,held,valW,val:mean(x=>valW.includes(x.w)),tst:mean(x=>held.includes(x.w)),weeks:W}}
const paired=(a,b,sel)=>{const m=new Map(a.per.filter(sel).map(x=>[x.key,x.l]));const d=b.per.filter(sel).filter(x=>m.has(x.key)).map(x=>x.l-m.get(x.key));
  const n=d.length,mu=d.reduce((s,x)=>s+x,0)/(n||1),sd=Math.sqrt(d.reduce((s,x)=>s+(x-mu)**2,0)/Math.max(1,n-1)),se=sd/Math.sqrt(n||1);
  return{n,diff:+mu.toFixed(5),lo95:+(mu-1.96*se).toFixed(5),hi95:+(mu+1.96*se).toFixed(5),z:n?+(mu/se).toFixed(2):0}};
const rule=(a,b)=>{const t=paired(a,b,x=>a.held.includes(x.w)),worse=E.ALL.filter(st=>{const d=paired(a,b,x=>a.held.includes(x.w)&&x.st===st);return d.n>=100&&d.lo95>0});
  return{heldOutWeeks:a.held.length,test:t,worseStats:worse,pass:a.held.length>=HELD&&t.hi95<0&&!worse.length}};
const t0=Date.now(),base=score(P0);const log={date:today.toISOString(),weeks:base.weeks.length,heldOut:base.held,validation:base.valW};
/* 1. re-check the current version against its parent under this rule (v2 was promoted on one test week) */
const curV=reg.versions.find(v=>v.id===reg.current),parV=curV&&curV.parent&&reg.versions.find(v=>v.id===curV.parent);
if(parV&&base.held.length>=HELD&&!(curV.evidence&&curV.evidence.rule==="3 held-out weeks")){const ps=score({...E.DEFAULTS,...parV.params}),r=rule(ps,base);
  log.recheck={current:curV.id,parent:parV.id,...r};
  if(!r.pass){const id="v"+(reg.versions.length+1);reg.versions.push({id,created:today.toISOString(),params:parV.params,parent:curV.id,reason:`revert: ${curV.id} did not pass the 3-held-out-week rule against ${parV.id} (log loss change ${r.test.diff}, 95% interval ${r.test.lo95} to ${r.test.hi95} on ${r.test.n} lines)`,evidence:{rule:"3 held-out weeks",...r}});
    reg.current=id;log.result=`reverted to ${parV.id}'s parameters as ${id}`;reg.lastRun=log;writeJSON(REG,reg);console.log(JSON.stringify(log,null,1));process.exit(0)}
  curV.evidence={...(curV.evidence||{}),rule:"3 held-out weeks",recheck:r}}
if(base.held.length<HELD||!base.valW.length){reg.lastRun={...log,result:`not enough evaluated weeks to search (need ${HELD} held out plus at least 1 for validation; have ${base.weeks.length}); no change`};writeJSON(REG,reg);console.log(reg.lastRun.result);process.exit(0)}
/* 2. search on validation weeks only */
/* minShr (Dec 19 2026): minutes regression to the mean; passed a walk-forward validation and an untouched holdout (Dec 10-17)
   on its own, see MODEL_CHANGELOG.md. Listed first so the search tries it before the other knobs. */
const SPACE0={minShr:[0,.1,.2,.3],calib:[0,1],hlRate:[8,12,18,26,40,60,100],m0:[20,40,60,100,150,250,400],hlMin:[3,4.5,6,9,14],oppK:[500,1000,1500,3000,6000],paceExp:[0,.3,.6,.9],redist:[0,.35,.7,1],blowB:[0,.025,.05],rounds:[30,60,100],lam:[10,30,80]};
/* --only=a,b limits the search to those parameters (Dec 2 2026: the calibration was shipped on its own so its effect is clear) */
const only=(process.argv.find(a=>a.startsWith("--only="))||"").slice(7).split(",").filter(Boolean);
const SPACE=only.length?Object.fromEntries(Object.entries(SPACE0).filter(([k])=>only.includes(k))):SPACE0;
let best={P:P0,s:base},tried=0;
for(const [k,vals] of Object.entries(SPACE)){for(const v of vals){if(v===(best.P[k]??0))continue;const P={...best.P,[k]:v},s=score(P);tried++;if(s.val.ll<best.s.val.ll-1e-5)best={P,s}}if(Date.now()-t0>25*60e3)break}
const changed=Object.keys(SPACE).filter(k=>(best.P[k]??0)!==(P0[k]??0)),r=rule(base,best.s);
const evidence={rule:"3 held-out weeks",date:today.toISOString(),validation:{before:+base.val.ll.toFixed(5),after:+best.s.val.ll.toFixed(5),lines:base.val.n},heldOut:{weeks:base.held,before:+base.tst.ll.toFixed(5),after:+best.s.tst.ll.toFixed(5),lines:base.tst.n,change:r.test},worseStats:r.worseStats,changed:Object.fromEntries(changed.map(k=>[k,[P0[k],best.P[k]]])),tried};
/* 3. revert check from the live record (shadow predictions of the parent on the same graded lines) */
const audit=readJSON("data/engine/audit.json");let reverted=null;
if(audit&&audit.versionCompare&&audit.versionCompare.current===reg.current&&audit.versionCompare.n>=300&&audit.versionCompare.z>2.5&&parV){const id="v"+(reg.versions.length+1);
  reg.versions.push({id,created:today.toISOString(),params:parV.params,parent:reg.current,reason:`revert: ${reg.current} did worse than ${parV.id} on ${audit.versionCompare.n} live graded lines (z ${audit.versionCompare.z})`,evidence:audit.versionCompare});reg.current=id;reverted=id}
if(!reverted&&changed.length&&r.pass){const id="v"+(reg.versions.length+1);reg.versions.push({id,created:today.toISOString(),params:best.P,parent:reg.current,reason:`changed ${changed.map(k=>`${k} ${P0[k]}→${best.P[k]}`).join(", ")}: log loss ${r.test.diff} on ${r.test.n} lines over ${HELD} held-out weeks (95% interval ${r.test.lo95} to ${r.test.hi95})`,evidence});reg.current=id}
reg.lastRun={...log,promoted:!reverted&&changed.length&&r.pass?reg.current:null,reverted,evidence,secs:Math.round((Date.now()-t0)/1000),
  result:reverted?`reverted to ${reverted}`:changed.length&&r.pass?`promoted ${reg.current}`:changed.length?`best candidate failed the held-out rule (change ${r.test.diff}, 95% interval ${r.test.lo95} to ${r.test.hi95})`:"no candidate beat the current version on validation"};
writeJSON(REG,reg);console.log(JSON.stringify(reg.lastRun,null,1));
