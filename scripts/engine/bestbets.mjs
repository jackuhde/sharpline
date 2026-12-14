// Best Bets record (Dec 12 2026). Every morning after grading (props-history workflow) and on demand.
// Usage: node scripts/engine/bestbets.mjs [--season]
//
// For every night in the frozen pregame ledger (data/engine/picks, saved before tip), it runs the Best Bets rules
// (bestbets.js) twice, using only what the ledger knew before the games:
//   validated: the final chance (the market's no-vig price, moved by Sharpline's model only on stats where the model
//              has beaten the market out of sample). This is what the app recommends.
//   shadow:    the calibrated model chance (ungated), its edge taken at face value (with the edge halved only 4 of
//              4,174 ledger picks stayed positive, so that would record nothing). Never recommended; tracked so the evidence builds, and so a promotion has a record to stand on.
// Then grades each bet from the results (actual stat vs the line; a parlay pays only if every leg wins; a pushed leg
// drops out and the parlay is repriced on the rest). Each bet is counted once. Prices are DraftKings' (the only book
// in the ledger). 1 unit flat per bet, plus a quarter-Kelly bankroll from 100 units under the same exposure caps.
// Writes data/engine/bestbets/DATE.json (once per night, never rewritten), latest.json and record.json.
// --season: the same rules on the walk-forward backtest (each night predicted from earlier nights only), shadow only,
// written to data/engine/bestbets/season.json.
import fs from "node:fs";import {createRequire} from "node:module";import {readJSON,writeJSON,loadParams} from "./core.mjs";
const require=createRequire(import.meta.url);const B=require("../../bestbets.js");
const OUT=process.env.BB_OUT||"data/engine/bestbets";fs.mkdirSync(OUT,{recursive:true});
const SEASON=process.argv.includes("--season");

const sideP=(pOver,s)=>pOver==null?null:s==="o"?pOver:1-pOver;
/* ledger pick -> candidate, validated (final chance) or shadow (calibrated chance) */
function candOf(p,mode){if(mode==="validated"){if(p.pFinal==null||p.price==null)return null;
    return{id:p.id,game:p.gid,ath:p.ath,stat:p.st,side:p.side,line:p.line,price:p.price,book:"DraftKings",p:p.pFinal,pLo:p.pFinal,validated:true,name:p.name,
      evidence:"final chance (market no-vig unless the model has beaten the market on this stat)",inj:p.ctx&&p.ctx.injury||null}}
  const c=p.cal;if(!c||c.p==null||c.price==null)return null;const pm=sideP(p.pMkt,c.side);
  return{id:p.id,game:p.gid,ath:p.ath,stat:p.st,side:c.side,line:p.line,price:c.price,book:"DraftKings",p:c.p,pLo:c.p,validated:true,shadow:true,name:p.name,
    evidence:"shadow: calibrated model chance, not validated against the market",inj:p.ctx&&p.ctx.injury||null}}
const resOf=(act,line,side)=>act==null?null:act===line?"P":(act>line)===(side==="o")?"W":"L";
const plOf=(res,dec)=>res==="W"?dec-1:res==="L"?-1:0;
/* a player who didn't play: books refund the prop (void), so it counts as graded with no win or loss */
const isVoid=r=>!!r&&r.act==null&&(r.res==="V"||/void|did not play/i.test(r.why||""));
function gradeStraight(b,R){const r=R[b.id],res=isVoid(r)?"V":r?resOf(r.act,b.line,b.side):null;return{res,pl:res?+plOf(res,b.dec).toFixed(4):null,act:r?r.act:null,clv:r&&r.clv!=null&&b.aiSide===b.side?r.clv:null}}
function gradeParlay(P,R){const g=P.legs.map(l=>gradeStraight(l,R));if(g.some(x=>!x.res))return{res:null,pl:null,legs:g};
  if(g.some(x=>x.res==="L"))return{res:"L",pl:-1,legs:g,lostOn:P.legs.filter((l,i)=>g[i].res==="L").map(l=>l.id)};
  const d=P.legs.reduce((a,l,i)=>g[i].res==="P"||g[i].res==="V"?a:a*l.dec,1);return{res:d>1?"W":"P",pl:+(d-1).toFixed(4),legs:g}}
