/* The canonical prop record (props-core.js): grades match their EV ranges, the S cap holds, the fair line follows the
   distribution, the final chance equals the market when the model has no tested weight, and the backtest uses these same
   functions. Run: node tests/props-core.test.js */
const P=require("../props-core.js"),fs=require("fs"),path=require("path");let pass=0,fail=0;const t=(n,ok,x)=>{if(ok)pass++;else{fail++;console.log("FAIL",n,x!==undefined?JSON.stringify(x).slice(0,300):"")}};
let seed=7;const R=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
/* grades vs EV ranges, for 5,000 random EVs */
let ok=true;for(let i=0;i<5000;i++){const ev=(R()-.5)*.4,g=P.gradeFromEv(ev),want=ev>=.08?"S":ev>=.04?"A":ev>=.02?"B":ev>=-.015?"C":ev>=-.05?"D":"F";if(g!==want){ok=false;break}}
t("grade always matches its EV range (S 8%+, A 4%+, B 2%+, C -1.5% to 2%, D to -5%, F below)",ok);
t("no EV, no grade",P.gradeFromEv(null)===null&&P.gradeFromEv(NaN)===null);
/* the S cap */
for(let k=0;k<50;k++){const items=Array.from({length:30},()=>({ev:(R()-.3)*.3}));const g=P.gradeSlate(items,x=>x.ev);
  if(g.filter(x=>x==="S").length>3){ok=false}const sorted=items.map((x,i)=>[x.ev,g[i]]).sort((a,b)=>b[0]-a[0]);
  /* the S grades go to the highest EVs */
  const sIdx=sorted.map((x,i)=>x[1]==="S"?i:-1).filter(i=>i>=0);if(sIdx.some(i=>i>2))ok=false;
  /* every grade except a capped S matches its range */
  items.forEach((x,i)=>{const gr=P.gradeFromEv(x.ev);if(g[i]!==gr&&!(gr==="S"&&g[i]==="A"))ok=false})}
t("at most 3 S a night, given to the 3 highest EVs; capped ones show A",ok);
/* records */
function pmfOf(mu,k){const p=[];let s=0;for(let x=0;x<80;x++){const v=Math.exp(lg(x+k)-lg(k)-lg(x+1)+k*Math.log(k/(k+mu))+x*Math.log(mu/(k+mu)));p.push(v);s+=v}return p.map(v=>v/s)}
function lg(x){const c=[76.18009172947146,-86.50532032941677,24.01409824083091,-1.231739572450155,.1208650973866179e-2,-.5395239384953e-5];let y=x,tt=x+5.5;tt-=(x+.5)*Math.log(tt);let s=1.000000000190015;for(const q of c)s+=q/++y;return-tt+Math.log(2.5066282746310005*s/x)}
let fairOk=true,mkOk=true,evOk=true,sumOk=true;
for(let i=0;i<300;i++){const mu=.5+R()*30,pmf=pmfOf(mu,1+R()*20),S=P.summary(pmf);if(Math.abs(S.fair-S.median)>.5+1e-9)fairOk=false;
  const line=Math.max(.5,Math.round(mu)-.5),o=-110-Math.round(R()*40),u=R()<.5?-100-Math.round(R()*30):100+Math.round(R()*40);
  const r=P.build({player:"X",stat:"Points",line,over:o,under:u,pmf,blend:{pts:{a:0,b:1,c:0}},calib:{}});
  const pm=P.devig(o,u)[0];if(Math.abs(r.pOverFinal-pm)>1e-9)mkOk=false;
  const sideP=r.side==="o"?r.pOverFinal:1-r.pOverFinal;if(Math.abs(r.final_prob-sideP)>1e-12)sumOk=false;
  const ev=P.evSide(r.final_prob,r.push,r.price);if(Math.abs(ev-r.ev)>1e-12||r.grade!==P.gradeFromEv(r.ev))evOk=false}
