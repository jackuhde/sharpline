/* Prior NFL seasons for the NFL backtest (scripts/nfl-wf.mjs), from nflverse's free data on GitHub.
   Writes data/nfl/history.json:
   - seasons[year].games: every regular season and playoff game with final score, the closing spread, total and
     moneylines (nfldata games.csv), roof, wind, temperature, rest days and starting QBs, and one box row per player in
     the same columns as data/nfl/stats.json (so nfl-model.js runs on it unchanged).
   - seasons[year].team: per team per game offensive EPA and plays, pass and rush separately (stats_team_week).
   data/nfl/history-current.json: this season's closing moneylines, rest, starting QBs and team EPA (game model).
   Player ids are ESPN ids where nflverse maps them (so a current player's prior seasons can act as a prior), else
   "g:" + the nflverse id. Prior seasons have no free prop lines: they are used for projection accuracy (MAE and bias),
   half-lives and distribution shapes, never for hit-rate scoring. Longest rush and reception are not in nflverse's
   weekly stats, so those two stats have no prior-season data. */
import fs from "fs";
const NV="https://github.com/nflverse/nflverse-data/releases/download",GAMES="https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv";
const SEASONS=(process.env.SEASONS||"2022,2023,2024,2025").split(",").map(Number);
function splitCsv(l){const out=[];let cur="",q=false;for(const ch of l){if(ch==='"'){q=!q;continue}if(ch===","&&!q){out.push(cur);cur="";continue}cur+=ch}out.push(cur);return out}
async function csvText(url){const r=await fetch(url);if(!r.ok)throw new Error(url+" "+r.status);
  if(url.endsWith(".gz")){const {gunzipSync}=await import("zlib");return gunzipSync(Buffer.from(await r.arrayBuffer())).toString("utf8")}return r.text()}
const parse=t=>{const L=t.split(/\r?\n/).filter(Boolean),H=splitCsv(L[0]);return L.slice(1).map(l=>{const v=splitCsv(l);return Object.fromEntries(H.map((h,i)=>[h,v[i]]))})};
const S=JSON.parse(fs.readFileSync("data/nfl/stats.json","utf8"));const cols=S.cols;
const abToId={};Object.entries(S.teams).forEach(([id,t])=>abToId[t[0]]=id);
const NVAB={LA:"LAR",WAS:"WSH",JAC:"JAX",OAK:"LV",SD:"LAC",STL:"LAR"};const tid=ab=>abToId[NVAB[ab]||ab]||null;
const num=v=>{const x=parseFloat(v);return isNaN(x)?0:x};
const [players,games]=await Promise.all([csvText(`${NV}/players/players.csv`).then(parse),csvText(GAMES).then(parse)]);
const espn={};players.forEach(p=>{if(p.gsis_id&&p.espn_id)espn[p.gsis_id]=p.espn_id});
const pos={};players.forEach(p=>{if(p.gsis_id)pos[p.gsis_id]=[p.display_name,p.position]});
const out={updated:new Date().toISOString(),source:"nflverse (stats_player_week, stats_team_week, players) and nfldata games.csv",cols,seasons:{},ath:{}};
for(const yr of SEASONS){const [ps,ts]=await Promise.all([csvText(`${NV}/stats_player/stats_player_week_${yr}.csv.gz`).then(parse),csvText(`${NV}/stats_team/stats_team_week_${yr}.csv.gz`).then(parse)]);
  const G={};games.filter(g=>+g.season===yr&&g.home_score!=="").forEach(g=>{const h=tid(g.home_team),a=tid(g.away_team);if(!h||!a)return;
    /* nfldata spread_line is points the home team is favored by; ESPN's convention here is negative = home favored */
    G[g.game_id]={id:g.game_id,t:g.game_type==="REG"?2:3,w:+g.week,d:`${g.gameday}T${(g.gametime||"13:00").padStart(5,"0")}Z`,h:[h,+g.home_score],a:[a,+g.away_score],
      sp:g.spread_line!==""?-num(g.spread_line):null,tot:g.total_line!==""?num(g.total_line):null,ml:[g.home_moneyline!==""?num(g.home_moneyline):null,g.away_moneyline!==""?num(g.away_moneyline):null],
      roof:g.roof,wx:g.roof==="outdoors"||g.roof==="open"?{wind:g.wind!==""?num(g.wind):null,temp:g.temp!==""?num(g.temp):null}:null,rest:[num(g.home_rest),num(g.away_rest)],qb:[g.home_qb_id?espn[g.home_qb_id]||"g:"+g.home_qb_id:null,g.away_qb_id?espn[g.away_qb_id]||"g:"+g.away_qb_id:null],div:+g.div_game||0,neutral:g.location==="Neutral"?1:0,p:{}}});
  const val=r=>({cmp:num(r.completions),att:num(r.attempts),pYds:num(r.passing_yards),pTD:num(r.passing_tds),int:num(r.passing_interceptions),sk:num(r.sacks_suffered),
    car:num(r.carries),rYds:num(r.rushing_yards),rTD:num(r.rushing_tds),rLng:0,rec:num(r.receptions),recYds:num(r.receiving_yards),recTD:num(r.receiving_tds),recLng:0,tgt:num(r.targets),
    fgM:num(r.fg_made),fgA:num(r.fg_att),xpM:num(r.pat_made),kPts:3*num(r.fg_made)+num(r.pat_made),fumL:num(r.rushing_fumbles_lost)+num(r.receiving_fumbles_lost)+num(r.sack_fumbles_lost)});
  let n=0;ps.forEach(r=>{const g=G[r.game_id];if(!g||!/^(QB|RB|FB|WR|TE|K)$/.test(r.position))return;const v=val(r);if(!cols.some(c=>v[c]))return;
    const id=espn[r.player_id]||"g:"+r.player_id,t=tid(r.team);if(!t)return;g.p[id]=[t,...cols.map(c=>v[c]||0)];n++;
    if(!out.ath[id])out.ath[id]=[r.player_display_name,r.position==="K"?"PK":r.position==="FB"?"RB":r.position,t];
    /* target share is a usage input the model already reads (x.ts) */
    const ts=parseFloat(r.target_share);if(!isNaN(ts)){(g.x=g.x||{})[id]={ts:Math.round(ts*1000)/1000}}});
  const team={};ts.forEach(r=>{const g=G[r.game_id];if(!g)return;const t=tid(r.team);if(!t)return;
    team[g.id+"|"+t]={pe:num(r.passing_epa),pp:num(r.attempts)+num(r.sacks_suffered),re:num(r.rushing_epa),rp:num(r.carries)}});
  out.seasons[yr]={games:Object.values(G).sort((x,y)=>x.d<y.d?-1:1),team};
  console.log(yr,Object.keys(G).length,"games",n,"player rows",Object.keys(team).length,"team rows")}
