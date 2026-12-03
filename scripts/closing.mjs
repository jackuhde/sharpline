// Closing lines for the Tracker's "beat the close" check (CLV), one small file per date: data/closing/YYYY-MM-DD.json.
// Source, best first:
//   close: DraftKings' closing line and prices from data/props-history.json (filled the morning after the games)
//   snap:  the last pregame snapshot in data/pregame/DATE.json (about 1 to 2 hours before tip), until the close is in
// Rows: [athlete id, stat, line, over price, under price]. n maps athlete id to name so the app can match by name too.
// Only reads the history and snapshot files; never edits them.
import fs from "node:fs";
const HIST="data/props-history.json",PRE="data/pregame",OUT="data/closing";
const hist=fs.existsSync(HIST)?JSON.parse(fs.readFileSync(HIST,"utf8")):{games:{}};
const names={};Object.values(hist.games).forEach(g=>(g.pl||[]).forEach(p=>{names[p[0]]=p[1]}));
const byDate={};
const put=(d,gid,g)=>{(byDate[d]=byDate[d]||{})[gid]=g};
/* close from the history */
for(const[gid,g]of Object.entries(hist.games)){if(!g.pr||!g.pr.length)continue;const n={};g.pr.forEach(r=>{if(names[r[0]])n[r[0]]=names[r[0]]});
  put(g.d,gid,{h:g.h,a:g.a,src:"close",p:g.pr.map(r=>[r[0],r[1],r[2],r[3],r[4]]),n})}
/* the last pregame snapshot for games the history doesn't have yet */
if(fs.existsSync(PRE))for(const f of fs.readdirSync(PRE).filter(f=>/^\d{4}-\d{2}-\d{2}\.json$/.test(f))){const d=f.slice(0,10);let S;try{S=JSON.parse(fs.readFileSync(`${PRE}/${f}`,"utf8"))}catch(e){continue}
  for(const[gid,g]of Object.entries(S.games||{})){if(byDate[d]&&byDate[d][gid])continue;if(!g.main||!g.main.length)continue;const n={};g.main.forEach(r=>{if(names[r[0]])n[r[0]]=names[r[0]]});
    put(d,gid,{h:g.h,a:g.a,src:"snap",ts:g.ts||null,tip:g.tip||null,p:g.main.map(r=>[r[0],r[1],r[2],r[3],r[4]]),n})}}
fs.mkdirSync(OUT,{recursive:true});let w=0;
for(const[d,games]of Object.entries(byDate)){const f=`${OUT}/${d}.json`,s=JSON.stringify({date:d,games});
  if(!fs.existsSync(f)||fs.readFileSync(f,"utf8")!==s){fs.writeFileSync(f,s);w++}}
console.log(`closing lines: ${Object.keys(byDate).length} dates, ${w} written`);