/* bankroll: quarter Kelly from the night's own bankroll, the same caps the app uses */
function night(cands,R,bank){const built=B.build(cands,{bankroll:bank});
  const st=built.straights.map(b=>({...b,...gradeStraight(b,R)})),pa=[2,3,4].flatMap(k=>built.parlays[k]).map(p=>({...p,...gradeParlay(p,R)}));
  const delta=[...st,...pa].reduce((a,b)=>a+(b.stake&&b.pl!=null?b.stake*b.pl:0),0);
  return{straights:st,parlays:pa,reason:built.reason,evaluated:built.evaluated,positiveAtPrice:built.positiveAtPrice,bankEnd:+(bank+delta).toFixed(2)}}
const slim=b=>({id:b.id,name:b.name,stat:b.stat,side:b.side,line:b.line,price:b.price,p:b.p,pLo:b.pLo,ev:b.ev,evLo:b.evLo,grade:b.grade,stake:b.stake,res:b.res,pl:b.pl,act:b.act,clv:b.clv});
const slimP=p=>({id:p.id,n:p.n,price:p.price,pJoint:p.pJoint,pJointLo:p.pJointLo,ev:p.ev,evLo:p.evLo,grade:p.grade,stake:p.stake,res:p.res,pl:p.pl,lostOn:p.lostOn,parlayBetter:p.vsStraights.parlayBetter,legs:p.legs.map(slim)});

/* summary of graded bets (1 unit flat) */
function sum(a){const V=a.filter(b=>b.res==="V").length,g=a.filter(b=>b.res==="W"||b.res==="L"||b.res==="P"),W=g.filter(b=>b.res==="W").length,L=g.filter(b=>b.res==="L").length,P=g.filter(b=>b.res==="P").length,u=g.reduce((s,b)=>s+b.pl,0);
  const pred=g.filter(b=>b.res!=="P"),pp=pred.length?pred.reduce((s,b)=>s+(b.pJoint??b.p),0)/pred.length:null,cl=g.filter(b=>b.clv!=null);
  return{n:g.length,W,L,P,void:V,winPct:W+L?+(W/(W+L)).toFixed(4):null,predicted:pp==null?null:+pp.toFixed(4),wagered:g.length,returned:+(g.length+u).toFixed(2),units:+u.toFixed(2),roi:g.length?+(u/g.length).toFixed(4):null,
    avgEv:g.length?+(g.reduce((s,b)=>s+b.ev,0)/g.length).toFixed(4):null,clv:cl.length?+(cl.reduce((s,b)=>s+b.clv,0)/cl.length).toFixed(4):null,clvN:cl.length}}
const by=(a,f)=>{const o={};a.forEach(b=>{const k=f(b);if(k==null)return;(o[k]=o[k]||[]).push(b)});return Object.fromEntries(Object.entries(o).map(([k,v])=>[k,sum(v)]))};
function report(N){const out={};for(const mode of ["validated","shadow"]){const st=N.flatMap(n=>n[mode].straights),pa=N.flatMap(n=>n[mode].parlays);
    out[mode]={nights:N.length,nightsWithBets:N.filter(n=>n[mode].straights.length).length,straight:{all:sum(st),byGrade:by(st,b=>b.grade),byStat:by(st,b=>b.stat),bySide:by(st,b=>b.side==="o"?"Over":"Under"),bySportsbook:by(st,b=>b.book)},
      parlay:{all:sum(pa),byLegs:by(pa,p=>p.n+" legs"),byGrade:by(pa,p=>p.grade),parlayBetterFlag:by(pa,p=>p.vsStraights.parlayBetter?"flagged better than straights":"straights flagged better"),
        lossesByLeg:Object.entries(pa.filter(p=>p.res==="L").flatMap(p=>p.lostOn||[]).reduce((o,id)=>(o[id]=(o[id]||0)+1,o),{})).length},
      bankroll:{start:100,end:N.length?N[N.length-1][mode].bankEnd:100}}}
  return out}

