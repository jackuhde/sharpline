// Team-strength game model for spreads, totals and moneylines (NBA and NFL), rebuilt Dec 1 2026 after the review.
// Ratings: each team gets an offense and a defense rating in points plus a fitted home edge; a ridge regression on earlier
// games only, weighted toward recent games with half-life HL (in games, league-wide).
// AUDIT (Dec 1): the NBA model used HL = 25 games, about three nights of the league. The last 50 games averaged 219 total
// points against 225.7 for the season, so projected totals ran 5 to 15 points under the market. The prop engine's paceExp
// change is not involved: this model never reads it. There are no injury, rest or lineup inputs; the spread and total
// spreads were fixed numbers. Now HL is chosen on the first half of the walk-forward games only, the spreads are the
// model's own walk-forward residuals, and the market is the prior:
//   spread/total: logit(final) = a + c * logit(model)          (the market's line is a coin flip at -110, so its prior is 50%)
//   moneyline:    logit(final) = a + b * logit(market no-vig) + c * (logit(model) - logit(market))
// fitted on earlier games only; each term must pass a likelihood-ratio test (p < .005), otherwise final = market.
// Report: bias, MAE, log loss and Brier vs the closing line, with 95% intervals, on every game after a burn-in.
// Output: data/<sport>/gamemodel.json. The app shows a large-disagreement warning instead of chances when the model is more
// than 8 points off the total, 5 off the spread or 15 points off the market's win chance.
import fs from "fs";
import * as GR from "./engine/gamerule.mjs";
const sport=process.argv[2];const CFG={nfl:{lam:6,hls:[999,120,60],burn:48},nba:{lam:4,hls:[25,60,120,250,600],burn:120}}[sport];
const LIMITS={total:8,spread:5,win:.15};
let G;if(sport==="nfl"){const S=JSON.parse(fs.readFileSync("data/nfl/stats.json","utf8"));const ab=id=>(S.teams[id]||[id])[0];
  /* each team's starting QB in each game = the QB with the most pass attempts (stats.json p: [team, cmp, att, ...]) */
  const qbOf=(g,tid)=>{let best=null,att=0;Object.entries(g.p||{}).forEach(([id,r])=>{if(String(r[0])===String(tid)&&(S.ath[id]||[])[1]==="QB"&&r[2]>att){att=r[2];best=id}});return best};
  G=S.games.filter(g=>g.h&&g.a&&g.h[1]!=null).map(g=>({id:g.id,d:g.d,h:ab(g.h[0]),a:ab(g.a[0]),hs:+g.h[1],as:+g.a[1],sp:g.sp,tot:g.tot,qh:qbOf(g,g.h[0]),qa:qbOf(g,g.a[0])}))}
