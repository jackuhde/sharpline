// Game Top 10 rule: automatic tuning per sport (Dec 6 2026), same standard as the Prop Top 10 (scripts/engine/top10rule.mjs).
// game-model.mjs tests 6 versions walk-forward (keep 100/50/25% of the model's gap from the no-vig chance; keep or drop picks
// far off the market). A change ships on its own when the walk-forward record beats the live version: 10+ test days, more
// units a day by at least one standard error, and a better ROI. Each change is a new entry in
// data/engine/models/gametop-rule-<sport>.json; old entries are never edited.
import fs from "node:fs";
const sport=process.argv[2]==="nfl"?"nfl":"nba",F=`data/engine/models/gametop-rule-${sport}.json`,now=new Date().toISOString();
const rd=p=>{try{return JSON.parse(fs.readFileSync(p,"utf8"))}catch(e){return null}};
const M=rd(`data/${sport}/gamemodel.json`),T=M&&M.top10Tuning;if(!T){console.log("no top10Tuning for",sport);process.exit(0)}
const R=rd(F)||{sport,current:"g1",versions:[{id:"g1",created:now,shrink:1,dropBig:false,parent:null,reason:"Dec 5 rule: the model's own chance, every game",evidence:null}],checks:[]};
const live=R.versions.find(v=>v.id===R.current),key=v=>`k${v.shrink}${v.dropBig?"-nobig":""}`,wf=T.walkForward,z=wf.se>0?wf.dailyDiff/wf.se:0;
const ok=T.best.key!==key(live)&&wf.days>=10&&wf.dailyDiff>0&&z>=1&&wf.selected.roi!=null&&wf.live.roi!=null&&wf.selected.roi>wf.live.roi;
if(ok){const id="g"+(R.versions.length+1);R.versions.push({id,created:now,shrink:T.best.shrink,dropBig:T.best.dropBig,parent:live.id,
  reason:`walk-forward over ${wf.days} test days: +${wf.dailyDiff} units a day vs ${key(live)} (z ${z.toFixed(2)}), ROI ${(wf.selected.roi*100).toFixed(1)}% vs ${(wf.live.roi*100).toFixed(1)}%`,evidence:{walkForward:wf,variant:T.variants[T.best.key]}});R.current=id}
R.checks=[...(R.checks||[]),{date:now,live:key(live),best:T.best.key,testDays:wf.days,unitsPerDayBetter:wf.dailyDiff,se:wf.se,z:+z.toFixed(2),selectedRoi:wf.selected.roi,liveRoi:wf.live.roi,changed:ok}].slice(-60);
fs.mkdirSync("data/engine/models",{recursive:true});fs.writeFileSync(F,JSON.stringify(R));
console.log(`${sport} game rule ${ok?"changed to "+R.current+" ("+T.best.key+")":"stays "+live.id+" ("+key(live)+")"}; best ${T.best.key}, ${wf.days} test days, ${wf.dailyDiff} units/day, z ${z.toFixed(2)}`);
