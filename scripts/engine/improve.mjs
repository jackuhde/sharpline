// Evidence-based self-improvement with version control.
// 1. Score the current version walk-forward. 2. Try one change at a time to each parameter (coordinate search).
// 3. Choose only on the VALIDATION weeks (every evaluated week but the last). 4. Score the winner once on the untouched
//    TEST week. 5. Promote only if validation improves by a margin AND the test week is no worse (beyond noise) AND no
//    stat gets clearly worse. Every promotion writes a new version with its evidence; old versions are never edited.
// 6. Revert: if the live record of the current version (data/engine/audit.json) shows it doing clearly worse than its
//    parent on the same graded picks, the parent is restored as a new version entry.
// Usage: node scripts/engine/improve.mjs [--force]  (normally runs weekly, Mondays, from the props-history workflow)
import fs from "fs";import {E,readJSON,writeJSON,loadParams,ll} from "./core.mjs";import {run} from "./backtest.mjs";
const REG="data/engine/models/registry.json";
const reg=readJSON(REG)||{current:"v1",versions:[{id:"v1",created:new Date().toISOString(),params:{...E.DEFAULTS},parent:null,reason:"initial independent engine (Dec 1 2026)",evidence:null}]};
const today=new Date(),force=process.argv.includes("--force");
if(!force&&today.getUTCDay()!==1&&reg.versions.length>1){console.log("not Monday; skipping (use --force)");process.exit(0)}
const cur=loadParams();const P0={...E.DEFAULTS,...cur.params};
function score(params){const R=run(params);const W=[...new Set(R.entries.map(e=>e.w))].sort((a,b)=>a-b),test=W.at(-1);
  const sc=sel=>{let s=0,n=0;R.entries.forEach(e=>{if(!e.open||e.act===e.open.l||!sel(e))return;s+=ll(e.open.p,e.act>e.open.l?1:0);n++});return{ll:n?s/n:9,n}};
  const val=sc(e=>e.w<test),tst=sc(e=>e.w===test),byStat={};E.ALL.forEach(st=>{byStat[st]=sc(e=>e.w<test&&e.st===st)});
  /* paired differences per line make the comparison fair (same lines, same outcomes) */
  return{val,tst,byStat,R,per:R.entries.filter(e=>e.open&&e.act!==e.open.l).map(e=>({w:e.w,key:e.gid+"|"+e.ath+"|"+e.st,l:ll(e.open.p,e.act>e.open.l?1:0)})),test}}
const SPACE={hlRate:[8,12,18,26,40,60,100],m0:[20,40,60,100,150,250,400],hlMin:[3,4.5,6,9,14],oppK:[500,1000,1500,3000,6000],paceExp:[0,.3,.6,.9],redist:[0,.35,.7,1],blowB:[0,.025,.05],rounds:[30,60,100],lam:[10,30,80]};
const t0=Date.now(),base=score(P0);let best={P:P0,s:base},tried=[];
for(const [k,vals] of Object.entries(SPACE)){for(const v of vals){if(v===best.P[k])continue;const P={...best.P,[k]:v},s=score(P);tried.push({k,v,val:+s.val.ll.toFixed(5)});if(s.val.ll<best.s.val.ll-1e-5)best={P,s}}
  if(Date.now()-t0>20*60e3)break}
const paired=(a,b,sel)=>{const m=new Map(a.per.filter(sel).map(x=>[x.key,x.l]));const d=b.per.filter(sel).filter(x=>m.has(x.key)).map(x=>x.l-m.get(x.key));const mu=d.reduce((s,x)=>s+x,0)/(d.length||1),sd=Math.sqrt(d.reduce((s,x)=>s+(x-mu)**2,0)/Math.max(1,d.length-1));return{n:d.length,diff:+mu.toFixed(5),z:d.length?+(mu/(sd/Math.sqrt(d.length))).toFixed(2):0}};
const vDiff=paired(base,best.s,x=>x.w<base.test),tDiff=paired(base,best.s,x=>x.w===base.test);
const worseStats=E.ALL.filter(st=>{const d=paired(base,best.s,x=>x.w<base.test&&x.key.endsWith("|"+st));return d.n>=100&&d.diff>.004&&d.z>2});
const changed=Object.keys(SPACE).filter(k=>best.P[k]!==P0[k]);
const pass=changed.length&&vDiff.diff<-.0015&&vDiff.z<-2&&tDiff.diff<.002&&!worseStats.length;
const evidence={date:today.toISOString(),validation:{before:+base.val.ll.toFixed(5),after:+best.s.val.ll.toFixed(5),lines:base.val.n,paired:vDiff},test:{before:+base.tst.ll.toFixed(5),after:+best.s.tst.ll.toFixed(5),lines:base.tst.n,paired:tDiff},worseStats,changed:Object.fromEntries(changed.map(k=>[k,[P0[k],best.P[k]]])),tried:tried.length};
/* revert check from the live record */
const audit=readJSON("data/engine/audit.json");let reverted=null;
if(audit&&audit.versionCompare&&audit.versionCompare.current===reg.current&&audit.versionCompare.n>=300&&audit.versionCompare.z>2.5){const curV=reg.versions.find(v=>v.id===reg.current),par=curV&&reg.versions.find(v=>v.id===curV.parent);
  if(par){const id="v"+(reg.versions.length+1);reg.versions.push({id,created:today.toISOString(),params:par.params,parent:reg.current,reason:`revert: ${reg.current} did worse than ${par.id} on ${audit.versionCompare.n} live graded lines (z ${audit.versionCompare.z})`,evidence:audit.versionCompare});reg.current=id;reverted=id}}
if(!reverted&&pass){const id="v"+(reg.versions.length+1);reg.versions.push({id,created:today.toISOString(),params:best.P,parent:reg.current,reason:`changed ${changed.map(k=>`${k} ${P0[k]}→${best.P[k]}`).join(", ")}: lower log loss on validation weeks and no worse on the untouched test week`,evidence});reg.current=id}
reg.lastRun={date:today.toISOString(),promoted:!reverted&&pass?reg.current:null,reverted,evidence,secs:Math.round((Date.now()-t0)/1000)};
writeJSON(REG,reg);console.log(JSON.stringify(reg.lastRun,null,1));