else{const N=JSON.parse(fs.readFileSync("data/nba/games.json","utf8"));G=N.games.map(g=>({id:g.id,d:g.d,h:g.h[0],a:g.a[0],hs:g.h[1],as:g.a[1],sp:g.sp,tot:g.tot,mlh:g.mlh,mla:g.mla}))}
G=G.filter(g=>g.hs!=null&&g.as!=null).sort((a,b)=>a.d<b.d?-1:1);
const Phi=x=>{const t=1/(1+.2316419*Math.abs(x)),d=.3989423*Math.exp(-x*x/2),p=d*t*(.3193815+t*(-.3565638+t*(1.781478+t*(-1.821256+t*1.330274))));return x>0?1-p:p};
const lgt=p=>{p=Math.min(.995,Math.max(.005,p));return Math.log(p/(1-p))},sig=z=>1/(1+Math.exp(-z));
const dec=a=>a>0?1+a/100:1+100/Math.abs(a),devig=(a,b)=>{const pa=1/dec(a),pb=1/dec(b);let lo=.5,hi=3,k=1;for(let i=0;i<60;i++){k=(lo+hi)/2;if(Math.pow(pa,k)+Math.pow(pb,k)>1)lo=k;else hi=k}return Math.pow(pa,k)};
function fit(games,hl){const teams=[...new Set(games.flatMap(g=>[g.h,g.a]))],ix=Object.fromEntries(teams.map((t,i)=>[t,i])),T=teams.length,P=2*T+2;
  const A=Array.from({length:P},()=>new Float64Array(P)),b=new Float64Array(P),n=games.length;
  const rows=[];games.forEach((g,k)=>{const w=Math.pow(.5,(n-1-k)/hl);const h=ix[g.h],a=ix[g.a];
    rows.push([w,[[2*T,1],[2*T+1,.5],[h,1],[T+a,-1]],g.hs]);rows.push([w,[[2*T,1],[2*T+1,-.5],[a,1],[T+h,-1]],g.as])});
  rows.forEach(([w,x,y])=>{x.forEach(([i,vi])=>{b[i]+=w*vi*y;x.forEach(([j,vj])=>A[i][j]+=w*vi*vj)})});
  for(let i=0;i<2*T;i++)A[i][i]+=CFG.lam;A[2*T+1][2*T+1]+=1;
  for(let i=0;i<P;i++){let m=i;for(let r=i+1;r<P;r++)if(Math.abs(A[r][i])>Math.abs(A[m][i]))m=r;[A[i],A[m]]=[A[m],A[i]];[b[i],b[m]]=[b[m],b[i]];
    for(let r=0;r<P;r++){if(r===i)continue;const f=A[r][i]/A[i][i];if(!f)continue;for(let c=i;c<P;c++)A[r][c]-=f*A[i][c];b[r]-=f*b[i]}}
  const x=b.map((v,i)=>v/A[i][i]);const R={};teams.forEach((t,i)=>R[t]=[+x[i].toFixed(2),+x[T+i].toFixed(2)]);return{avg:+x[2*T].toFixed(2),hfa:+x[2*T+1].toFixed(2),R,n}}
function predict(M,h,a){const H=M.R[h],A=M.R[a];if(!H||!A)return null;const hs=M.avg+M.hfa/2+H[0]-A[1],as=M.avg-M.hfa/2+A[0]-H[1];return{hs,as,m:hs-as,t:hs+as}}
/* walk-forward predictions for one half-life */
/* NFL quarterback adjustment (Dec 6 2026): a team starting someone other than its usual QB (most starts in earlier games, 2+)
   scores QB.beta points fewer than its rating says. beta is fitted on earlier games only and shrunk toward 0 (8 games' weight);
   it's switched on only if it lowers the walk-forward error of margins and totals (see out.qb). */
const usualQB=(prior,team)=>{const c={},last={};prior.forEach(x=>{const q=x.h===team?x.qh:x.a===team?x.qa:null;if(q){c[q]=(c[q]||0)+1;last[q]=x.d}});
  const e=Object.entries(c).sort((a,b)=>b[1]-a[1]||(last[b[0]]>last[a[0]]?1:-1))[0];return e&&e[1]>=2?e[0]:null};
const QBA={on:sport==="nfl"};
/* NBA missing players (Dec 11 2026). Box scores (data/dvp-games.json) say who played. For each team-game, each regular (3+ of
   the team's last 10 games, 15+ minutes a game) adds his points a game times (how often he played in those 10 games minus
   whether he plays now). Positive = more of the usual scoring sits than the ratings were built on; negative = someone is
   back from an absence. Its effect on the team's own score and on the opponent's (beta) is fitted on earlier games only,
   shrunk toward 0 and used only once 60 earlier games are in, and switched on only if it lowers the walk-forward error of margins and totals on the later half of tested
   games. Live, "plays now" = not Out or Doubtful on ESPN's injury report. GM_INJ=off turns it off (for comparisons). */
const INJA={on:false};let BOX=null;if(sport==="nba"){try{BOX=JSON.parse(fs.readFileSync("data/dvp-games.json","utf8")).games}catch(e){}}
const IK=10,IMIN=15,ILAM=50;
const boxOf=(g,t)=>{const b=BOX&&BOX[g.id];if(!b)return null;const sd=t===g.h?1:0;return new Map(b.p.filter(p=>p[0]===sd).map(p=>[p[1],p]))};
function regulars(before,t){const prev=[];for(let j=before.length-1;j>=0&&prev.length<IK;j--){const x=before[j];if(x.h===t||x.a===t){const pp=boxOf(x,t);if(pp)prev.push(pp)}}
  if(prev.length<5)return[];const agg=new Map();prev.forEach(pp=>pp.forEach((p,id)=>{const a=agg.get(id)||{c:0,v:0,m:0};a.c++;a.v+=p[5];a.m+=p[4];agg.set(id,a)}));
  return[...agg].filter(([id,a])=>a.c>=3&&a.m/a.c>=IMIN).map(([id,a])=>({id,v:+(a.v/a.c).toFixed(1),rate:+(a.c/prev.length).toFixed(2)}))}
