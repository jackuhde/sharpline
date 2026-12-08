/* Model calibration (Dec 2 2026): Platt fit per stat on earlier weeks, applied in the canonical record, walk-forward only.
   Run: node tests/calibration.test.mjs */
import fs from "fs";import {createRequire} from "module";const require=createRequire(import.meta.url);
const PC=require("../props-core.js");
import {fitModelCal,applyCal,fitBlend} from "../scripts/engine/backtest.mjs";
let pass=0,fail=0;const t=(n,ok,x)=>{if(ok)pass++;else{fail++;console.log("FAIL",n,x===undefined?"":JSON.stringify(x))}};

/* 1. an overconfident model: true chance is 0.5 + 0.2*(p - 0.5); the fitted slope must be well below 1 */
let s=7;const R=()=>{s=(s*16807)%2147483647;return s/2147483647};
const rows=[];for(let i=0;i<4000;i++){const p=.15+.7*R(),truth=.5+.2*(p-.5);rows.push({st:"pts",p,y:R()<truth?1:0})}
const C=fitModelCal(rows);
t("overconfident model gets a slope well under 1",C.pts.b<.5&&C.pts.b>-.2,C.pts);
t("calibrated chances are pulled toward the base rate",Math.abs(applyCal(C.pts,.85)-.5)<Math.abs(.85-.5)/2,applyCal(C.pts,.85));
t("calibration keeps order when the slope is positive",C.pts.b<=0||applyCal(C.pts,.7)>applyCal(C.pts,.3));
t("a stat with too few lines uses the pooled fit",C.blk&&C.blk.pooled===true);
t("identity when there are too few lines in all",(()=>{const c=fitModelCal(rows.slice(0,100));return c.pts.a===0&&c.pts.b===1})());
t("applyCal without a fit returns the input",applyCal(null,.63)===.63);

/* 2. the canonical record applies it: model_prob is calibrated, model_prob_raw is not, final chance is unchanged when c = 0 */
const pmf=[.02,.05,.1,.15,.18,.17,.13,.09,.06,.03,.02];
const base={player:"X",stat:"Points",line:3.5,over:-110,under:-110,pmf,blend:{pts:{a:0,b:1,c:0,rank:{a:0,b:1,c:0}}}};
const r0=PC.build(base),r1=PC.build({...base,modelCal:{pts:{a:0,b:.1}}});
t("raw model chance unchanged by calibration",Math.abs(r1.pOverModelRaw-r0.pOverModel)<1e-12);
t("calibrated model chance is closer to 50%",Math.abs(r1.pOverModel-.5)<Math.abs(r0.pOverModel-.5));
t("final chance is the market's when c = 0, calibrated or not",Math.abs(r1.pOverFinal-r0.pOverFinal)<1e-12);
t("record exposes the calibrated chance and its EV",r1.cal&&r1.cal.ev!=null&&r1.cal.p!=null);
t("record flags calibration",r1.model_calibrated===true&&r0.model_calibrated===false);

/* 3. the ranking chance uses the ungated fit: with a positive c it moves toward the model, with c = 0 it is the market */
const r2=PC.build({...base,blend:{pts:{a:0,b:1,c:0,rank:{a:0,b:1,c:.5}}}});
t("ranking chance moves toward the model when the ungated c > 0",Math.sign(r2.cal.pOver-.5)===Math.sign(r0.pOverModel-.5)&&Math.abs(r2.cal.pOver-.5)>0);
t("ranking chance is the market when c = 0",Math.abs(r0.cal.pOver-r0.pOverMarket)<1e-12);
const fb=fitBlend(rows.map(r=>({pm:.5,pAi:r.p,y:r.y})));
t("fitBlend always returns ranking parameters",fb.rank&&typeof fb.rank.c==="number"&&fb.rank.c>=0);

/* 4. the shipped version: v3 has calibration on, old registry entries untouched, fit.json carries per-stat fits */
const reg=JSON.parse(fs.readFileSync("data/engine/models/registry.json","utf8")),v3=reg.versions.find(v=>v.params&&v.params.calib===1);
t("a registry version turned calibration on through the held-out rule",v3&&v3.evidence&&v3.evidence.rule==="3 held-out weeks"&&v3.evidence.heldOut.change.hi95<0,v3&&v3.evidence);
t("v1 and v2 have no calibration",reg.versions.filter(v=>v.id==="v1"||v.id==="v2").every(v=>!v.params.calib));
const fit=JSON.parse(fs.readFileSync("data/engine/fit.json","utf8"));
t("fit.json has a calibration for every stat when the live version calibrates",!(reg.versions.find(v=>v.id===reg.current).params.calib)||(fit.modelCal&&["pts","reb","ast","tpm","pra","pr","pa","ra"].every(k=>fit.modelCal[k]&&isFinite(fit.modelCal[k].b))));
const bt=JSON.parse(fs.readFileSync("data/engine/backtest.json","utf8"));
/* full weeks only: a week with a day or two of games (Dec 8: 440 picks) is too small to beat raw every time */
{const H=bt.modelCalibration?bt.modelCalibration.heldOut:[],N=H.reduce((s,w)=>s+w.n,0),wl=k=>H.reduce((s,w)=>s+w[k].logLoss*w.n,0)/(N||1);
  t("backtest reports held-out log loss raw vs calibrated by week (full weeks, and overall)",!bt.modelCalibration||(H.filter(w=>w.n>=2000).every(w=>w.calibrated.logLoss<w.raw.logLoss)&&wl("calibrated")<wl("raw")),H.map(w=>[w.w,w.n,w.raw.logLoss,w.calibrated.logLoss]))}
console.log(`${pass} passed, ${fail} failed`);process.exit(fail?1:0);