if(!SEASON){const PLAYS=[];const days=fs.readdirSync("data/engine/picks").filter(f=>/^\d{4}-\d{2}-\d{2}\.json$/.test(f)).map(f=>f.slice(0,10)).sort();const N=[];let bank={validated:100,shadow:100};
  for(const d of days){const P=readJSON(`data/engine/picks/${d}.json`),R=readJSON(`data/engine/results/${d}.json`)||{};if(!P||!P.games)continue;
    const picks=Object.values(P.games).flatMap(g=>g.picks||[]),n={date:d};
    for(const mode of ["validated","shadow"]){const cs=picks.map(p=>{const c=candOf(p,mode);return c&&{...c,aiSide:p.ai&&p.ai.side}}).filter(Boolean);n[mode]=night(cs,R,bank[mode]);bank[mode]=n[mode].bankEnd}
    /* Tonight's play (the Best Bets card): SLBest.decide on the frozen Top 10, graded from the Top 10's own results. The
       record part of the decision uses only nights before this one. */
    {const T=readJSON(`data/engine/top10/${d}.json`);n.play=null;if(T&&T.list&&T.list.length){const prev=PLAYS.filter(x=>x.d<d);
      const st=T.list.map(x=>({...B.straight({id:x.id,game:x.gid,ath:x.ath,stat:x.st,side:x.side,line:x.line,price:x.price,book:"DraftKings",p:x.p,pLo:x.p,validated:true,name:x.name}),rank:x.rank}));
      const hs=sum(prev.filter(x=>x.kind==="straight")),hp=sum(prev.filter(x=>x.kind==="parlay"));const D=B.decide(st,{straights:hs,parlay2:hp});
      const tr=id=>{const r=R["top:"+id];return isVoid(r)?{res:"V"}:r&&r.res?{res:r.res}:{res:null}};
      if(D.mode==="straight")D.bets.forEach(b=>{const r=tr(b.id),stake=b.ev>0?1:.5;PLAYS.push({d,kind:"straight",id:b.id,name:b.name,stat:b.stat,side:b.side,line:b.line,price:b.price,p:b.p,ev:b.ev,stake,res:r.res,pl:r.res?stake*plOf(r.res,b.dec):null})});
      else if(D.mode==="parlay"){const g=D.bets.map(b=>tr(b.id));const res=g.some(x=>!x.res)?null:g.some(x=>x.res==="L")?"L":g.every(x=>x.res==="P"||x.res==="V")?"P":"W";
        const dd=D.bets.reduce((a,b,i)=>g[i].res==="W"?a*b.dec:a,1);PLAYS.push({d,kind:"parlay",id:D.bets.map(b=>b.id).join("+"),price:D.parlay.price,p:D.parlay.pJoint,ev:D.parlay.ev,stake:.5,res,pl:res==null?null:res==="L"?-.5:.5*(dd-1)})}
      n.play={mode:D.mode,why:D.why,bets:PLAYS.filter(x=>x.d===d)}}}
    N.push(n);const f=`${OUT}/${d}.json`,graded=n.validated.straights.concat(n.shadow.straights).every(b=>b.res);
    const doc={date:d,made:new Date().toISOString(),source:"frozen pregame ledger (data/engine/picks), DraftKings prices",
      validated:{reason:n.validated.reason,evaluated:n.validated.evaluated,positiveAtPrice:n.validated.positiveAtPrice,straights:n.validated.straights.map(slim),parlays:n.validated.parlays.map(slimP)},
      play:n.play,
      shadow:{note:"not recommended: the calibrated model has not beaten the market out of sample",straights:n.shadow.straights.map(slim),parlays:n.shadow.parlays.map(slimP)}};
    /* a night's file is written once it is fully graded and never rewritten; tonight's goes to latest.json */
    if(!fs.existsSync(f)&&graded&&Object.keys(R).length)writeJSON(f,doc);if(d===days.at(-1))writeJSON(`${OUT}/latest.json`,doc)}
  const rep=report(N.filter(n=>fs.existsSync(`${OUT}/${n.date}.json`)));
  /* the play's record in stake units (1 unit on picks with positive EV by Sharpline's chance, half a unit otherwise) */
  const pS=a=>{const g=a.filter(x=>x.res&&x.res!=="V"),W=g.filter(x=>x.res==="W").length,L=g.filter(x=>x.res==="L").length,st=g.reduce((q,x)=>q+x.stake,0),u=g.reduce((q,x)=>q+x.pl,0);return{n:g.length,W,L,staked:+st.toFixed(2),units:+u.toFixed(2),roi:st?+(u/st).toFixed(4):null}};
  rep.play={nights:new Set(PLAYS.map(x=>x.d)).size,straights:pS(PLAYS.filter(x=>x.kind==="straight")),parlays:pS(PLAYS.filter(x=>x.kind==="parlay")),all:pS(PLAYS),note:"Tonight's play from the frozen Top 10, decided by SLBest.decide using only earlier nights' records."};
  writeJSON(`${OUT}/record.json`,{updated:new Date().toISOString(),first:N[0]&&N[0].date,last:N.at(-1)&&N.at(-1).date,...rep});
  console.log(JSON.stringify({validated:rep.validated&&rep.validated.straight.all,shadowStraight:rep.shadow&&rep.shadow.straight.all,shadowParlay:rep.shadow&&rep.shadow.parlay.all,shadowByLegs:rep.shadow&&rep.shadow.parlay.byLegs},null,1))}
