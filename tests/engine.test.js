/* Independent engine: independence from sportsbook numbers, distribution math, Monte Carlo vs exact, market math,
   permanent-record rules, grading idempotence and walk-forward leakage. Run: node tests/engine.test.js */
const fs=require("fs"),path=require("path"),cp=require("child_process"),os=require("os");
const E=require("../engine.js"),M=require("../market.js");let pass=0,fail=0;
const t=(n,ok)=>{if(ok)pass++;else{fail++;console.log("FAIL",n)}};
const root=path.join(__dirname,".."),raw=JSON.parse(fs.readFileSync(path.join(root,"data/props-history.json"),"utf8"));
/* a small slice keeps the test fast */
const ids=Object.keys(raw.games).sort((a,b)=>raw.games[a].d<raw.games[b].d?-1:1).slice(0,140);const small={games:Object.fromEntries(ids.map(i=>[i,raw.games[i]]))};
function runAll(R){const games=E.buildGames(R),S=new E.State(),rows=[];const byD={};games.forEach(g=>(byD[g.d]=byD[g.d]||[]).push(g));
  for(const d of Object.keys(byD).sort()){for(const g of byD[d])for(const r of g.pl){if(!r.played)continue;const home=r.team===g.hid;const pr=S.project(r.ath,{team:r.team,opp:home?g.aid:g.hid,home,d});if(pr){pr.y={};E.STATS.forEach(k=>pr.y[k]=+r[k]||0);rows.push(pr)}}byD[d].forEach(g=>S.add(g))}
  return{rows,S}}
