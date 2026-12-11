/* Game Top 10 (Dec 5 2026): the rule, grading, and the freeze. Run: node tests/gametop.test.mjs */
import fs from "fs";import os from "os";import path from "path";import {execFileSync} from "child_process";
import * as GR from "../scripts/engine/gamerule.mjs";
let pass=0,fail=0;const t=(n,ok,x)=>{if(ok)pass++;else{fail++;console.log("FAIL",n,x!==undefined?JSON.stringify(x):"")}};
const near=(a,b,e=1e-3)=>Math.abs(a-b)<=e;
/* candidates: the model has the home team by 6 against a 3-point home spread, total 230 vs 220 */
const L={spH:-3,spHo:-110,spAo:-110,tot:220,ov:-110,un:-110,mlh:-150,mla:130};
let C=GR.candidates("g1","BOS","NY",{m:6,t:230},L,14,19,{total:99,spread:99,win:9});
const by=m=>C.list.find(c=>c.mkt===m);
t("spread side: the home team at -3",by("spread").side==="home"&&by("spread").line===-3,by("spread"));
t("spread chance = Phi((6-3)/14)",near(by("spread").p,GR.Phi(3/14),1e-4));
t("total side: Over 220",by("total").side==="over"&&near(by("total").p,1-GR.Phi((220-230)/19),1e-4));
t("moneyline side: home",by("ml").side==="home"&&near(by("ml").p,GR.Phi(6/14),1e-4));
t("EV = chance × decimal − 1",near(by("ml").ev,by("ml").p*GR.dec(-150)-1,1e-4));
t("fair price is break-even at the chance",near(1/GR.dec(by("total").fair),by("total").p,.01));
t("edge = model chance minus no-vig chance",near(by("ml").edge,by("ml").p-by("ml").pMkt,1e-4)&&by("ml").pMkt>.5);
t("away side when the model likes the away team",GR.candidates("g2","BOS","NY",{m:-8,t:210},L,14,19,{total:99,spread:99,win:9}).list.find(c=>c.mkt==="spread").side==="away");
C=GR.candidates("g3","BOS","NY",{m:20,t:250},L,14,19,{total:8,spread:5,win:.15});
t("far off the market: kept but marked big",C.list.length===3&&C.list.every(c=>c.big),C.list.map(c=>c.big));
t("moneylines past -300 are left out",!GR.candidates("g4","BOS","NY",{m:15,t:220},{...L,mlh:-450,mla:350},14,19,{total:99,spread:99,win:9}).list.some(c=>c.mkt==="ml"&&c.side==="home"));
/* top 10 */
const many=[];for(let i=0;i<8;i++){many.push(...GR.candidates("g"+i,"H"+i,"A"+i,{m:2+i,t:221+i},L,14,19,{total:99,spread:99,win:9}).list)}
const T=GR.top10(many);
t("at most 10",T.length<=10);t("only positive EV",T.every(c=>c.ev>0));
t("sorted by chance edge",T.every((c,i)=>!i||T[i-1].edge>=c.edge));
t("at most one of spread or moneyline per game",Object.values(T.reduce((a,c)=>{if(c.mkt!=="total")a[c.gid]=(a[c.gid]||0)+1;return a},{})).every(n=>n<=1));
t("ranks 1..n",T.every((c,i)=>c.rank===i+1));
/* grading */
const g=(mkt,side,line,price=-110)=>({mkt,side,line,price});
t("home -3 wins by 5: W",GR.grade(g("spread","home",-3),110,105).res==="W");t("home -3 wins by 3: push",GR.grade(g("spread","home",-3),108,105).res==="P");
t("away +3 loses by 2: W",GR.grade(g("spread","away",3),107,105).res==="W");t("away +3 loses by 4: L",GR.grade(g("spread","away",3),109,105).res==="L");
t("Over 220 at 221: W",GR.grade(g("total","over",220),111,110).res==="W");t("Under 220 at 220: push",GR.grade(g("total","under",220),110,110).res==="P");
t("moneyline away wins at +130: +1.30",GR.grade(g("ml","away",null,130),100,104).pl===1.3);t("moneyline loss: −1",GR.grade(g("ml","home",null,-150),100,104).pl===-1);
const S=GR.summary([{res:"W",pl:.9091},{res:"L",pl:-1},{res:"P",pl:0},null]);t("summary counts W, L, pushes and units",S.W===1&&S.L===1&&S.PV===1&&near(S.units,-.0909),S);
/* the script: freeze once into a scratch folder from a recorded scoreboard, never overwrite, then grade when final */
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"gt-")),fx="tests/fixtures/slate/bfafc9d608b919c0.json";
const run=(env,d="2026-12-01")=>execFileSync("node",["scripts/engine/gametop.mjs",d],{env:{...process.env,GT_OUT:tmp,GT_SCOREBOARD:fx,...env}}).toString();
run({GT_NOW:"2026-12-01T10:00:00Z"});t("no freeze more than 6 hours before the first tip",!fs.existsSync(`${tmp}/gametop/2026-12-01.json`)&&fs.existsSync(`${tmp}/gametop/latest.json`));
run({GT_NOW:"2026-12-01T20:00:00Z"});const F=JSON.parse(fs.readFileSync(`${tmp}/gametop/2026-12-01.json`,"utf8"));
t("freezes inside the window with the list and every prediction",F.list.length>0&&F.list.length<=10&&F.all.length>=F.list.length&&F.frozen,F.list.length);
const before=fs.readFileSync(`${tmp}/gametop/2026-12-01.json`,"utf8");run({GT_NOW:"2026-12-01T22:00:00Z"});
t("a later run never rewrites the frozen night",fs.readFileSync(`${tmp}/gametop/2026-12-01.json`,"utf8")===before);
const J=JSON.parse(fs.readFileSync(fx,"utf8"));J.events.forEach(e=>{const c=e.competitions[0];c.status.type.state="post";c.status.type.completed=true;c.competitors.forEach((x,i)=>x.score=String(i?104:110))});
const fx2=path.join(tmp,"final.json");fs.writeFileSync(fx2,JSON.stringify(J));
execFileSync("node",["scripts/engine/gametop.mjs","2026-12-02"],{env:{...process.env,GT_OUT:tmp,GT_SCOREBOARD:fx2,GT_NOW:"2026-12-02T14:00:00Z"}});
const R=JSON.parse(fs.readFileSync(`${tmp}/gameresults/2026-12-01.json`,"utf8"));
t("graded every prediction once the games are final",F.all.every(c=>R[c.id]&&["W","L","P"].includes(R[c.id].res)),Object.keys(R).length);
const REC=JSON.parse(fs.readFileSync(`${tmp}/gametop/record.json`,"utf8"));t("record.json totals the Top 10 and all predictions",REC.top10.n===F.list.length&&REC.allPredictions.n===F.all.length,REC.top10);
t("the frozen night is unchanged by grading",fs.readFileSync(`${tmp}/gametop/2026-12-01.json`,"utf8")===before);
fs.rmSync(tmp,{recursive:true,force:true});
/* tuned versions of the rule */
{const C2=GR.candidates("g9","BOS","NY",{m:20,t:250},L,14,19,{total:8,spread:5,win:.15}).list.concat(GR.candidates("g8","LAL","DEN",{m:5,t:225},L,14,19,{total:8,spread:5,win:.15}).list);
  const half=GR.adjust(C2,{shrink:.5,dropBig:false}),nob=GR.adjust(C2,{shrink:1,dropBig:true});
  t("shrink 0.5 halves the model's gap from the no-vig chance",half.every((c,i)=>near(c.p-c.pMkt,(C2[i].p-C2[i].pMkt)/2,1e-3)),half.map(c=>c.p));
  t("dropBig leaves out picks far off the market",nob.every(c=>!c.big)&&nob.length<C2.length);
  t("the live version (shrink 1, keep all) changes nothing",JSON.stringify(GR.adjust(C2,{shrink:1,dropBig:false}))===JSON.stringify(C2));
  t("six versions are tested",GR.VARIANTS.length===6&&new Set(GR.VARIANTS.map(GR.vKey)).size===6)}
