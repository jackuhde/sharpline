// Shared pipeline pieces for the independent engine: chronological pass, walk-forward fits, market join.
// The engine only ever receives buildGames() output (no lines, no prices). Market data is joined AFTER projection.
import fs from "fs";import {createRequire} from "module";
const require=createRequire(import.meta.url);
export const E=require("../../engine.js");export const M=require("../../market.js");
export const readJSON=(p,d=null)=>{try{return JSON.parse(fs.readFileSync(p,"utf8"))}catch(e){return d}};
export const writeJSON=(p,o)=>{fs.mkdirSync(p.split("/").slice(0,-1).join("/"),{recursive:true});fs.writeFileSync(p,JSON.stringify(o))};
export const wk=d=>Math.floor((Date.parse(d+"T12:00:00Z")-Date.parse("2026-10-19T12:00:00Z"))/(7*864e5));
export function loadParams(){const reg=readJSON("data/engine/models/registry.json");if(!reg)return{version:"v1",params:{...E.DEFAULTS}};
  const v=reg.versions.find(x=>x.id===reg.current);return{version:reg.current,params:{...E.DEFAULTS,...(v&&v.params||{})}}}
/* chronological pass: every player-game projected from games strictly before its date */
export function pass(raw,params,opt={}){const games=E.buildGames(raw),S=new E.State(params),rows=[];const byD={};games.forEach(g=>(byD[g.d]=byD[g.d]||[]).push(g));
  for(const d of Object.keys(byD).sort()){if(opt.until&&d>=opt.until)break;
    for(const g of byD[d]){for(const r of g.pl){if(!r.played)continue;const home=r.team===g.hid,opp=home?g.aid:g.hid;const pr=S.project(r.ath,{team:r.team,opp,home,d});if(!pr)continue;
      pr.y={};E.STATS.forEach(k=>pr.y[k]=+r[k]||0);pr.gid=g.id;pr.actMin=r.min;pr.actStart=r.start;pr.margin=(home?1:-1)*((g.hs||0)-(g.as||0));rows.push(pr)}}
    byD[d].forEach(g=>S.add(g))}
  return{rows,state:S,games}}
/* market lines for a stored game, as {ath:{stat:{lOpen,oOpen,uOpen,lClose,oClose,uClose}}} */
export function linesOf(g){const o={};for(const p of g.pr||[]){const st=E.DK[p[1]];if(!st)continue;(o[String(p[0])]=o[String(p[0])]||{})[st]={lOpen:p[2],oOpen:p[3],uOpen:p[4],lClose:p[5],oClose:p[6],uClose:p[7]}}return o}
export const ll=(p,y)=>{p=Math.min(.999,Math.max(.001,p));return-(y?Math.log(p):Math.log(1-p))};