/* 1. independence: scramble every market number; projections must not move by a single byte */
const scr=JSON.parse(JSON.stringify(small));let k=1;for(const g of Object.values(scr.games)){g.sp=(k++%17)-8;g.tot=150+(k%90);g.pr=(g.pr||[]).map(p=>[p[0],p[1],p[2]+7,-400,350,p[5]-3,250,-300])}
const A=runAll(small),B=runAll(scr);
t("no sportsbook field survives buildGames",E.buildGames(small).every(g=>!("sp"in g)&&!("tot"in g)&&!("pr"in g)));
const fitA=E.fitCut(A.rows.slice(0,2500),{rounds:10}),fitB=E.fitCut(B.rows.slice(0,2500),{rounds:10});
t("projections identical when every line and price changes",JSON.stringify(A.rows.slice(-200).map(r=>[r.ath,r.mu]))===JSON.stringify(B.rows.slice(-200).map(r=>[r.ath,r.mu])));
t("fitted models identical when every line and price changes",JSON.stringify(fitA)===JSON.stringify(fitB));
t("engine source never reads a market field",!/\.(sp|tot|mlh|mla|pr)\b(?!\s*=>)/.test(fs.readFileSync(path.join(root,"engine.js"),"utf8").replace(/\bpr\.|\(pr,|\bpr\b/g,"")));
/* 2. walk-forward: every projection uses only earlier games */
t("no projection sees its own game or later",A.rows.every(r=>r.lastPlayed<r.d));
/* 3. distribution math */
const r0=A.rows[A.rows.length-5];let okSum=true,okP=true,okFair=true,okOdds=true;
for(const s of E.ALL){const p=E.pmf(r0,s,fitA),sum=p.reduce((a,b)=>a+b,0);if(Math.abs(sum-1)>1e-9)okSum=false;const L=E.fairLine(p),x=E.probAt(p,L);if(Math.abs(x.over+x.under+x.push-1)>1e-9||x.push!==0)okP=false;
  const xi=E.probAt(p,Math.round(L+.5));if(Math.round(L+.5)<p.length&&xi.push<=0)okP=false;if(Math.abs(x.over-.5)>.2)okFair=false;
  const o=E.fairOdds(p,L);const im=a=>a>0?100/(a+100):-a/(-a+100);if(Math.abs(im(o.over)+im(o.under)-1)>.01)okOdds=false}
t("every distribution sums to 1",okSum);t("over + under + push = 1, pushes only on whole lines",okP);t("fair line sits near 50/50",okFair);t("fair odds carry no vig",okOdds);
const pAll=E.pmf(r0,"pts",fitA);t("no negative outcomes, counts are whole numbers",pAll.every(v=>v>=0));
const sumPR=E.means(r0,"pr",fitA).F,sp=E.means(r0,"pts",fitA).F+E.means(r0,"reb",fitA).F;t("combo mean = sum of its parts",Math.abs(sumPR-sp)<1e-9);
/* 4. Monte Carlo agrees with the exact marginals, and correlated legs are not independent */
const sim=E.simulate(r0,fitA,10000,7);let mcOk=true;for(const s of ["pts","reb","ast"]){const p=E.pmf(r0,s,fitA),L=E.fairLine(p),ex=E.probAt(p,L).over;let o=0;for(let i=0;i<10000;i++)if(sim[s][i]>L)o++;if(Math.abs(o/10000-ex)>.035)mcOk=false}
t("10,000-draw Monte Carlo matches the exact over chances within 3.5 points",mcOk);
const Lp=E.fairLine(E.pmf(r0,"pts",fitA)),Lr=E.fairLine(E.pmf(r0,"reb",fitA)),j=E.jointProb(sim,[{stat:"pts",side:"o",line:Lp},{stat:"reb",side:"o",line:Lr}]);
let po=0,ro=0;for(let i=0;i<10000;i++){if(sim.pts[i]>Lp)po++;if(sim.reb[i]>Lr)ro++}
t("joint chance of two overs on one player exceeds the independent product (shared minutes)",j>(po/1e4)*(ro/1e4));
/* 5. market math */
const dv=M.devig(-120,100);t("no-vig chances sum to 1",Math.abs(dv[0]+dv[1]-1)<1e-9);
const c0=M.compare({pmf:pAll,line:E.fairLine(pAll),over:-110,under:-110,k:0,conf:{lv:"High"},modelPs:[.5,.5,.5,.5],fresh:"live"});
t("with k = 0 the blend is the market's chance",Math.abs(c0.pBlendOver-.5)<1e-9);t("at -110/-110 and the market's chance, EV is negative (vig)",c0.best.ev<0);
t("k = 0 caps the grade at C",["C","D","F"].includes(M.compare({pmf:pAll,line:.5,over:200,under:-250,k:0,conf:{lv:"High"},modelPs:[.9,.9,.9,.9],fresh:"live"}).grade));
t("started game grades F",M.compare({pmf:pAll,line:E.fairLine(pAll),over:-110,under:-110,k:.5,kN:900,conf:{lv:"High"},fresh:"started"}).grade==="F");
const noise=[];for(let i=0;i<800;i++){const pm=.45+.1*((i*7919)%100)/100,y=((i*104729)%1000)/1000<pm?1:0;noise.push({pm,pAi:Math.min(.95,Math.max(.05,pm+.3*(((i*31)%100)/100-.5))),y})}
t("fitK gives no weight to an uninformative model",M.fitK(noise).k===0);
t("near50: 52% at -115 yes, 75% no",M.near50(.52,-115)&&!M.near50(.75,-300));
/* 6. permanent records: ledger and Top 10 never change once written; grading is idempotent */
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"sl-eng-"));const run=(a)=>cp.execFileSync("node",["scripts/engine/daily.mjs",...a,"--out",tmp,"--offline"],{cwd:root,stdio:"pipe"}).toString();
const day="2026-11-28";run([day,"--now",day+"T22:15:00Z"]);const L1=fs.readFileSync(path.join(tmp,"picks",day+".json"),"utf8"),T1=JSON.parse(fs.readFileSync(path.join(tmp,"top10",day+".json"),"utf8"));
run([day,"--now",day+"T23:40:00Z"]);const L2=JSON.parse(fs.readFileSync(path.join(tmp,"picks",day+".json"),"utf8")),T2=JSON.parse(fs.readFileSync(path.join(tmp,"top10",day+".json"),"utf8"));
const L1j=JSON.parse(L1);t("ledger originals unchanged by a later run",Object.keys(L1j.games).every(g=>JSON.stringify(L1j.games[g].picks)===JSON.stringify(L2.games[g].picks.filter(p=>!p.lateAdd))));
t("each pick has a unique permanent id",(()=>{const a=Object.values(L2.games).flatMap(g=>g.picks.map(p=>p.id));return a.length>0&&new Set(a).size===a.length})());
t("Top 10 original list unchanged by a later run",JSON.stringify(T1.list)===JSON.stringify(T2.list)&&T1.frozen===T2.frozen);
t("Top 10 has at most one pick per player, all 40-60%",T1.list.length<=10&&new Set(T1.list.map(x=>x.ath)).size===T1.list.length&&T1.list.every(x=>x.p>=.4&&x.p<=.6));
const g1=cp.execFileSync("node",["scripts/engine/grade.mjs","--dir",tmp],{cwd:root}).toString(),R1=fs.readFileSync(path.join(tmp,"results",day+".json"),"utf8");
cp.execFileSync("node",["scripts/engine/grade.mjs","--dir",tmp],{cwd:root});const R2=fs.readFileSync(path.join(tmp,"results",day+".json"),"utf8");
t("grading twice changes nothing",R1===R2&&/graded \d+ new/.test(g1));
const res=JSON.parse(R1);t("every result is win, loss, push or void",Object.values(res).every(r=>["W","L","P","V"].includes(r.res)));
t("losses carry a cause category",Object.values(res).filter(r=>r.res==="L").every(r=>r.cat));
const rep=JSON.parse(fs.readFileSync(path.join(tmp,"reports",day+".json"),"utf8"));t("postgame report has record, lessons and per-pick explanations",rep.summary&&rep.lessons.length>=2&&rep.picks.every(p=>p.why));
const au=JSON.parse(fs.readFileSync(path.join(tmp,"audit.json"),"utf8"));t("audit has every window and sample sizes",["last10","last25","last50","last100","days7","days14","days30","season","allTime"].every(k=>au.ledger.windows[k]&&"n"in au.ledger.windows[k]));
fs.rmSync(tmp,{recursive:true,force:true});
console.log(`${pass} passed, ${fail} failed`);process.exitCode=fail?1:0;
