/* Best Bets math (Dec 12 2026). Run: node tests/bestbets.test.mjs */
import {createRequire} from "module";const require=createRequire(import.meta.url);const B=require("../bestbets.js");
let pass=0,fail=0;const t=(n,ok,x)=>{if(ok)pass++;else{fail++;console.log("FAIL",n,x!==undefined?JSON.stringify(x):"")}};
const near=(a,b,e=1e-4)=>Math.abs(a-b)<=e;
const c=(o)=>({id:o.id||"x",sport:"nba",game:"g1",ath:"a1",stat:"pts",side:"o",line:20.5,price:-110,book:"Your book",p:.5,pLo:.5,validated:true,...o});

/* straight bets */
{const s=B.straight(c({price:-110,p:.55,pLo:.54}));
  t("decimal of -110",near(s.dec,1.9091));t("break-even of -110 is 52.38%",near(s.breakEven,.5238));
  t("EV = p x decimal - 1",near(s.ev,.55*1.909091-1,1e-3),s.ev);t("low-end EV uses pLo",near(s.evLo,.54*1.909091-1,1e-3));
  t("grade from low-end EV: 3.1% is A",s.grade==="A",s)}
{const hi=B.straight(c({price:-300,p:.70,pLo:.70})),lo=B.straight(c({price:120,p:.50,pLo:.50}));
  t("a 70% chance at -300 ranks below a 50% chance at +120",hi.ev<lo.ev&&hi.ev<0&&lo.ev>0,{hi:hi.ev,lo:lo.ev})}
{const s=B.straight(c({price:110,p:.55,pLo:.55,validated:false}));t("big EV without validation is D (insufficient evidence)",s.grade==="D"&&s.gradeWhy.length,s)}
t("F below -5%",B.straight(c({price:-110,p:.45,pLo:.45})).grade==="F");
t("no Kelly stake without validation",B.straight(c({price:110,p:.55,validated:false})).kellyFull===0);
t("Kelly: 55% at +100 is 10%",near(B.kelly(.55,2),.1));t("Kelly: no edge is 0",B.kelly(.5,1.9)===0);

/* parlays */
{const a=B.straight(c({id:"a",game:"g1",ath:"p1",price:-110,p:.56,pLo:.55})),b=B.straight(c({id:"b",game:"g2",ath:"p2",price:-110,p:.56,pLo:.55}));
  const P=B.parlay([a,b]);
  t("parlay price = legs multiplied",near(P.dec,a.dec*b.dec,1e-3)&&P.priceSource==="legs multiplied");
  t("joint chance across games = product",near(P.pJoint,.56*.56,1e-4));
  t("parlay EV = joint x decimal - 1",near(P.ev,.56*.56*a.dec*b.dec-1,1e-3),P);
  t("discloses the independence assumption",P.gaps.some(g=>/different games/.test(g)));
  t("compares against the same legs as straights",P.vsStraights&&P.vsStraights.evStraights!=null&&typeof P.vsStraights.parlayBetter==="boolean")}
{const a=B.straight(c({id:"a",game:"g1",ath:"p1",p:.56,pLo:.55})),b=B.straight(c({id:"b",game:"g1",ath:"p2",p:.56,pLo:.55}));
  const P=B.parlay([a,b]);t("same-game legs: no joint chance, graded D, says why",P.pJoint==null&&P.grade==="D"&&P.gaps.some(g=>/same-game/.test(g)),P)}
{const a=B.straight(c({id:"a",game:"g1",ath:"p1",p:.51,pLo:.50})),b=B.straight(c({id:"b",game:"g2",ath:"p2",p:.51,pLo:.50}));
  t("a parlay of negative-EV legs is negative EV",B.parlay([a,b]).ev<0)}
{/* thin edges: a parlay compounds the vig on the low end, so straights should win on growth */
  const a=B.straight(c({id:"a",game:"g1",ath:"p1",price:-110,p:.54,pLo:.53})),b=B.straight(c({id:"b",game:"g2",ath:"p2",price:-110,p:.54,pLo:.53}));
  t("thin edges: straights beat the parlay",B.parlay([a,b]).vsStraights.parlayBetter===false)}