/* NBA missing players (Dec 11 2026): a regular ruled out lowers his team's projected score by the tested amount and is named */
{const M=JSON.parse(fs.readFileSync("data/nba/gamemodel.json","utf8"));if(M.inj&&M.inj.on){const tmp3=fs.mkdtempSync(path.join(os.tmpdir(),"gti-"));
  const go=env=>{execFileSync("node",["scripts/engine/gametop.mjs","2026-12-01"],{env:{...process.env,GT_OUT:tmp3,GT_SCOREBOARD:fx,GT_NOW:"2026-12-01T10:00:00Z",...env}});return JSON.parse(fs.readFileSync(`${tmp3}/gametop/latest.json`,"utf8")).all};
  const A0=go({}),c0=A0.find(c=>(M.inj.teams[c.home]||[]).length),R=[...M.inj.teams[c0.home]].sort((a,b)=>b.v*b.rate-a.v*a.rate)[0];
  const A1=go({GT_INJ:JSON.stringify([R.id])}),c1=A1.find(c=>c.gid===c0.gid);
  t("NBA: a regular out lowers his team's projected score by beta x his scoring",c1&&Math.abs((c0.hs-c1.hs)-(-M.inj.bo*R.v))<.11,{before:c0.hs,after:c1&&c1.hs,v:R.v,bo:M.inj.bo});
  t("NBA: the pick names the player out",A1.filter(c=>c.gid===c0.gid).every(c=>c.injOut&&c.injOut.includes(R.name||"a regular")));
  t("NBA: no one out, no names",A0.every(c=>!c.injOut));fs.rmSync(tmp3,{recursive:true,force:true})}}
/* NFL: same rule and files, in their own folder */
{const tmp2=fs.mkdtempSync(path.join(os.tmpdir(),"gtn-"));execFileSync("node",["scripts/engine/gametop.mjs","--sport=nfl","2026-12-06"],{env:{...process.env,GT_OUT:tmp2,GT_SCOREBOARD:"tests/fixtures/slate/04efd9e1af593598.json",GT_NOW:"2026-12-06T13:00:00Z"}});
  const NF=JSON.parse(fs.readFileSync(`${tmp2}/gametop-nfl/2026-12-06.json`,"utf8"));t("NFL: freezes into gametop-nfl with the NFL model",NF.sport==="nfl"&&NF.list.length>0&&NF.list.length<=10&&!fs.existsSync(`${tmp2}/gametop/2026-12-06.json`),NF.list.length);
  t("NFL: the NBA folder is untouched",!fs.existsSync(`${tmp2}/gametop/latest.json`));fs.rmSync(tmp2,{recursive:true,force:true})}
console.log(`${pass} passed, ${fail} failed`);process.exit(fail?1:0);