else{const {run}=await import("./backtest.mjs");const cur=loadParams(),BT=run(cur.params,{version:cur.version});
  /* game of each (night, player) from the box scores, so parlays never take two legs from one game */
  const D=readJSON("data/dvp-games.json").games,G={};Object.entries(D).forEach(([gid,b])=>b.p.forEach(p=>{G[b.date.slice(0,10)+"|"+p[1]]=gid}));
  const ds=[...new Set(BT.picks.map(p=>p.d))].sort(),N=[];let bank=100;
  for(const d of ds){const ps=BT.picks.filter(p=>p.d===d&&p.cal&&p.cal.price!=null),R={};
    const cs=ps.map((p,i)=>{const id=d+"|"+i,pm=sideP(p.pm,p.cal.side);R[id]={act:p.act};return{id,game:G[d+"|"+p.ath]||("?"+p.ath),ath:p.ath,stat:p.st,side:p.cal.side,line:p.line,price:p.cal.price,book:"DraftKings",p:p.cal.p,pLo:p.cal.p,validated:true,shadow:true,name:p.name}});
    const n=night(cs,R,bank);bank=n.bankEnd;N.push({date:d,shadow:n,validated:{straights:[],parlays:[],bankEnd:100}})}
  const rep=report(N);writeJSON(`${OUT}/season.json`,{updated:new Date().toISOString(),method:"walk-forward backtest: each night's calibrated chances come from earlier nights only; DraftKings prices; shadow rules (not validated)",first:ds[0],last:ds.at(-1),shadow:rep.shadow});
  console.log(JSON.stringify({straight:rep.shadow.straight.all,parlay:rep.shadow.parlay.all,byLegs:rep.shadow.parlay.byLegs,byGrade:rep.shadow.straight.byGrade,bank:rep.shadow.bankroll},null,1))}