/* build: nothing forced */
{const R=B.build([c({id:"a",p:.50,pLo:.50,price:-110}),c({id:"b",game:"g2",ath:"p2",p:.52,pLo:.52,price:-115})]);
  t("no positive EV: empty lists and a reason",R.straights.length===0&&!R.parlays[2].length&&/None of the 2/.test(R.reason),R.reason)}
{const R=B.build([c({id:"a",p:.6,pLo:.6,price:100,validated:false})]);t("unvalidated positive EV: no picks, says why",R.straights.length===0&&/hasn't beaten the market/.test(R.reason),R)}
{const cs=[1,2,3,4,5].map(i=>c({id:"x"+i,game:"g"+i,ath:"p"+i,price:100,p:.56,pLo:.55}));const R=B.build(cs,{bankroll:1000});
  t("validated edges: straights ranked by low-end EV",R.straights.length===5&&R.straights.every((s,i,a)=>!i||a[i-1].evLo>=s.evLo));
  t("parlays built for 2, 3 and 4 legs, at most 3 each, all in different games",[2,3,4].every(k=>R.parlays[k].length>0&&R.parlays[k].length<=3&&R.parlays[k].every(p=>!p.sameGame&&p.n===k)));
  t("each stake is at most 2% of bankroll",R.straights.every(s=>s.stake<=20));
  const tot=R.straights.reduce((a,s)=>a+s.stake,0)+[2,3,4].flatMap(k=>R.parlays[k]).reduce((a,p)=>a+p.stake,0);
  t("daily exposure stays within 10% of bankroll",tot<=100+1e-9,tot)}
{const cs=[1,2].map(i=>c({id:"x"+i,game:"g1",ath:"p"+i,price:100,p:.58,pLo:.57}));const R=B.build(cs,{bankroll:1000});
  t("two bets in one game share the 3% per-game cap",R.straights.reduce((a,s)=>a+s.stake,0)<=30+1e-9,R.straights.map(s=>s.stake))}
{const R=B.build([c({price:100,p:.58,pLo:.57})],{bankroll:1000,used:{day:100,week:100,games:{}}});t("no stake once the daily cap is used",R.straights[0].stake===0)}
{const R=B.build([c({id:"a",price:-110,p:.58,pLo:.57}),c({id:"b",price:-105,p:.58,pLo:.57})]);t("one bet per player and stat, at the better price",R.straights.length===1&&R.straights[0].price===-105)}
t("stakes need a bankroll",B.build([c({price:100,p:.58,pLo:.57})]).straights[0].stake===null);

/* tonight's play */
{const mk=(r,p,price,game)=>({...B.straight(c({id:"r"+r,game,ath:"a"+r,price,p,pLo:p})),rank:r});
  const thin=[mk(1,.56,-127,"g1"),mk(2,.55,-127,"g2"),mk(3,.54,-121,"g3"),mk(4,.53,-125,"g4"),mk(5,.6,110,"g5")];
  const D=B.decide(thin,{straights:{n:70,roi:.08},parlay2:{n:7,roi:-.11}});
  t("thin edges: straights, not a parlay",D.mode==="straight",D.mode);
  t("bets = top 3 plus lower picks with positive EV",D.bets.map(b=>b.rank).join()==="1,2,3,5",D.bets.map(b=>b.rank));
  t("explains the choice with the math and the record",D.why.length===2&&/cut/.test(D.why[0])&&/Track record/.test(D.why[1]));
  const big=[mk(1,.62,100,"g1"),mk(2,.62,100,"g2")],D2=B.decide(big,{straights:{n:5,roi:0},parlay2:{n:3,roi:-.5}});
  t("big edges: two straights still grow a bankroll faster than their parlay",D2.mode==="straight"&&/grows a bankroll faster/.test(D2.why[0]),D2.why);
  const P2=B.parlay([mk(1,.62,100,"g1"),mk(2,.62,100,"g2")]);t("parlay vs straights uses bankroll growth, not just average return",P2.ev>P2.vsStraights.evStraights&&!P2.vsStraights.parlayBetter);
  const D3=B.decide(big,{straights:{n:40,roi:.05},parlay2:{n:20,roi:-.2}});t("a worse parlay record over 10+ nights keeps it straight",D3.mode==="straight");
  t("no picks: nothing to play",B.decide([],{}).mode==="none")}
console.log(`${pass} passed, ${fail} failed`);process.exit(fail?1:0);