/* this season's closing moneylines, starting QBs, rest and roof, for the game model (nfldata games.csv) */
const cur=S.season;out.current={};games.filter(g=>+g.season===cur).forEach(g=>{if(!g.espn)return;out.current[g.espn]={ml:[g.home_moneyline!==""?num(g.home_moneyline):null,g.away_moneyline!==""?num(g.away_moneyline):null],
  rest:[num(g.home_rest),num(g.away_rest)],qb:[g.home_qb_id?espn[g.home_qb_id]||"g:"+g.home_qb_id:null,g.away_qb_id?espn[g.away_qb_id]||"g:"+g.away_qb_id:null],roof:g.roof,div:+g.div_game||0,neutral:g.location==="Neutral"?1:0}});
/* this season's team EPA per game (keyed by ESPN game id), so the game model's ratings run the same way this season */
try{const ts=parse(await csvText(`${NV}/stats_team/stats_team_week_${cur}.csv.gz`));const e={};games.filter(g=>+g.season===cur&&g.espn).forEach(g=>e[g.game_id]=g.espn);
  out.currentTeam={};ts.forEach(r=>{const id=e[r.game_id],t=tid(r.team);if(!id||!t)return;out.currentTeam[id+"|"+t]={pe:num(r.passing_epa),pp:num(r.attempts)+num(r.sacks_suffered),re:num(r.rushing_epa),rp:num(r.carries)}});
  console.log(cur,"team EPA rows",Object.keys(out.currentTeam).length)}catch(err){console.log("no team EPA for",cur,err.message)}
/* prior seasons rarely change: rewrite that file only when its content does (keeps the repository small); this season's
   small part goes in its own file */
const cur2={updated:out.updated,season:cur,current:out.current,currentTeam:out.currentTeam};delete out.current;delete out.currentTeam;
const same=(f,o)=>{try{const a=JSON.parse(fs.readFileSync(f,"utf8"));delete a.updated;const b={...o};delete b.updated;return JSON.stringify(a)===JSON.stringify(b)}catch(e){return false}};
if(!same("data/nfl/history.json",out))fs.writeFileSync("data/nfl/history.json",JSON.stringify(out));
if(!same("data/nfl/history-current.json",cur2))fs.writeFileSync("data/nfl/history-current.json",JSON.stringify(cur2));
console.log("data/nfl/history.json",(fs.statSync("data/nfl/history.json").size/1e6).toFixed(2),"MB; history-current.json",(fs.statSync("data/nfl/history-current.json").size/1e3).toFixed(0),"KB");
