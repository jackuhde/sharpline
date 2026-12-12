/* Sharpline Best Bets (Dec 12 2026): straight bets, parlays, grades and stakes from one set of rules.
   Pure functions (no DOM, no network), shared by the app (Board > Best Bets), the nightly record
   (scripts/engine/bestbets.mjs) and tests/bestbets.test.mjs.

   What a candidate needs: {id, label, sport, game, ath, stat, side, line, price (American), book, p (estimated chance
   it wins, push excluded), pLo (the low end of that estimate), validated (true only when the estimate has beaten the
   market out of sample, or when the edge is a price difference against DraftKings' no-vig price), evidence (text),
   gaps (list of missing data), inj (injury question)}.

   Rules:
   - Expected value is always at the actual price: EV = p x decimal - 1. The grade uses the low end (pLo), so a bet
     only grades well when it is still positive EV if the estimate is on the pessimistic side.
   - Grades: S evLo >= 6%, A >= 3%, B >= 1%, C above -1%, D above -5%, F below. No validated evidence = D at best
     ("insufficient evidence"), whatever the EV says. Nothing is forced into any tier; an empty list is a valid answer.
   - Parlays are built only from validated straight bets that are positive at the low end, in different games, one leg
     per player. Different games are treated as independent (disclosed). Legs in the same game need a correlation
     estimate AND the book's own same-game price (books reprice same-game parlays), so they are not built here.
   - A parlay is priced as the product of its legs' decimal odds (how books price parlays across games). Its EV is
     compared with betting the same legs as straights, and with the long-run bankroll growth of each.
   - Stakes: quarter Kelly on the low-end chance, only for validated bets, capped at 2% of bankroll per bet, 3% per
     game, 10% per day and 25% per week across everything already staked. Stakes never depend on past results, so
     there is no chasing. No validated edge = no stake. */
