// How long the pregame job should wait before running again so today's Top 10 lists get saved even when GitHub's scheduler
// skips the runs inside the save window (Dec 7: no pregame run between 11 AM and 10 PM Eastern, so Monday's NBA Top 10 was
// never saved). Prints seconds to wait, or -1 when nothing is waiting to be saved within the next 5 hours.
// Lists: NBA Prop Top 10 (data/engine/top10), NBA and NFL Game Top 10, NFL Prop Top 10. Each saves inside 6 hours of the day's first tip.
import fs from "node:fs";
const rd=p=>{try{return JSON.parse(fs.readFileSync(p,"utf8"))}catch(e){return null}},now=Date.now(),today=new Date().toLocaleDateString("en-CA",{timeZone:"America/New_York"});
const tips=[];
const L=rd("data/engine/lines/latest.json");if(L&&L.date===today&&L.top10Gate&&L.top10Gate.firstTip&&!fs.existsSync(`data/engine/top10/${today}.json`))tips.push(Date.parse(L.top10Gate.firstTip));
for(const [dir,also] of [["gametop",null],["gametop-nfl","nfltop"]]){const D=rd(`data/engine/${dir}/latest.json`);if(!D||D.date!==today)continue;
  if(fs.existsSync(`data/engine/${dir}/${today}.json`)&&(!also||fs.existsSync(`data/engine/${also}/${today}.json`)))continue;
  const t=(D.all||[]).map(c=>Date.parse(c.tip)).filter(Boolean);if(t.length)tips.push(Math.min(...t))}
let w=-1;for(const tip of tips){const open=tip-6*3600e3+180e3;let x=open>now?(open-now)/1e3:(tip>now+20*60e3?1200:-1);if(x>=0&&x<=5*3600&&(w<0||x<w))w=x}
console.log(Math.round(w));
