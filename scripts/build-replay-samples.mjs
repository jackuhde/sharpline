// Builds the Replay Preview samples (Dec 14 2026) from the recorded games in tests/fixtures: one or more real plays of each
// type, each kept as ESPN sent it, so the preview runs the same parsing and drawing as live games.
// Writes data/replay-samples/nba.json and nfl.json (each under 100 KB). Usage: node scripts/build-replay-samples.mjs
import fs from "node:fs";import {createRequire} from "node:module";const req=createRequire(import.meta.url);
globalThis.Replay=req("../replay.js");const SB=req("../scorebug.js");
const fx=fs.readdirSync("tests/fixtures"),OUT="data/replay-samples";fs.mkdirSync(OUT,{recursive:true});
const nice=d=>new Date(d).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric",timeZone:"America/New_York"});
const teamsOf=J=>{const c=J.header.competitions[0],H=c.competitors.find(x=>x.homeAway==="home"),A=c.competitors.find(x=>x.homeAway==="away");
  const rec=x=>((x.record||[]).find(r=>r.type==="total")||{}).summary||"";
  return{c,t:{homeId:String(H.team.id),awayId:String(A.team.id),homeAb:H.team.abbreviation,awayAb:A.team.abbreviation,homeColor:"#"+(H.team.color||"444"),awayColor:"#"+(A.team.color||"888"),
    homeAlt:H.team.alternateColor?"#"+H.team.alternateColor:null,awayAlt:A.team.alternateColor?"#"+A.team.alternateColor:null,homeRec:rec(H),awayRec:rec(A),homeName:H.team.name||H.team.shortDisplayName||null,awayName:A.team.name||A.team.shortDisplayName||null}}};
/* NBA */
{const f=fx.find(x=>/^play_nba_\d+\.json$/.test(x)),J=JSON.parse(fs.readFileSync("tests/fixtures/"+f,"utf8")),{c,t}=teamsOf(J),P=J.plays;
  const want=[["Assisted three",p=>/makes .*three point/.test(p.text)&&/assists\)/.test(p.text)&&p.coordinate&&p.coordinate.y>8],
    ["Corner three",p=>/makes .*three point/.test(p.text)&&p.coordinate&&p.coordinate.y<=8&&p.coordinate.y>-50],
    ["Unassisted pull-up",p=>/makes .*pullup/i.test(p.text)&&!/assists/.test(p.text)],["Layup",p=>/makes .*layup/.test(p.text)&&!/assists/.test(p.text)],
    ["Dunk",p=>/makes .*dunk/.test(p.text)],["Miss and rebound",(p,i)=>/misses \d+-foot/.test(p.text)&&P[i+1]&&/rebound/i.test(P[i+1].type.text)&&(P[i+1].participants||[]).length],
    ["Block",p=>/blocks/.test(p.text)],["Steal",p=>/steals\)/.test(p.text)],["Free throws",p=>/makes free throw 1 of 2/.test(p.text)],["Free throws",(p,i)=>/free throw 2 of 2/.test(p.text)&&/free throw 1 of 2/.test((P[i-1]||{}).text||"")&&/makes free throw 1 of 2/.test(P[i-1].text)]];
  const used=new Set(),plays=[];for(const [g,fn] of want){const i=P.findIndex((p,k)=>!used.has(k)&&fn(p,k));if(i<0)continue;used.add(i);plays.push({group:g,play:P[i],next:P[i+1]&&/rebound/i.test(P[i+1].type.text)?P[i+1]:null,
    /* the scorebug at this play: the real score, clock, fouls, timeouts and situation from the whole game */
    bug:SB.state("nba",P,i,{teams:t,roster:Object.fromEntries((J.boxscore.players||[]).flatMap(T=>(T.statistics||[]).flatMap(S=>(S.athletes||[]).map(a=>[a.athlete.id,{name:a.athlete.displayName}]))))})})}
  const ids=new Set(plays.flatMap(x=>[x.play,x.next].filter(Boolean).flatMap(p=>(p.participants||[]).map(a=>a.athlete.id)))),roster={};
  (J.boxscore.players||[]).forEach(T=>(T.statistics||[]).forEach(S=>(S.athletes||[]).forEach(a=>{const x=a.athlete||{};if(ids.has(x.id))roster[x.id]={name:x.displayName,jersey:x.jersey||null,teamId:String(T.team.id)}})));
  const out={sport:"nba",source:f,label:`${t.awayAb} at ${t.homeAb}, ${nice(c.date)}`,teams:t,roster,plays};fs.writeFileSync(`${OUT}/nba.json`,JSON.stringify(out));console.log("nba",plays.length,"plays",JSON.stringify(out).length,"bytes")}
/* NFL */
{const f=fx.find(x=>/^play_nfl_\d+\.json$/.test(x)),J=JSON.parse(fs.readFileSync("tests/fixtures/"+f,"utf8")),{c,t}=teamsOf(J);
  const P=(J.drives.previous||[]).flatMap(d=>(d.plays||[]).map(p=>({p,dt:String(d.team.id)})));
  const want=[["Short pass",p=>/pass short/.test(p.text)&&!/incomplete|INTERCEPTED|TOUCHDOWN|PENALTY/i.test(p.text)&&p.statYardage>=5],["Deep touchdown pass",p=>/pass deep .*TOUCHDOWN/.test(p.text)],
    ["Interception",p=>/INTERCEPTED/.test(p.text)],["Run up the middle",p=>/up the middle/.test(p.text)&&!/TOUCHDOWN|PENALTY|FUMBLE/i.test(p.text)&&p.statYardage>0],["Rushing touchdown",p=>/Rushing Touchdown/.test(p.type.text)],
    ["Sack",p=>/sacked at/.test(p.text)&&!/SAFETY/.test(p.text)],["Field goal good",p=>/field goal is GOOD/.test(p.text)],["Field goal no good",p=>/field goal is No Good/.test(p.text)],
    ["Punt return",p=>/punts .* for \d+ yards/.test(p.text)&&!/fair catch|out of bounds|Touchback/.test(p.text)],["Kickoff touchback",p=>/kicks/.test(p.text)&&/touchback/i.test(p.text)],
    ["Fumble",p=>/FUMBLES/.test(p.text)],["Penalty",p=>/No Play/.test(p.text)]];
  const strip=p=>{const q={...p};delete q.teamParticipants;delete q.participants;return q};
  const chron=P.map(x=>({...x.p,driveTeam:x.dt}));
  const plays=[];for(const [g,fn] of want){const k=P.findIndex(x=>fn(x.p));if(k<0)continue;const x=P[k];plays.push({group:g,play:strip(x.p),driveTeam:x.dt,bug:SB.state("nfl",chron,k,{teams:t})})}
  const out={sport:"nfl",source:f,label:`${t.awayAb} at ${t.homeAb}, ${nice(c.date)}`,teams:t,plays};fs.writeFileSync(`${OUT}/nfl.json`,JSON.stringify(out));console.log("nfl",plays.length,"plays",JSON.stringify(out).length,"bytes")}