const missX=(regs,plays)=>regs.reduce((s,r)=>s+r.v*(r.rate-(plays(r.id)?1:0)),0);
const MXC={};const missOf=(g,prior)=>{if(MXC[g.id])return MXC[g.id];const bh=boxOf(g,g.h),ba=boxOf(g,g.a);
  return MXC[g.id]=bh&&ba?{h:missX(regulars(prior,g.h),id=>bh.has(id)),a:missX(regulars(prior,g.a),id=>ba.has(id))}:{h:0,a:0}};
const injBeta=E=>{let oo=0,oy=0,pp=0,py=0;E.forEach(e=>{[[e.xh,e.xa,e.g.hs-e.raw.hs],[e.xa,e.xh,e.g.as-e.raw.as]].forEach(([o,q,y])=>{oo+=o*o;oy+=o*y;pp+=q*q;py+=q*y})});return{bo:oy/(oo+ILAM),bp:py/(pp+ILAM)}};
function walk(hl,qbOn,injOn){const rows=[];for(let i=CFG.burn;i<G.length;i++){const g=G[i];const prior=G.filter(x=>x.d<g.d);if(prior.length<CFG.burn)continue;let P=predict(fit(prior,hl),g.h,g.a);if(!P)continue;
    let bh=0,ba=0;if(sport==="nfl"){const uh=usualQB(prior,g.h),ua=usualQB(prior,g.a);bh=uh&&g.qh&&g.qh!==uh?1:0;ba=ua&&g.qa&&g.qa!==ua?1:0}
    const raw=P;if(qbOn&&(bh||ba)){const earlier=rows.filter(r=>r.g.d<g.d);let sr=0,nb=0;earlier.forEach(r=>{if(r.bh){sr+=r.g.hs-r.raw.hs;nb++}if(r.ba){sr+=r.g.as-r.raw.as;nb++}});const beta=sr/(nb+8);
      const hs=P.hs+beta*bh,as=P.as+beta*ba;P={hs,as,m:hs-as,t:hs+as}}
    let xh=0,xa=0;if(injOn){const X=missOf(g,prior);xh=X.h;xa=X.a;const Eg=rows.filter(r=>r.g.d<g.d),B=Eg.length>=60?injBeta(Eg):{bo:0,bp:0};const hs=P.hs+B.bo*xh+B.bp*xa,as=P.as+B.bo*xa+B.bp*xh;P={hs,as,m:hs-as,t:hs+as}}
    rows.push({g,P,raw,bh,ba,xh,xa,mar:g.hs-g.as,tot:g.hs+g.as})}return rows}
const mae=a=>a.length?a.reduce((s,v)=>s+Math.abs(v),0)/a.length:null;
/* choose HL on the first half of tested games only */
const cand=CFG.hls.map(hl=>{const r=walk(hl),half=r.slice(0,Math.floor(r.length/2));return{hl,rows:r,score:mae(half.map(x=>x.mar-x.P.m))+mae(half.map(x=>x.tot-x.P.t))}});
const best=cand.reduce((a,b)=>b.score<a.score?b:a);let rows=best.rows;
if(sport==="nfl"){const withQB=walk(best.hl,true),half=r=>r.slice(Math.floor(r.length/2)),err=r=>mae(r.map(x=>x.mar-x.P.m))+mae(r.map(x=>x.tot-x.P.t));
  const before=err(half(rows)),after=err(half(withQB)),nb=withQB.filter(r=>r.bh||r.ba).length;let sr=0,n=0;withQB.forEach(r=>{if(r.bh){sr+=r.g.hs-r.raw.hs;n++}if(r.ba){sr+=r.g.as-r.raw.as;n++}});
  QBA.backupGames=nb;QBA.beta=+(sr/(n+8)).toFixed(2);QBA.errBefore=+before.toFixed(3);QBA.errAfter=+after.toFixed(3);QBA.on=after<before;if(QBA.on)rows=withQB;
  /* each team's usual starter now, for the live adjustment */
  QBA.usual=Object.fromEntries([...new Set(G.flatMap(g=>[g.h,g.a]))].map(t=>[t,usualQB(G,t)]));
  QBA.note=`A team starting someone other than its usual QB scores ${Math.abs(QBA.beta)} points ${QBA.beta<0?"fewer":"more"} than its rating says (fitted on ${n} backup starts, shrunk toward 0). ${QBA.on?"On: it lowered the walk-forward error of margins and totals":"Off: it didn't lower the walk-forward error"} (${QBA.errBefore} to ${QBA.errAfter} on the later half of tested games).`}
