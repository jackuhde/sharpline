// Records real ESPN play-by-play for the replay tests and the Replay Preview (Dec 14 2026). Needs the network (run by the
// "Record replay fixtures" workflow). Picks, from recent finished games, the NBA game and the NFL game that cover the most
// play types, saves them as tests/fixtures/play_nba_ID.json and play_nfl_ID.json (summary trimmed to what the app reads),
// and writes tests/fixtures/play_fields.txt: which fields each play has, and how often.
// Usage: node scripts/record-replay-fixtures.mjs
import fs from "node:fs";
const B={nba:"https://site.api.espn.com/apis/site/v2/sports/basketball/nba",nfl:"https://site.api.espn.com/apis/site/v2/sports/football/nfl"};
const J=async u=>{const r=await fetch(u);if(!r.ok)throw new Error(r.status+" "+u);return r.json()};
const ymd=d=>d.toISOString().slice(0,10).replace(/-/g,"");
const out=[],log=s=>{out.push(s);console.log(s)};

/* NBA: coverage score from the play text */
const NBA_KINDS={assistedThree:p=>/three point/i.test(p.text)&&/assists\)/i.test(p.text)&&/makes/i.test(p.text),cornerThree:p=>/three point/i.test(p.text)&&p.coordinate&&p.coordinate.y!=null&&p.coordinate.y<=8&&p.coordinate.y>-50&&(p.coordinate.x<=3||p.coordinate.x>=47),
  pullUp:p=>/pullup|pull-up/i.test(p.text)&&/makes/i.test(p.text)&&!/assists/i.test(p.text),layup:p=>/layup/i.test(p.text)&&/makes/i.test(p.text)&&!/assists/i.test(p.text),dunk:p=>/dunk/i.test(p.text)&&/makes/i.test(p.text),
  missReb:(p,i,a)=>/misses/i.test(p.text)&&a[i+1]&&/rebound/i.test(a[i+1].text),block:p=>/blocks/i.test(p.text),steal:p=>/steals/i.test(p.text),freeThrow:p=>/free throw/i.test(p.text)};
const NFL_KINDS={passTD:p=>/pass/i.test(p.text)&&/touchdown/i.test(p.text),deepPass:p=>/pass (incomplete )?deep/i.test(p.text),shortPass:p=>/pass short/i.test(p.text),rushTD:p=>/(left end|right end|up the middle|left tackle|right tackle|left guard|right guard)/i.test(p.text)&&/touchdown/i.test(p.text)&&!/pass/i.test(p.text),
  runMiddle:p=>/up the middle/i.test(p.text),fgGood:p=>/field goal is good/i.test(p.text),fgNoGood:p=>/field goal is no good|field goal.*blocked/i.test(p.text),punt:p=>/punts/i.test(p.text),puntReturn:p=>/punts.*(to|for) .* yards?/i.test(p.text)&&!/fair catch|downed|out of bounds|touchback/i.test(p.text),
  kickTouchback:p=>/kicks.*touchback/i.test(p.text),kickoff:p=>/kicks/i.test(p.text),interception:p=>/intercepted/i.test(p.text),fumble:p=>/fumble/i.test(p.text),sack:p=>/sacked/i.test(p.text),penalty:p=>/penalty/i.test(p.text),noPlay:p=>/no play/i.test(p.text)};
const nflPlays=j=>{const D=j.drives||{},L=[];(D.previous||[]).forEach(d=>(d.plays||[]).forEach(p=>L.push(p)));if(D.current)(D.current.plays||[]).forEach(p=>L.push(p));if(!L.length&&j.plays)return j.plays;return L};
function cover(kinds,plays){const c={};for(const k in kinds)c[k]=plays.filter((p,i,a)=>{try{return kinds[k](p,i,a)}catch(e){return false}}).length;return c}
/* field inventory: share of plays carrying each field path */
function inventory(plays,paths){const o={};paths.forEach(p=>{const n=plays.filter(x=>{let v=x;for(const k of p.split("."))v=v==null?undefined:v[k];return v!==undefined&&v!==null}).length;o[p]=`${n}/${plays.length}`});return o}

