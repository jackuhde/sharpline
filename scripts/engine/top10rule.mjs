// Prop Top 10 rule: automatic tuning (Dec 6 2026). Runs every morning after the backtest (props-history job).
// The backtest (top10Tuning) tries 20 versions of the rule: margin = the model's projection must sit at least 0, 0.5, 1, 1.5
// or 2 on the pick's side of the line; shrink = keep 100/75/50/25% of the calibrated chance's gap from DraftKings' no-vig chance.
// Walk-forward: every week uses the version that made the most units in the weeks before it, scored day by day against the
// live version on those same weeks. A change ships automatically when that walk-forward record beats the live rule:
//   at least 10 test days, more units per day, the gap at least 1 standard error (about 84% confidence it's real), and a
//   better ROI. Otherwise the live version stays. Every change is a new entry in data/engine/models/top10rule.json; old
//   entries are never edited. The same check can move back to an earlier version if it starts winning again.
import {readJSON,writeJSON} from "./core.mjs";
const F="data/engine/models/top10rule.json",B=readJSON("data/engine/backtest.json"),now=new Date().toISOString();
const R=readJSON(F)||{current:"r1",versions:[{id:"r1",created:now,margin:0,shrink:1,parent:null,reason:"Dec 2 rule: rank by calibrated chance against the price, no projection margin",evidence:null}],checks:[]};
const T=B&&B.top10Tuning;if(!T){console.log("no top10Tuning in backtest.json");process.exit(0)}
const live=R.versions.find(v=>v.id===R.current),key=v=>(v.rel?`r${v.rel}k${v.shrink}`:`m${v.margin}k${v.shrink}`)+(v.agree?"-agree":"")+(v.noTpm?"-no3pm":""),wf=T.walkForward,z=wf.se>0?wf.dailyDiff/wf.se:0;
const ok=T.best.key!==key(live)&&wf.days>=10&&wf.dailyDiff>0&&z>=1&&wf.selected.roi.mean>wf.live.roi.mean;
const check={date:now,live:key(live),best:T.best.key,testDays:wf.days,unitsPerDayBetter:wf.dailyDiff,se:wf.se,z:+z.toFixed(2),
  selectedRoi:wf.selected.roi.mean,liveRoi:wf.live.roi.mean,changed:ok};
if(ok){const id="r"+(R.versions.length+1);R.versions.push({id,created:now,margin:T.best.margin,...(T.best.rel?{rel:T.best.rel}:{}),shrink:T.best.shrink,...(T.best.agree?{agree:true}:{}),...(T.best.noTpm?{noTpm:true}:{}),parent:live.id,
  reason:`walk-forward over ${wf.days} test days: ${wf.dailyDiff>0?"+":""}${wf.dailyDiff} units a day better than ${key(live)} (z ${z.toFixed(2)}), ROI ${(wf.selected.roi.mean*100).toFixed(1)}% vs ${(wf.live.roi.mean*100).toFixed(1)}%`,
  evidence:{walkForward:wf,variant:T.variants[T.best.key]}});R.current=id;console.log("Top 10 rule changed to",id,T.best.key)}
else console.log(`Top 10 rule stays ${live.id} (${key(live)}); best ${T.best.key}, ${wf.days} test days, ${wf.dailyDiff} units/day, z ${z.toFixed(2)}`);
R.checks=[...(R.checks||[]),check].slice(-60);writeJSON(F,R);