if(sport==="nba"&&BOX){const withI=walk(best.hl,false,true),half=r=>r.slice(Math.floor(r.length/2)),eM=r=>mae(r.map(x=>x.mar-x.P.m)),eT=r=>mae(r.map(x=>x.tot-x.P.t));
  const B=injBeta(withI);Object.assign(INJA,{bo:+B.bo.toFixed(4),bp:+B.bp.toFixed(4),k:IK,minMin:IMIN,
    errBefore:{margin:+eM(half(rows)).toFixed(3),total:+eT(half(rows)).toFixed(3)},errAfter:{margin:+eM(half(withI)).toFixed(3),total:+eT(half(withI)).toFixed(3)},tested:half(withI).length});
  INJA.on=process.env.GM_INJ!=="off"&&INJA.errAfter.margin+INJA.errAfter.total<INJA.errBefore.margin+INJA.errBefore.total;if(INJA.on)rows=withI;
  /* each team's regulars now, with names from the prop ledger, for the live adjustment */
  const NM={};try{for(const f of fs.readdirSync("data/engine/picks").sort().slice(-21)){const d=JSON.parse(fs.readFileSync("data/engine/picks/"+f,"utf8"));Object.values(d.games||{}).forEach(x=>(x.picks||[]).forEach(p=>{if(p.ath&&p.name)NM[p.ath]=p.name}))}}catch(e){}
  INJA.teams=Object.fromEntries([...new Set(G.flatMap(g=>[g.h,g.a]))].map(t=>[t,regulars(G,t).map(r=>({...r,name:NM[r.id]||null}))]));
  INJA.note=`Each point a game of a regular's usual scoring that sits changes his team's score by ${INJA.bo} and the opponent's by ${INJA.bp} (fitted on earlier games, shrunk toward 0). ${INJA.on?"On":"Off"}: walk-forward error on the later half of tested games, margin ${INJA.errBefore.margin} to ${INJA.errAfter.margin}, total ${INJA.errBefore.total} to ${INJA.errAfter.total}.`}
/* uncertainty: walk-forward residual spread from earlier games (default until 40 games are in) */
const sdBefore=(i,f,d)=>{const a=rows.slice(0,i).map(f);if(a.length<40)return d;return Math.sqrt(a.reduce((s,v)=>s+v*v,0)/a.length)};
rows.forEach((r,i)=>{r.sdM=sdBefore(i,x=>x.mar-x.P.m,sport==="nfl"?13.5:14);r.sdT=sdBefore(i,x=>x.tot-x.P.t,sport==="nfl"?10:19)});
/* logistic blend with LR tests, fitted on earlier games */
function lr(X,y,th0,lam){const k=th0.length;let th=th0.slice();for(let it=0;it<30;it++){const g=new Array(k).fill(0),H=Array.from({length:k},()=>new Array(k).fill(0));
  X.forEach((x,i)=>{const p=sig(x.reduce((s,v,j)=>s+v*th[j],0)),w=p*(1-p);for(let a=0;a<k;a++){g[a]+=(y[i]-p)*x[a];for(let b=0;b<k;b++)H[a][b]+=w*x[a]*x[b]}});
  for(let a=0;a<k;a++){g[a]-=lam*(th[a]-th0[a]);H[a][a]+=lam}const st=solve(H,g);th=th.map((v,j)=>v+st[j]);if(Math.max(...st.map(Math.abs))<1e-8)break}return th}