(function(root){"use strict";
const dec=a=>{a=+a;if(!isFinite(a)||(a>-100&&a<100))return NaN;return a>0?1+a/100:1+100/Math.abs(a)};
const toAm=d=>!(d>1)?NaN:d>=2?Math.round((d-1)*100):Math.round(-100/(d-1));
const TIERS={S:.06,A:.03,B:.01,C:-.01,D:-.05};
const LIMITS={kellyFrac:.25,maxPct:.02,gamePct:.03,dayPct:.10,weekPct:.25,maxLegs:4,poolForParlays:12,perSize:3};
const r4=x=>x==null||!isFinite(x)?null:Math.round(x*1e4)/1e4;

/* grade from the low-end EV, the EV and the evidence */
function grade(ev,evLo,validated){if(ev==null||!isFinite(ev))return{g:null,why:["no price"]};
  const why=[];let g=evLo>=TIERS.S?"S":evLo>=TIERS.A?"A":evLo>=TIERS.B?"B":evLo>=TIERS.C?"C":ev>=TIERS.D?"D":"F";
  if(!validated&&"SABC".includes(g)){g="D";why.push("insufficient evidence: this chance has not beaten the market out of sample")}
  return{g,why}}
/* Kelly fraction for a bet paying decimal d that wins with chance p (0 when there is no edge) */
const kelly=(p,d)=>d>1&&p>0?Math.max(0,(p*d-1)/(d-1)):0;
/* expected log growth of the bankroll per bet at stake fraction f */
const growth=(p,d,f)=>f<=0?0:f>=1?-Infinity:p*Math.log(1+f*(d-1))+(1-p)*Math.log(1-f);

function straight(c){const d=dec(c.price),be=d>1?1/d:null,p=c.p,pLo=c.pLo!=null?Math.min(c.pLo,p):p;
  const ev=d>1&&p!=null?p*d-1:null,evLo=d>1&&pLo!=null?pLo*d-1:null,G=grade(ev,evLo,!!c.validated);
  const gaps=[...(c.gaps||[])];if(c.inj)gaps.push("injury question: "+c.inj);
  return{...c,kind:"straight",dec:r4(d),implied:r4(be),breakEven:r4(be),p:r4(p),pLo:r4(pLo),ev:r4(ev),evLo:r4(evLo),returnPerUnit:r4(ev),
    grade:G.g,gradeWhy:G.why,gaps,kellyFull:r4(c.validated?kelly(pLo,d):0)}}

/* a parlay from straight() legs. opt.offered = the book's own parlay price (American), if quoted */
function parlay(legs,opt){opt=opt||{};const n=legs.length,games=new Set(legs.map(l=>l.game)),aths=new Set(legs.filter(l=>l.ath!=null).map(l=>l.ath));
  const sameGame=games.size<n,dup=aths.size<legs.filter(l=>l.ath!=null).length,gaps=[];
  const dProd=legs.reduce((a,l)=>a*l.dec,1),d=opt.offered!=null?dec(opt.offered):dProd;
  if(sameGame&&opt.offered==null)gaps.push("same-game legs need the book's own same-game price");
  if(sameGame)gaps.push("same-game correlation is not measured for these legs; they are not treated as independent");
  if(dup)gaps.push("two legs on one player");
  if(!sameGame)gaps.push("legs are in different games and treated as independent");
  /* joint chance: product across games (independent). Same-game parlays are not priced here (see above). */
  const pJ=sameGame||dup?null:legs.reduce((a,l)=>a*l.p,1),pJLo=sameGame||dup?null:legs.reduce((a,l)=>a*l.pLo,1);
  const ev=pJ==null?null:pJ*d-1,evLo=pJLo==null?null:pJLo*d-1,validated=legs.every(l=>l.validated)&&!sameGame&&!dup;
  const G=grade(ev,evLo,validated);if(sameGame||dup){G.g="D";G.why.push("dependent legs: no reliable joint chance")}
  /* the same legs as straights: average EV per unit, and the bankroll growth of each leg at its own stake */
  const stEv=legs.reduce((a,l)=>a+l.ev,0)/n,stEvLo=legs.reduce((a,l)=>a+l.evLo,0)/n;
  const fP=pJLo!=null?LIMITS.kellyFrac*kelly(pJLo,d):0,gP=pJ!=null?growth(pJ,d,fP):null;
  const gS=legs.reduce((a,l)=>a+growth(l.p,l.dec,LIMITS.kellyFrac*kelly(l.pLo,l.dec)),0);
  const better=gP!=null&&evLo!=null&&evLo>stEvLo&&gP>gS;
  return{kind:"parlay",id:legs.map(l=>l.id).join("+"),legs,n,sameGame,dec:r4(d),price:toAm(d),priceSource:opt.offered!=null?"book's quote":"legs multiplied",
    breakEven:r4(1/d),pJoint:r4(pJ),pJointLo:r4(pJLo),ev:r4(ev),evLo:r4(evLo),returnPerUnit:r4(ev),validated,grade:G.g,gradeWhy:G.why,gaps,
    vsStraights:{evStraights:r4(stEv),evLoStraights:r4(stEvLo),growthParlay:gP==null?null:+gP.toExponential(3),growthStraights:+gS.toExponential(3),parlayBetter:better,
      verdict:pJ==null?"can't compare: no reliable joint chance":better?"the parlay beats betting these legs as straights on both expected return and bankroll growth":
        "betting these legs as straights is better: the parlay adds variance without enough extra return"},
    kellyFull:r4(validated?kelly(pJLo,d):0)}}

const RANK={S:5,A:4,B:3,C:2,D:1,F:0};
const good=b=>b.validated&&b.evLo!=null&&b.evLo>0&&RANK[b.grade]>=RANK.B;
function combos(a,k,start,cur,out){if(cur.length===k){out.push(cur.slice());return}for(let i=start;i<a.length;i++){cur.push(a[i]);combos(a,k,i+1,cur,out);cur.pop()}}

/* stakes for a ranked list. used = {day, week, games:{game: amount}} already staked (from the tracker) */
function stakes(list,opt){opt=opt||{};const B=opt.bankroll>0?opt.bankroll:null,L={...LIMITS,...(opt.limits||{})};const used={day:0,week:0,games:{},...(opt.used||{})};used.games={...used.games};
  return list.map(b=>{if(!B)return{...b,stake:null,stakePct:null,stakeWhy:"set a bankroll in Settings to get stake sizes"};
    if(!b.validated||!(b.kellyFull>0)||!"SAB".includes(b.grade))return{...b,stake:0,stakePct:0,stakeWhy:"no bet: the edge isn't validated or is too small"};
    let pct=Math.min(L.kellyFrac*b.kellyFull,L.maxPct),why=pct>=L.maxPct?`capped at ${L.maxPct*100}% of bankroll per bet`:`quarter Kelly on the low-end chance`;
    const gs=b.kind==="parlay"?[...new Set(b.legs.map(l=>l.game))]:[b.game];
    gs.forEach(g=>{const room=Math.max(0,L.gamePct*B-(used.games[g]||0))/B;if(room<pct){pct=room;why=`limited by the ${L.gamePct*100}% per-game exposure cap`}});
    const dayRoom=Math.max(0,L.dayPct*B-used.day)/B,wkRoom=Math.max(0,L.weekPct*B-used.week)/B;
    if(dayRoom<pct){pct=dayRoom;why=`limited by the ${L.dayPct*100}% daily exposure cap`}if(wkRoom<pct){pct=wkRoom;why=`limited by the ${L.weekPct*100}% weekly exposure cap`}
    const amt=Math.floor(pct*B*100)/100;used.day+=amt;used.week+=amt;gs.forEach(g=>used.games[g]=(used.games[g]||0)+amt);
    return{...b,stake:amt,stakePct:r4(amt/B),stakeWhy:amt>0?why:"no room left under the exposure caps"}})}

/* everything: straights ranked by low-end EV, parlays of 2, 3 and 4 legs, and the reason when there is nothing */
function build(cands,opt){opt=opt||{};const all=cands.filter(c=>c&&c.price!=null&&c.p!=null).map(straight);
  /* one bet per player and stat: the best price */
  const byKey={};all.forEach(b=>{const k=`${b.ath}|${b.stat}|${b.side}`;if(!byKey[k]||b.evLo>byKey[k].evLo)byKey[k]=b});
  const uniq=Object.values(byKey).sort((a,b)=>(b.evLo??-9)-(a.evLo??-9));
  const straights=uniq.filter(good);
  const pool=straights.slice(0,LIMITS.poolForParlays),parlays={2:[],3:[],4:[]};
  for(const k of [2,3,4]){const cs=[];combos(pool,k,0,[],cs);
    parlays[k]=cs.filter(c=>new Set(c.map(l=>l.game)).size===k&&new Set(c.map(l=>l.ath)).size===k).map(c=>parlay(c)).filter(p=>p.evLo>0&&RANK[p.grade]>=RANK.B)
      .sort((a,b)=>b.evLo-a.evLo||b.vsStraights.growthParlay-a.vsStraights.growthParlay).slice(0,LIMITS.perSize)}
  const staked=stakes(straights,opt),pStaked=stakes([...parlays[2],...parlays[3],...parlays[4]].sort((a,b)=>b.evLo-a.evLo),{...opt,used:sumUsed(staked,opt.used)});
  const reason=straights.length?null:explain(uniq);
  return{straights:staked,parlays:{2:pStaked.filter(p=>p.n===2),3:pStaked.filter(p=>p.n===3),4:pStaked.filter(p=>p.n===4)},
    evaluated:uniq.length,positiveAtPrice:uniq.filter(b=>b.ev>0).length,positiveUnvalidated:uniq.filter(b=>b.ev>0&&!b.validated).length,closest:uniq.slice(0,5),reason}}
function sumUsed(list,base){const u={day:0,week:0,games:{},...(base||{})};u.games={...u.games};list.forEach(b=>{if(!b.stake)return;u.day+=b.stake;u.week+=b.stake;u.games[b.game]=(u.games[b.game]||0)+b.stake});return u}
function explain(u){if(!u.length)return"No priced bets to evaluate yet.";
  const pos=u.filter(b=>b.ev>0),posV=pos.filter(b=>b.validated);
  if(!pos.length)return`None of the ${u.length} bets evaluated is positive EV at its price. Sharpline's validated chance on these markets is DraftKings' own no-vig price, so DraftKings' cut makes every side slightly negative. Enter or scan another book's price to look for a better number.`;
  if(!posV.length)return`${pos.length} bet${pos.length===1?" looks":"s look"} positive EV only by Sharpline's own model, which hasn't beaten the market out of sample. That isn't enough evidence to recommend a bet.`;
  return`${posV.length} validated bet${posV.length===1?" is":"s are"} positive EV, but not by enough once the estimate is taken at its low end.`}

/* Tonight's play from the Top 10 (Dec 12 2026): which bets, and straight or parlay.
   picks = straight() results with .rank, best first. hist = {straights:{n,roi}, parlay2:{n,roi}} from the frozen Top 10.
   Bets: the top 3 ranked picks (the ranking is the Top 10 rule, the version with the best walk-forward record), plus any
   lower-ranked pick whose EV by Sharpline's chance is positive, at most 5. Straight or parlay: a 2-leg parlay of the two
   best in different games is chosen only when it beats betting the same legs straight on expected return AND bankroll
   growth, and its own record isn't worse than the straights' (once each has 10+ graded). Otherwise straights. */
function decide(picks,hist){const P=(picks||[]).slice().sort((a,b)=>a.rank-b.rank);if(!P.length)return{mode:"none",bets:[],why:["No Top 10 tonight yet."]};
  const bets=P.filter((b,i)=>i<3||b.ev>0).slice(0,5),two=[],gs=new Set();P.forEach(b=>{if(two.length<2&&!gs.has(b.game)){gs.add(b.game);two.push(b)}});
  const par=two.length===2?parlay(two):null,why=[];hist=hist||{};const hs=hist.straights,hp=hist.parlay2;
  const mathParlay=!!(par&&par.vsStraights.parlayBetter);
  const pct=x=>(x>=0?"+":"")+(x*100).toFixed(1)+"%";
  why.push(par?(mathParlay?`By Sharpline's chances, the parlay returns ${pct(par.ev)} per $1 against ${pct(par.vsStraights.evStraights)} for the same two legs straight, and grows a bankroll faster.`
    :par.ev>par.vsStraights.evStraights?`By Sharpline's chances the parlay pays more on average (${pct(par.ev)} per $1 against ${pct(par.vsStraights.evStraights)} straight), but it only cashes ${Math.round(par.pJoint*100)}% of the time. Betting the two legs straight grows a bankroll faster with far less risk.`
    :`By Sharpline's chances, the two legs straight return ${pct(par.vsStraights.evStraights)} per $1 each against ${pct(par.ev)} for the parlay. A parlay multiplies the book's cut on every leg, so with edges this thin it adds risk without enough extra return.`):"Only one game has a pick, so there's no parlay.");
  const enough=hs&&hp&&hs.n>=10&&hp.n>=10,histOk=!enough||hp.roi>=hs.roi;
  if(hs&&hp)why.push(`Track record: Top 10 picks as straights ${pct(hs.roi)} over ${hs.n}; this 2-leg parlay ${pct(hp.roi)} over ${hp.n} night${hp.n===1?"":"s"}${enough?"":" (too few to count yet)"}.`);
  const mode=mathParlay&&histOk?"parlay":"straight";
  return{mode,bets:mode==="parlay"?two:bets,parlay:par,why}}

const api={dec,toAm,TIERS,LIMITS,grade,kelly,growth,straight,parlay,stakes,build,explain,decide};
root.SLBest=api;if(typeof module!=="undefined")module.exports=api})(typeof window!=="undefined"?window:globalThis);
