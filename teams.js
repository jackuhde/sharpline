/* One NBA team table for every tab (Dec 1 2026 review). Canonical abbreviations are the league's own three-letter codes
   (NYK, GSW, UTA, LAC, NOP, SAS, WAS). Anything else (ESPN's NY/GS/UTAH/WSH/NO/SA, "LA Clippers", nicknames) is mapped here. */
(function(root){"use strict";
const T=[["ATL","Atlanta Hawks"],["BOS","Boston Celtics"],["BKN","Brooklyn Nets"],["CHA","Charlotte Hornets"],["CHI","Chicago Bulls"],["CLE","Cleveland Cavaliers"],
["DAL","Dallas Mavericks"],["DEN","Denver Nuggets"],["DET","Detroit Pistons"],["GSW","Golden State Warriors"],["HOU","Houston Rockets"],["IND","Indiana Pacers"],
["LAC","Los Angeles Clippers"],["LAL","Los Angeles Lakers"],["MEM","Memphis Grizzlies"],["MIA","Miami Heat"],["MIL","Milwaukee Bucks"],["MIN","Minnesota Timberwolves"],
["NOP","New Orleans Pelicans"],["NYK","New York Knicks"],["OKC","Oklahoma City Thunder"],["ORL","Orlando Magic"],["PHI","Philadelphia 76ers"],["PHX","Phoenix Suns"],
["POR","Portland Trail Blazers"],["SAC","Sacramento Kings"],["SAS","San Antonio Spurs"],["TOR","Toronto Raptors"],["UTA","Utah Jazz"],["WAS","Washington Wizards"]];
const ALT={NY:"NYK",GS:"GSW",UTAH:"UTA",UTH:"UTA",WSH:"WAS",NO:"NOP",NOR:"NOP",SA:"SAS",PHO:"PHX",BRK:"BKN",BKLYN:"BKN",CHO:"CHA",LA:"LAC",GOS:"GSW",NOK:"NOP"};
/* ESPN's own codes, for files keyed by them (data/nba/gamemodel.json) */
const ESPN={NYK:"NY",GSW:"GS",UTA:"UTAH",WAS:"WSH",NOP:"NO",SAS:"SA"};
const byAb={},byName={},byNick={};T.forEach(([a,n])=>{byAb[a]=a;byName[n.toLowerCase()]=a;byNick[n.toLowerCase().split(" ").pop()]=a});
byNick["blazers"]="POR";byNick["76ers"]="PHI";byNick["sixers"]="PHI";
function ab(x){if(x==null)return null;const s=String(x).trim();if(!s)return null;const u=s.toUpperCase();if(byAb[u])return u;if(ALT[u])return ALT[u];
  const l=s.toLowerCase();if(byName[l])return byName[l];if(/^la clippers$/.test(l))return"LAC";if(/^la lakers$/.test(l))return"LAL";
  const nk=l.split(" ").pop();return byNick[nk]||null}
const name=a=>{const c=ab(a);const r=T.find(x=>x[0]===c);return r?r[1]:null};
const espn=a=>{const c=ab(a);return c?(ESPN[c]||c):null};
const api={ab,name,espn,list:T.map(x=>x[0])};root.SLTeams=api;if(typeof module!=="undefined")module.exports=api})(typeof window!=="undefined"?window:globalThis);
