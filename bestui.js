/* Best Bets screen (Dec 12 2026): Board > Best Bets, with Straight Bets and Parlays tabs. The math is bestbets.js.
   Candidates: every priced NBA prop on the board (DraftKings' price, or your book's price when you entered or scanned
   one) and NFL props when the NFL slate is loaded. A chance counts as validated only when
     - it is Sharpline's final chance on a stat where the model has beaten the market out of sample, or
     - your book's price is being compared with DraftKings' no-vig price for the same line (line shopping).
   Everything else is shown as evaluated but not recommended, with the reason. */
(function(){"use strict";
const h=s=>String(s==null?"":s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const pc=x=>x==null?"–":(x*100).toFixed(1)+"%",sg=x=>x==null?"–":(x>=0?"+":"")+(x*100).toFixed(1)+"%",am=a=>a==null||!isFinite(a)?"–":a>0?"+"+a:String(a);
let TAB="straight",REC=null,recLoading=false;
const J=async u=>{try{const r=await fetch(u+"?v="+Math.floor(Date.now()/6e4));return r.ok?r.json():null}catch(e){return null}};

/* NBA board candidates */
function nbaCands(){if(typeof topItems!=="function")return[];topItems();const pool=topItems.pool||[];return pool.filter(c=>c.src==="live"||c.src==="saved").map(c=>{
  const R=c.rec||{},mw=R.model_weight||{},modelOk=mw.c>0,shop=c.mine&&c.book!=="DraftKings"&&c.pm!=null,lineMoved=R.market_line!=null&&R.market_line!==c.line;
  const gaps=[];if(c.pm==null)gaps.push("no DraftKings two-sided price to compare with");if(lineMoved)gaps.push(`your line (${c.line}) differs from DraftKings' (${R.market_line}); the market chance was moved along Sharpline's own distribution`);
  if(c.fresh&&c.fresh.lv==="stale")gaps.push("price may be stale");
  const validated=(modelOk||shop)&&!lineMoved&&c.pm!=null;
  /* low end: a line-shopping edge rests on DraftKings' no-vig price, which itself is an estimate (about 1 point); a model
     edge counts at half */
  const pLo=c.p==null?null:modelOk&&c.pm!=null?c.pm+.5*(c.p-c.pm)-.005:c.p-.01;
  return{id:c.base,sport:"nba",game:"nba:"+c.gi,ath:c.ath,stat:c.st,side:c.side,line:c.line,price:c.price,book:c.book,p:c.p,pLo,validated,name:c.name,label:c.head,inj:c.inj,gaps,
    evidence:modelOk?`Sharpline's model has beaten the market on this stat out of sample (weight ${mw.c})`:shop?`${c.book}'s price against DraftKings' no-vig chance for the same line`:"DraftKings' own price: its no-vig chance is the estimate, so its cut makes it negative EV"}})}
/* NFL props (model chance; the NFL model is tested on hit rate, not against DraftKings' no-vig price) */
function nflCands(){const N=window.NFL;if(!N||!N.t10Cand)return[];let L=[];try{L=N.t10Cand()}catch(e){return[]}
  return L.filter(x=>x.price!=null&&x.p!=null&&!x.yn).map(x=>({id:"nfl:"+x.key,sport:"nfl",game:"nfl:"+(x.e&&x.e.id),ath:"nfl:"+x.id,stat:x.st,side:x.side||"o",line:x.l,price:x.price,book:x.bk||"DraftKings",p:x.p,pLo:x.p,validated:false,
    name:x.name,label:`${x.name} ${x.side==="u"?"Under":"Over"} ${x.l} ${x.st}`,gaps:["the NFL model has been tested on hit rate, not against DraftKings' no-vig price"],evidence:"NFL model chance (not validated against the market)"}))}
/* what you've already staked today and this week (Tracker), for the exposure caps */
function used(){const B=window.BETS||(window.TR2&&TR2.bets&&TR2.bets())||[],now=Date.now(),day=new Date().toLocaleDateString("en-CA");let d=0,w=0;
  (Array.isArray(B)?B:[]).forEach(b=>{const ts=b.ts||b.placed||b.t;const st=+b.stake||0;if(!ts||!st)return;if(now-ts<=7*864e5)w+=st;if(new Date(ts).toLocaleDateString("en-CA")===day)d+=st});return{day:d,week:w,games:{}}}

function calc(b){const rows=b.kind==="parlay"?[["Combined odds",`${am(b.price)} (${b.priceSource})`],["Break-even chance",pc(b.breakEven)],["Joint chance",pc(b.pJoint)],["Joint chance, low end",pc(b.pJointLo)],["Expected value",sg(b.ev)],["EV at the low end",sg(b.evLo)],
    ["Same legs as straights",`average EV ${sg(b.vsStraights.evStraights)}`],["Verdict",b.vsStraights.verdict],["Full Kelly",pc(b.kellyFull)],["Stake",b.stake==null?"–":"$"+b.stake.toFixed(2)+" · "+b.stakeWhy]]
    :[["Odds",`${am(b.price)} at ${h(b.book)}`],["Implied chance (break-even)",pc(b.breakEven)],["Estimated chance",pc(b.p)],["Low end of the estimate",pc(b.pLo)],["Expected value per $1",sg(b.ev)],["EV at the low end",sg(b.evLo)],
    ["Full Kelly",pc(b.kellyFull)],["Stake",b.stake==null?"–":"$"+b.stake.toFixed(2)+" · "+b.stakeWhy],["Evidence",b.evidence]];
  return`<details class="bb-calc"><summary>Show the calculations</summary><table>${rows.map(([k,v])=>`<tr><td>${h(k)}</td><td>${h(v)}</td></tr>`).join("")}</table></details>`}
const gaps=b=>b.gaps&&b.gaps.length?`<div class="bb-gap">Incomplete data: ${h(b.gaps.join("; "))}</div>`:"";
const stakeTxt=b=>b.stake==null?"Set a bankroll for a stake":b.stake>0?`Stake $${b.stake.toFixed(2)}`:"No stake";
function card(b){const why=`${pc(b.p)} estimated against a ${pc(b.breakEven)} break-even: ${sg(b.ev)} per $1, ${sg(b.evLo)} at the low end. ${b.evidence}.`;
  return`<div class="bb-card"><div class="bb-top"><span class="bb-g g-${b.grade}">${b.grade}</span><div class="bb-h"><b>${h(b.label||b.name)}</b><small>${h(b.book)} · ${am(b.price)} · ${b.sport.toUpperCase()}</small></div><div class="bb-st">${stakeTxt(b)}</div></div>
    <div class="bb-nums"><span>Win ${pc(b.p)}</span><span>EV ${sg(b.ev)}</span><span>Low-end EV ${sg(b.evLo)}</span></div>
    <div class="bb-why"><b>Why this bet?</b> ${h(why)}</div>${gaps(b)}${calc(b)}</div>`}
function pcard(P){return`<div class="bb-card"><div class="bb-top"><span class="bb-g g-${P.grade}">${P.grade}</span><div class="bb-h"><b>${P.n}-leg parlay</b><small>${am(P.price)} · ${P.priceSource}</small></div><div class="bb-st">${stakeTxt(P)}</div></div>
    <ol class="bb-legs">${P.legs.map(l=>`<li>${h(l.label||l.name)} <small>${am(l.price)} · ${pc(l.p)}</small></li>`).join("")}</ol>
    <div class="bb-nums"><span>Joint ${pc(P.pJoint)}</span><span>EV ${sg(P.ev)}</span><span>Low-end EV ${sg(P.evLo)}</span></div>
    <div class="bb-why"><b>Why this parlay?</b> ${P.unproven?"Built from tonight's two best-ranked picks in different games; the legs are unproven.":"Every leg is a validated positive-EV bet in a different game."} ${h(P.vsStraights.verdict)}.</div>${gaps(P)}${calc(P)}</div>`}
function recHTML(){if(!REC)return"";const v=REC.validated,s=REC.shadow,f=x=>x&&x.n?`${x.W}-${x.L}${x.P?"-"+x.P:""}, ${x.units>=0?"+":""}${x.units}u (${sg(x.roi)}), predicted ${pc(x.predicted)}, won ${pc(x.winPct)}`:"no bets yet";
  return`<details class="dd bb-rec"><summary>Best Bets record (server, ${h(REC.first||"")} to ${h(REC.last||"")})</summary>
    <div class="dl"><b>Recommended straights</b> ${f(v&&v.straight.all)}</div><div class="dl"><b>Recommended parlays</b> ${f(v&&v.parlay.all)}</div>
    <div class="dl"><b>Shadow straights</b> ${f(s&&s.straight.all)}</div><div class="dl"><b>Shadow parlays</b> ${f(s&&s.parlay.all)}</div>
    <div class="hint">Shadow = the same rules on Sharpline's own model chance, which hasn't beaten the market. Never recommended; tracked so the evidence builds. DraftKings prices, 1 unit per bet.</div></details>`}

/* When nothing is validated, the tab still lists tonight's best available bets: the Top 10's picks (ranked by Sharpline's
   calibrated chance against the price), labeled unproven, with their real record. Grade C when the model's own EV is
   positive at the price, D when it isn't. Stake: at most 0.5% of bankroll, and only on C. A 2-leg parlay of the two best in
   different games, with its record; 3-leg parlays of these picks lost 18% in the season test, so they aren't offered. */
function unproven(bank){const E=window.ENG,L=(E&&E.top10||[]).slice().sort((a,b)=>a.rank-b.rank);
  const lbl=x=>`${x.name} ${x.side==="o"?"Over":"Under"} ${x.line} ${({pts:"Points",reb:"Rebounds",ast:"Assists",pa:"Pts+Ast",pr:"Pts+Reb",ra:"Reb+Ast",pra:"Pts+Reb+Ast",tpm:"3-Pointers",stl:"Steals",blk:"Blocks"})[x.st]||x.st}`;
  const st=L.map(x=>{const b=SLBest.straight({id:x.id,sport:"nba",game:"nba:"+x.gid,ath:x.ath,stat:x.st,side:x.side,line:x.line,price:x.price,book:"DraftKings",p:x.p,pLo:x.p,validated:true,name:x.name,label:lbl(x),
      evidence:"Sharpline's calibrated chance, which hasn't beaten the market out of sample"});
    const g=b.ev>0?"C":"D",k=b.ev>0?Math.min(.005,SLBest.LIMITS.kellyFrac*SLBest.kelly(b.p,b.dec)):0;
    return{...b,src:x,rank:x.rank,grade:g,unproven:true,gaps:[...b.gaps,"unproven: this chance hasn't beaten DraftKings' prices out of sample"],stake:bank?Math.floor(k*bank*100)/100:null,stakePct:k,
      stakeWhy:k>0?"unproven edge: capped at 0.5% of bankroll":"no stake: negative EV even by Sharpline's own chance"}});
  const two=[],gs=new Set();st.forEach(b=>{if(two.length<2&&!gs.has(b.game)){gs.add(b.game);two.push(b)}});
  let par=null;if(two.length===2){par=SLBest.parlay(two);const k=par.ev>0?Math.min(.0025,SLBest.LIMITS.kellyFrac*SLBest.kelly(par.pJoint,par.dec)):0;
    par={...par,grade:par.ev>0?"C":"D",unproven:true,gaps:[...par.gaps,"unproven: built from unproven picks"],stake:bank?Math.floor(k*bank*100)/100:null,stakeWhy:k>0?"unproven edge: capped at 0.25% of bankroll":"no stake: negative EV even by Sharpline's own chance"}}
  return{st,par}}
let PMA=null,pmaLoading=false;
/* Tonight's play: SLBest.decide picks the bets from the Top 10 and straight vs parlay. Stakes: bankroll set = 0.5% on picks
   with positive EV by Sharpline's chance and 0.25% on the rest; otherwise 1 unit and half a unit (Settings stake). */
const SLIPX={};
function playHTML(U,D){const P=SLBest.decide(U.st,{straights:D&&D.all,parlay2:D&&D.parlay2});if(P.mode==="none")return"";
  const bank=typeof SET!=="undefined"&&+SET.bankroll>0?+SET.bankroll:null,unit=typeof UNIT!=="undefined"?UNIT:10;
  const amt=b=>bank?Math.floor((b.ev>0?.005:.0025)*bank*100)/100:b.ev>0?unit:unit/2;
  const add=(b,i)=>{SLIPX[b.id]=b;return window.AIL&&AIL.legProp&&window.TR2?`<button class="addbtn bb-add" data-bbslip="${h(b.id)}">Add to bet slip</button>`:""};
  const row=b=>`<li><b>${h(b.label)}</b> <small>${am(b.price)} · ${pc(b.p)} · EV ${sg(b.ev)} · bet $${amt(b).toFixed(2)}${b.ev>0?"":" (negative EV by the model, smaller stake)"}</small> ${add(b)}</li>`;
  const pAmt=P.parlay?(bank?Math.floor(.0025*bank*100)/100:unit/2):0;
  return`<div class="bb-card bb-play"><div class="eyebrow" style="margin-bottom:4px">Tonight's play</div>
    <h3 style="margin:0 0 6px">${P.mode==="parlay"?`Bet a 2-leg parlay ($${pAmt.toFixed(2)}, ${am(P.parlay.price)})`:`Bet ${P.bets.length===1?"this as a straight":`these ${P.bets.length} as straights`}, not a parlay`}</h3>
    <ol class="bb-legs">${P.bets.map(row).join("")}</ol>
    ${P.mode==="parlay"?`<button class="addbtn bb-add" data-bbslip="${h(P.bets.map(b=>b.id).join("+"))}">Add both legs to bet slip</button>`:""}
    <div class="bb-why"><b>Why ${P.mode==="parlay"?"a parlay":"straights"}?</b> ${h(P.why.join(" "))}</div>
    ${REC&&REC.play&&REC.play.all.n?`<div class="bb-why" style="margin-top:4px"><b>This card's record:</b> ${REC.play.all.W}-${REC.play.all.L}, ${REC.play.all.units>=0?"+":""}${REC.play.all.units} units on ${REC.play.all.staked} staked (${sg(REC.play.all.roi)}) over ${REC.play.nights} nights. Nights before Dec 12 are a replay of the saved pregame Top 10; the card itself started Dec 12.</div>`:""}
    <div class="bb-gap">Unproven: these are Sharpline's best opinions from the Top 10, not validated edges. Stakes are kept small for that reason.</div></div>`}
document.addEventListener("click",e=>{const b=e.target.closest("[data-bbslip]");if(!b)return;const ids=b.dataset.bbslip.split("+");
  ids.forEach(id=>{const x=SLIPX[id];if(!x||!x.src)return;try{const R=AIL.legProp(x.src);if(R&&!(TR2.hasKey&&TR2.hasKey(R.key)))TR2.toggleLeg(R)}catch(err){}});
  if(typeof toast==="function")toast(ids.length>1?"Both legs added to your bet slip":"Added to your bet slip")});
function recLine(x){return x&&x.n?`${x.W}-${x.L}, ${x.units>=0?"+":""}${x.units}u (${sg(x.roi)})`:"no graded picks yet"}
async function render(el){if(!el)return;if(!window.SLBest){el.innerHTML=`<div class="hint">Loading…</div>`;return}
  if(!PMA&&!pmaLoading){pmaLoading=true;J("data/engine/postmortem/latest.json").then(r=>{PMA=r;render(el)})}
  if(!REC&&!recLoading){recLoading=true;J("data/engine/bestbets/record.json").then(r=>{REC=r;render(el)})}
  const bank=typeof SET!=="undefined"&&+SET.bankroll>0?+SET.bankroll:null;
  const R=SLBest.build([...nbaCands(),...nflCands()],{bankroll:bank,used:used()}),P=[...R.parlays[2],...R.parlays[3],...R.parlays[4]];
  const nS=R.straights.length||(window.ENG&&ENG.top10||[]).length,nP=P.length||((window.ENG&&ENG.top10||[]).length>=2?1:0);
  const tabs=`<div class="seg bview"><button data-bbtab="straight" class="${TAB==="straight"?"on":""}">Straight Bets (${nS})</button><button data-bbtab="parlay" class="${TAB==="parlay"?"on":""}">Parlays (${nP})</button></div>`;
  const head=`<p class="hint" style="margin:4px 2px 10px"><b style="color:var(--ink)">Best Bets only lists bets with a validated edge at the actual price.</b> ${R.evaluated} evaluated, ${R.positiveAtPrice-R.positiveUnvalidated} positive EV by the validated chance. Grades S to F use the low end of each estimate; stakes are quarter Kelly, at most 2% of bankroll a bet, 3% a game, 10% a day.${bank?"":" Set a bankroll in Settings for stake sizes."}</p>`;
  const U=unproven(bank),D=PMA&&PMA.top10Dash,uHead=`<div class="bb-none" style="border-style:solid"><b>Best available tonight (unproven)</b>Nothing has a validated edge at DraftKings' prices, so these are Sharpline's best opinions, not proven bets. Their record so far: ${D?`Top 10 picks ${recLine(D.all)}, closing-line value ${D.all.clv!=null?sg(D.all.clv):"–"} (lines usually moved against them), so the record may be luck`:"loading"}. Enter your book's price on any of them: if it beats DraftKings' fair price, it becomes a validated bet above.</div>`;
  const play=R.straights.length||!U.st.length?"":playHTML(U,D);
  let body="";if(TAB==="straight"&&!R.straights.length&&U.st.length)body=play+uHead+U.st.map(card).join("");
  else if(TAB==="parlay"&&!P.length&&U.par)body=play+`<div class="bb-none" style="border-style:solid"><b>Best available parlay tonight (unproven)</b>The two best-ranked Top 10 picks in different games. This 2-leg parlay has gone ${D&&D.parlay2?recLine(D.parlay2):"–"} on past nights. Bigger parlays of these picks lost money in testing, so they aren't offered.</div>`+pcard(U.par);
  else if(TAB==="straight")body=R.straights.length?R.straights.map(card).join(""):`<div class="bb-none"><b>No straight bets qualify.</b> ${h(R.reason)}</div>${R.closest.length?`<details class="dd"><summary>Closest, not recommended</summary>${R.closest.map(b=>`<div class="dl"><b>${b.grade}</b> ${h(b.label||b.name)} ${am(b.price)} · EV ${sg(b.ev)}${b.gradeWhy&&b.gradeWhy.length?" · "+h(b.gradeWhy[0]):""}</div>`).join("")}</details>`:""}`;
  else body=P.length?[2,3,4].map(k=>R.parlays[k].length?`<h3 class="bb-sz">${k} legs</h3>${R.parlays[k].map(pcard).join("")}`:"").join(""):`<div class="bb-none"><b>No parlays qualify.</b> ${R.straights.length?"No combination of the qualifying bets beats its own break-even at the low end.":"Parlays are built only from validated positive-EV bets in different games, and there are none tonight. A parlay of bets without an edge multiplies the book's cut."} Same-game parlays aren't built: DraftKings reprices them for correlation, and Sharpline doesn't have that price or NBA correlation data. Paste or scan a same-game parlay to check it.</div>`;
  el.innerHTML=head+tabs+body+recHTML()}
document.addEventListener("click",e=>{const b=e.target.closest("[data-bbtab]");if(!b)return;TAB=b.dataset.bbtab;render(document.getElementById("bestBets"))});
window.BestUI={render,nbaCands,nflCands};
})();