async function pick(sport,days){const cand=[];for(const d of days){let S;try{S=await J(`${B[sport]}/scoreboard?dates=${d}`)}catch(e){continue}
    for(const e of S.events||[]){const st=((e.status||{}).type||{});if(st.state!=="post")continue;cand.push(e.id)}}
  let best=null;for(const id of cand.slice(0,24)){let j;try{j=await J(`${B[sport]}/summary?event=${id}`)}catch(e){continue}
    const plays=sport==="nba"?(j.plays||[]):nflPlays(j),c=cover(sport==="nba"?NBA_KINDS:NFL_KINDS,plays),score=Object.values(c).filter(v=>v>0).length*1000+Math.min(999,plays.length);
    if(!best||score>best.score)best={id,j,c,score,plays}}
  return best}
const days=n=>{const L=[];for(let i=1;i<=n;i++)L.push(ymd(new Date(Date.now()-i*864e5)));return L};

const nba=await pick("nba",days(4));
if(nba){const j=nba.j,keep={header:j.header,plays:j.plays,boxscore:j.boxscore,gameInfo:j.gameInfo};fs.writeFileSync(`tests/fixtures/play_nba_${nba.id}.json`,JSON.stringify(keep));
  const c0=j.header.competitions[0].competitors.map(t=>t.team.abbreviation).join(" vs ");
  log(`NBA ${nba.id} (${c0}, ${j.header.competitions[0].date}): ${nba.plays.length} plays`);log("coverage "+JSON.stringify(nba.c));
  log("fields "+JSON.stringify(inventory(nba.plays,["id","type.text","text","coordinate.x","coordinate.y","participants","shootingPlay","scoreValue","scoringPlay","team.id","clock.displayValue","period.number","homeScore","awayScore","wallclock"])));
  const xs=nba.plays.filter(p=>p.coordinate).map(p=>p.coordinate);log("coordinate x range "+Math.min(...xs.map(c=>c.x))+" to "+Math.max(...xs.map(c=>c.x))+", y range "+Math.min(...xs.map(c=>c.y))+" to "+Math.max(...xs.map(c=>c.y)));
  log("participants sample "+JSON.stringify(nba.plays.filter(p=>p.participants&&p.participants.length>1).slice(0,2).map(p=>({text:p.text,participants:p.participants,coordinate:p.coordinate,team:p.team}))))}
const nfl=await pick("nfl",days(8));
if(nfl){const j=nfl.j,keep={header:j.header,drives:j.drives,plays:j.plays,boxscore:j.boxscore,scoringPlays:j.scoringPlays,gameInfo:j.gameInfo};fs.writeFileSync(`tests/fixtures/play_nfl_${nfl.id}.json`,JSON.stringify(keep));
  const c0=j.header.competitions[0].competitors.map(t=>t.team.abbreviation).join(" vs ");
  log(`NFL ${nfl.id} (${c0}, ${j.header.competitions[0].date}): ${nfl.plays.length} plays`);log("coverage "+JSON.stringify(nfl.c));
  log("fields "+JSON.stringify(inventory(nfl.plays,["id","type.text","text","start.yardLine","start.yardsToEndzone","start.down","start.distance","start.team.id","end.yardLine","end.yardsToEndzone","statYardage","scoringPlay","scoreValue","participants","clock.displayValue","period.number","awayScore","homeScore"])));
  log("j.plays present: "+!!j.plays+"; drives.previous "+((j.drives||{}).previous||[]).length+"; drive team field: "+JSON.stringify((((j.drives||{}).previous||[])[0]||{}).team||null).slice(0,200));
  log("play sample "+JSON.stringify(nfl.plays.slice(3,5)).slice(0,1500))}
fs.writeFileSync("tests/fixtures/play_fields.txt",out.join("\n")+"\n");