function solve(A,b){const n=b.length,M=A.map((r,i)=>[...r,b[i]]);for(let i=0;i<n;i++){let m=i;for(let r=i+1;r<n;r++)if(Math.abs(M[r][i])>Math.abs(M[m][i]))m=r;[M[i],M[m]]=[M[m],M[i]];for(let r=0;r<n;r++){if(r===i)continue;const f=M[r][i]/M[i][i];for(let c=i;c<=n;c++)M[r][c]-=f*M[i][c]}}return M.map((r,i)=>r[n]/r[i])}
const LL=(X,y,th)=>X.reduce((s,x,i)=>{const p=Math.min(1-1e-9,Math.max(1e-9,sig(x.reduce((t,v,j)=>t+v*th[j],0))));return s+(y[i]?Math.log(p):Math.log(1-p))},0);
function fitBlend(S){/* S: [{pm, pModel, y}] */if(S.length<150)return{a:0,b:1,c:0,n:S.length,why:"fewer than 150 earlier games: market as is"};
  const y=S.map(s=>s.y),X1=S.map(s=>[1,lgt(s.pm)]),X2=S.map(s=>[1,lgt(s.pm),lgt(s.pModel)-lgt(s.pm)]),flat=S.every(s=>Math.abs(s.pm-.5)<1e-9);
  const ll0=LL(X1,y,[0,1]),f1=flat?[lr(S.map(()=>[1]),y,[0],2)[0],1]:lr(X1,y,[0,1],2),ll1=LL(X1,y,f1),f2=lr(X2,y,[f1[0],f1[1],0],2),ll2=LL(X2,y,f2);
  const lrCal=2*(ll1-ll0),lrModel=2*(ll2-ll1),calOk=lrCal>=(flat?7.88:10.6),modOk=f2[2]>0&&lrModel>=7.88,info={n:S.length,lrCal:+lrCal.toFixed(2),lrModel:+lrModel.toFixed(2),cRaw:+f2[2].toFixed(3)};
  if(modOk)return{a:+f2[0].toFixed(4),b:+f2[1].toFixed(4),c:+f2[2].toFixed(4),...info};if(calOk)return{a:+f1[0].toFixed(4),b:+f1[1].toFixed(4),c:0,...info,why:"model term not significant; market recalibrated"};
  return{a:0,b:1,c:0,...info,why:"no term is significant: the market as is"}}
const blend=(B,pm,pModel)=>sig((B.a||0)+(B.b??1)*lgt(pm)+(B.c||0)*(lgt(pModel)-lgt(pm)));
/* the three markets, per game: market prior, model chance, outcome */
const MK={spread:r=>r.g.sp==null||r.mar+r.g.sp===0?null:{pm:.5,pModel:Phi((r.P.m+r.g.sp)/r.sdM),y:r.mar+r.g.sp>0?1:0},
  total:r=>r.g.tot==null||r.tot===r.g.tot?null:{pm:.5,pModel:1-Phi((r.g.tot-r.P.t)/r.sdT),y:r.tot>r.g.tot?1:0},
  ml:r=>r.g.mlh==null||r.g.mla==null||r.mar===0?null:{pm:devig(r.g.mlh,r.g.mla),pModel:Phi(r.P.m/r.sdM),y:r.mar>0?1:0}};
const ci=a=>{const n=a.length;if(!n)return{n:0,mean:null,lo:null,hi:null};const m=a.reduce((s,v)=>s+v,0)/n,sd=n>1?Math.sqrt(a.reduce((s,v)=>s+(v-m)**2,0)/(n-1)):0,h=1.96*sd/Math.sqrt(n);return{n,mean:+m.toFixed(4),lo:+(m-h).toFixed(4),hi:+(m+h).toFixed(4)}};
const llOf=(p,y)=>{p=Math.min(1-1e-9,Math.max(1e-9,p));return-(y?Math.log(p):Math.log(1-p))};
const out={sport,qb:sport==="nfl"?QBA:undefined,inj:sport==="nba"&&BOX?INJA:undefined,updated:new Date().toISOString(),method:"walk-forward: ratings, half-life, spreads and the market blend use earlier games only; scored against DraftKings' closing line",
  halfLife:{chosen:best.hl,candidates:cand.map(c=>({hl:c.hl,firstHalfMae:+c.score.toFixed(2)})),note:"chosen on the first half of tested games only"},games:G.length,tested:rows.length,limits:LIMITS,markets:{}};
