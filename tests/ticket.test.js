// Run: node tests/ticket.test.js   (Tracker tickets: payout, void repricing, hedge, beat-the-close, record context)
const T=require("../ticket.js");let pass=0,fail=0;const t=(n,c,x)=>{c?pass++:(fail++,console.log("FAIL",n,x!==undefined?JSON.stringify(x):""))};
const near=(a,b,e=0.005)=>Math.abs(a-b)<=e;
/* payout */
let P=T.payout({type:"straight",odds:-110,stake:11});t("straight -110: to win 10, returns 21",near(P.toWin,10)&&near(P.returns,21),P);
P=T.payout({type:"straight",odds:250,stake:10});t("straight +250: to win 25",near(P.toWin,25)&&near(P.returns,35),P);
P=T.payout({type:"parlay",odds:264,stake:10,legs:[{odds:-150},{odds:-163}]});t("parlay +264 on $10 to win 26.40",near(P.toWin,26.4)&&near(P.returns,36.4)&&!P.rep,P);
/* void legs reprice on the remaining legs, like settleParlay */
P=T.payout({type:"parlay",odds:600,stake:10,legs:[{odds:-110,res:"W"},{odds:-110,res:"V"},{odds:150}]});
t("one void leg: repriced on the other two",near(P.returns,10*(1+100/110)*2.5)&&P.rep&&P.rep.n===1&&P.rep.word==="void",P);
t("repriced American odds match settleParlay's formula",P.rep.am===Math.round((1.9090909*2.5-1)*100)||P.rep.am===377,P.rep);
P=T.payout({type:"parlay",odds:600,stake:10,sgp:true,legs:[{odds:-110,res:"P"},{odds:-110},{odds:150}]});
t("same-game parlay keeps your odds when a leg pushes",near(P.returns,70)&&P.rep&&P.rep.sgp,P);
P=T.payout({type:"parlay",odds:600,stake:10,legs:[{odds:-110,res:"V"},{odds:-110,res:"P"}]});t("every leg void: stake back",near(P.returns,10)&&P.rep.all,P);
P=T.payout({type:"parlay",odds:600,stake:10,legs:[{odds:null,res:"V"},{odds:null},{odds:-110}]});t("leg missing odds: keeps parlay odds, says so",near(P.returns,70)&&P.rep.noOdds,P);
P=T.payout({type:"parlay",odds:600,stake:10,res:"W",legs:[{odds:-110,res:"V"},{odds:-110,res:"W"}]});t("settled bets use the settled odds (no double reprice)",near(P.returns,70),P);
P=T.payout({type:"straight",odds:-110,stake:10,res:"P"});t("push returns the stake",near(P.returns,10)&&P.toWin===0,P);
/* slip */
let M=T.slipMoney(10,T.amToDec(264),0.31);t("slip: to win, returns, expected = p*returns - stake",near(M.toWin,26.4)&&near(M.returns,36.4)&&near(M.exp,0.31*36.4-10),M);
t("slip: no chance, no expected",T.slipMoney(10,2,null).exp===null);t("slip: no odds, nothing",T.slipMoney(10,null,.5)===null);
/* hedge: equal profit at full hedge, + and - odds */
for(const hAm of [-150,-110,120,250,-400]){const R=69.6,H=T.hedge(R,10,hAm,1);t(`full hedge at ${hAm}: same profit both ways`,near(H.ifLeg,H.ifHedge)&&near(H.ifLeg,H.locked),H)}
let H=T.hedge(69.6,10,-150,1);t("hedge -150: bet 41.76, lock +17.84",near(H.H,41.76)&&near(H.locked,17.84),H);
H=T.hedge(100,10,200,1);t("hedge +200: bet 33.33, lock +56.67",near(H.H,33.333)&&near(H.locked,56.667),H);
H=T.hedge(69.6,10,-150,0);t("no hedge: leg hits +59.60, misses -10",near(H.ifLeg,59.6)&&near(H.ifHedge,-10),H);
H=T.hedge(69.6,10,-150,.5);t("half hedge sits between",H.ifLeg<59.6&&H.ifLeg>17.84&&H.ifHedge>-10&&H.ifHedge<17.84,H);
H=T.hedge(15,10,-900,1);t("hedge can lock a loss when the other side is short",H.locked<0,H);
/* beat the close */
t("-140 vs close -160 on the same line: beat",T.clv({odds:-140,line:4.5,side:"o"},{l:4.5,o:-160,u:120}).beat);
t("-160 vs close -140: not beaten",!T.clv({odds:-160,line:4.5,side:"o"},{l:4.5,o:-140,u:110}).beat);
t("Under uses the under price",T.clv({odds:110,line:4.5,side:"u"},{l:4.5,o:-140,u:100}).beat);
t("same price: matched",T.clv({odds:-110,line:4.5,side:"o"},{l:4.5,o:-110,u:-110}).same);
t("Over 25.5 when it closed 27.5: beat (line moved your way)",T.clv({odds:-120,line:25.5,side:"o"},{l:27.5,o:-112,u:-115}).beat);
t("Under 25.5 when it closed 27.5: not beaten",!T.clv({odds:-120,line:25.5,side:"u"},{l:27.5,o:-112,u:-115}).beat);
t("no odds: no CLV",T.clv({odds:null,line:4.5,side:"o"},{l:4.5,o:-110,u:-110})===null);
/* record context */
const R=T.record([{type:"parlay",odds:264,stake:10,res:"L"},{type:"parlay",odds:300,stake:10,res:"W"},{type:"parlay",odds:500,stake:10,res:"V"},{type:"parlay",odds:500,stake:10,res:null}]);
t("record: W-L-void and profit",R.W===1&&R.L===1&&R.PV===1&&near(R.net,20)&&near(R.staked,20)&&near(R.roi,1),R);
t("hits expected at the odds = sum of 1/decimal over won and lost",near(R.exp,1/3.64+1/4),R);
/* leg needs and header summary */
t("Over 5.5 at 4 needs 2 more",T.need(4,5.5,"o").more===2);t("Under 5.5 at 4 has 1 to spare",T.need(4,5.5,"u").spare===1);
t("Under 5.5 at 6 is broken",T.need(6,5.5,"u").done==="broken");t("Over 5.5 at 6 hit",T.need(6,5.5,"o").done==="hit");t("Over 24 at 22 needs 3 (24 is a push)",T.need(22,24,"o").more===3);
t("summary: 1 of 2 hit · 1 live",T.summary(["won","live"])==="1 of 2 hit · 1 live");
t("summary counts voids apart",T.summary(["won","off","live"])==="1 of 2 hit · 1 live · 1 void");
console.log(`${pass} passed, ${fail} failed`);process.exitCode=fail?1:0;