t("fair line always sits within half a point of the median",fairOk);
t("with no tested model weight, the final chance equals the market's no-vig chance",mkOk);
t("final chance is reported for the chosen side",sumOk);
t("EV and grade on the record follow from the final chance and price",evOk);
const one=P.build({player:"X",stat:"Points",line:20.5,over:-110,under:null,pmf:pmfOf(20,8),blend:{},calib:{}});
t("one-sided price: no final chance, no EV, no grade",one.final_prob==null&&one.ev==null&&one.grade==null);
const nomodel=P.build({player:"X",stat:"Points",line:20.5,over:-110,under:-110,pmf:null,blend:{pts:{a:0,b:1,c:.5}}});
t("no distribution: the model term drops out and the market is used",Math.abs(nomodel.pOverFinal-.5)<1e-9&&nomodel.model_median==null);
const w=P.build({player:"X",stat:"Points",line:20.5,over:-110,under:-110,pmf:pmfOf(24,8),blend:{pts:{a:0,b:1,c:1}}});
t("with full model weight the final chance is the model's",Math.abs(w.pOverFinal-w.pOverModel)<1e-9);
const shifted=P.build({player:"X",stat:"Points",line:22.5,over:+150,under:-180,market:{line:20.5,over:-110,under:-110},pmf:pmfOf(20,8),blend:{}});
t("a line away from the market line uses the market moved along the distribution",shifted.pOverMarket<.5&&shifted.market_line===20.5);
t("prices beyond +/-10000 are never produced",P.toAm(.0001)===null&&P.toAm(.9999)===null);
t("same inputs, same record",JSON.stringify(P.build({player:"X",stat:"Assists",line:4.5,over:-120,under:100,pmf:pmfOf(4.6,10)}))===JSON.stringify(P.build({player:"X",stat:"Assists",line:4.5,over:-120,under:100,pmf:pmfOf(4.6,10)})));
/* the backtest and the daily job use these functions, not their own copies */
const bt=fs.readFileSync(path.join(__dirname,"../scripts/engine/backtest.mjs"),"utf8"),dl=fs.readFileSync(path.join(__dirname,"../scripts/engine/daily.mjs"),"utf8"),ix=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
t("backtest decides and grades with props-core",/PC\.decide\(/.test(bt)&&/PC\.gradeSlate\(/.test(bt)&&/PC\.blend\(/.test(bt));
t("daily job builds records with props-core",/PC\.build\(/.test(dl));
t("app builds records with props-core and has no second prop model",/SLProps\.build\(/.test(ix)&&!/function propModel\(/.test(ix)&&!/function projTonight\(/.test(ix));
t("Props sort by EV reads the record's EV",/if\(g&&g\.rec&&g\.rec\.ev!=null\)\{const C=g\.rec\.cal;return\{ev:g\.rec\.ev/.test(ix));
t("slate rank uses the calibrated chance's EV (record.cal)",/calEv:C\?C\.ev:g\.rec\.ev/.test(ix)&&/const cev=v\.calEv\?\?v\.ev/.test(ix));
t("the app passes the model calibration to the record",/modelCal:ENG&&ENG\.modelCal/.test(ix));
{const C=P.confidence2;const band={lv:"High",text:"x",n:400};
 t("High needs a stat that matched the market, a good band, 20+ games and steady minutes",C({rec:{n:2000,model:.690,market:.691},band,ctx:{games:30,min:32,sdMin:3}}).lv==="High");
 t("a stat worse than the market can't be High",C({rec:{n:2000,model:.70,market:.69},band,ctx:{games:30,min:32,sdMin:3}}).lv!=="High");
 t("any injury listing makes it Low",C({rec:{n:2000,model:.690,market:.691},band,ctx:{games:30,min:32,sdMin:3,injury:"Questionable"}}).lv==="Low");
 t("fewer than 3 games makes it Low",C({rec:{n:2000,model:.690,market:.691},band,ctx:{games:2,min:32,sdMin:3}}).lv==="Low");
 t("unsteady minutes lower it",C({rec:{n:2000,model:.692,market:.691},band,ctx:{games:30,min:20,sdMin:9}}).score<C({rec:{n:2000,model:.692,market:.691},band,ctx:{games:30,min:20,sdMin:2}}).score);
 const r=C({rec:{n:2000,model:.692,market:.691},band,ctx:{games:30,min:32,sdMin:3}});t("drivers are listed",r.drivers.length>=3&&/games played/.test(r.text))}
console.log(`${pass} passed, ${fail} failed`);process.exitCode=fail?1:0;