for(const [mk,f] of Object.entries(MK)){const S=[];rows.forEach(r=>{const s=f(r);if(s)S.push({...s,r})});
  S.forEach((s,i)=>{s.B=fitBlend(S.slice(0,i));s.pf=blend(s.B,s.pm,s.pModel)});
  const sc=(fn)=>({logLoss:S.length?+(S.reduce((t,s)=>t+llOf(fn(s),s.y),0)/S.length).toFixed(4):null,brier:S.length?+(S.reduce((t,s)=>t+(fn(s)-s.y)**2,0)/S.length).toFixed(4):null});
  const B=fitBlend(S);out.markets[mk]={n:S.length,blend:B,trusted:B.c>0,model:sc(s=>s.pModel),final:sc(s=>s.pf),market:sc(s=>s.pm),
    modelMinusMarket:ci(S.map(s=>llOf(s.pModel,s.y)-llOf(s.pm,s.y))),finalMinusMarket:ci(S.map(s=>llOf(s.pf,s.y)-llOf(s.pm,s.y))),
    note:B.c>0?`the model term passed on ${B.n} earlier games (weight ${B.c})`:`the model adds nothing to DraftKings' closing line on ${S.length} games; the final chance is the market's`}}
/* Game Top 10 walk-forward backtest (Dec 5 2026): the live rule (scripts/engine/gamerule.mjs) on every tested night, at
   DraftKings' closing lines; spreads and totals at -110 (the history has no spread or total prices), moneylines at the close.
   Also every game prediction (the model's side in each market). 1 unit flat. */
{const etD=d=>new Date(d).toLocaleDateString("en-CA",{timeZone:"America/New_York"}),nights={};
  rows.forEach(r=>{const g=r.g,L={spH:g.sp??null,tot:g.tot??null,mlh:g.mlh??null,mla:g.mla??null};const C=GR.candidates(g.id,g.h,g.a,r.P,L,r.sdM,r.sdT,LIMITS);
    (nights[etD(g.d)]=nights[etD(g.d)]||[]).push(...C.list.map(c=>({...c,_r:GR.grade(c,g.hs,g.as)})))});
  const top=[],all=[],byM={};Object.keys(nights).sort().forEach(d=>{const cs=nights[d];all.push(...cs.map(c=>c._r));GR.top10(cs).forEach(c=>{const x=cs.find(y=>y.id===c.id)._r;top.push(x);(byM[c.mkt]=byM[c.mkt]||[]).push(x);(byM[c.big?"bigDisagreement":"normal"]=byM[c.big?"bigDisagreement":"normal"]||[]).push(x)})});
  /* tuning: every version of the rule, walk-forward by week (each week uses the version with the most units in earlier weeks,
     compared night by night with the live version); scripts/engine/gamerule-tune.mjs decides */
  {const RF=`data/engine/models/gametop-rule-${sport}.json`;let RR=null;try{RR=JSON.parse(fs.readFileSync(RF,"utf8"))}catch(e){}
    const lv=RR&&RR.versions.find(v=>v.id===RR.current)||{shrink:1,dropBig:false},L=GR.vKey(lv),ds=Object.keys(nights).sort(),wkOf=d=>Math.floor((Date.parse(d+"T12:00:00Z")-Date.parse("2026-01-05T12:00:00Z"))/(7*864e5));
    const pk={};for(const v of GR.VARIANTS){pk[GR.vKey(v)]=ds.flatMap(d=>GR.top10(GR.adjust(nights[d],v)).map(c=>({d,w:wkOf(d),pl:nights[d].find(y=>y.id===c.id)._r.pl,res:nights[d].find(y=>y.id===c.id)._r.res})))}
    const u=a=>a.reduce((s,x)=>s+x.pl,0),weeks=[...new Set(ds.map(wkOf))].sort((a,b)=>a-b),sel=[],chosen={};
    weeks.forEach((W,i)=>{if(i<2)return;let b=L,bu=-1e9;for(const v of GR.VARIANTS){const k=GR.vKey(v),tr=pk[k].filter(x=>x.w<W);if(tr.length<40)continue;if(u(tr)>bu+1e-9){bu=u(tr);b=k}}chosen[W]=b;sel.push(...pk[b].filter(x=>x.w===W))});
    const tw=Object.keys(chosen).map(Number),cur=pk[L].filter(x=>tw.includes(x.w)),days=[...new Set([...sel,...cur].map(x=>x.d))].sort();
    const dd=days.map(d=>u(sel.filter(x=>x.d===d))-u(cur.filter(x=>x.d===d))),n=dd.length,mu=n?dd.reduce((s,x)=>s+x,0)/n:0,sd=n>1?Math.sqrt(dd.reduce((s,x)=>s+(x-mu)**2,0)/(n-1)):0,se=n?sd/Math.sqrt(n):0;
    let best=L,bu=-1e9;for(const v of GR.VARIANTS){const k=GR.vKey(v);if(pk[k].length>=40&&u(pk[k])>bu+1e-9){bu=u(pk[k]);best=k}}
    out.top10Tuning={live:L,variants:Object.fromEntries(GR.VARIANTS.map(v=>[GR.vKey(v),{...v,...GR.summary(pk[GR.vKey(v)])}])),testWeeks:tw,chosenByWeek:chosen,
      walkForward:{selected:GR.summary(sel),live:GR.summary(cur),days:n,dailyDiff:+mu.toFixed(4),se:+se.toFixed(4)},best:{key:best,...GR.VARIANTS.find(v=>GR.vKey(v)===best)}}}
  out.top10Backtest={rule:GR.RULE,nights:Object.keys(nights).length,first:Object.keys(nights).sort()[0]||null,last:Object.keys(nights).sort().at(-1)||null,prices:"spreads and totals at -110; moneylines at DraftKings' close",
    top10:GR.summary(top),byMarket:Object.fromEntries(Object.entries(byM).map(([k,v])=>[k,GR.summary(v)])),allPredictions:GR.summary(all)}}
/* points: bias and error against the closing numbers */
const pts=(f,g)=>{const a=rows.filter(g);return{n:a.length,bias:ci(a.map(f)).mean,mae:a.length?+mae(a.map(f)).toFixed(2):null}};
out.points={totalModel:pts(r=>r.tot-r.P.t,r=>true),totalMarket:pts(r=>r.tot-r.g.tot,r=>r.g.tot!=null),marginModel:pts(r=>r.mar-r.P.m,r=>true),marginMarket:pts(r=>r.mar+r.g.sp,r=>r.g.sp!=null),
  modelVsMarketTotal:pts(r=>r.P.t-r.g.tot,r=>r.g.tot!=null),modelVsMarketMargin:pts(r=>r.P.m+r.g.sp,r=>r.g.sp!=null)};
const M=fit(G,best.hl);const last=rows.at(-1);Object.assign(out,{avg:M.avg,hfa:M.hfa,R:M.R,sdM:+(last?last.sdM:14).toFixed(2),sdT:+(last?last.sdT:19).toFixed(2),hl:best.hl});
{const a=G.filter(g=>g.sp!=null&&g.tot!=null).map(g=>[g.hs-g.as+g.sp,g.hs+g.as-g.tot]);const n=a.length;if(n>2){const mx=a.reduce((q,v)=>q+v[0],0)/n,my=a.reduce((q,v)=>q+v[1],0)/n;let xy=0,xx=0,yy=0;a.forEach(([x,y])=>{xy+=(x-mx)*(y-my);xx+=(x-mx)**2;yy+=(y-my)**2});out.rhoMT=+((xy/Math.sqrt(xx*yy))*n/(n+40)).toFixed(3);out.rhoN=n}}
fs.mkdirSync(`data/${sport}`,{recursive:true});fs.writeFileSync(`data/${sport}/gamemodel.json`,JSON.stringify(out));
console.log(JSON.stringify({sport,hl:out.halfLife,points:out.points,markets:Object.fromEntries(Object.entries(out.markets).map(([k,v])=>[k,{n:v.n,model:v.model,final:v.final,market:v.market,mm:v.modelMinusMarket,blend:v.blend}]))},null,1));
