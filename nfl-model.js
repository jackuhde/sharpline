/* Sharpline NFL projection model. Pure functions, shared by the app and the backtest (scripts/nfl-wf.mjs, weekly walk-forward with a locked holdout).
   Inputs are only what ESPN's free feeds provide (data/nfl/stats.json): box-score lines per game (passing, rushing,
   receiving incl. targets, kicking), final scores, closing spread and total, positions. It does NOT use snap counts,
   air yards, depth of target, pressure rate, offensive-line grades or weather: none of those are in the free feeds.

   For one player, stat and line:
   1. Usage: recency-weighted average over his games this season (most recent counts most; 0.8 decay per game).
   2. Shrink toward the posted line when he has few games (the line is the market's own estimate).
   3. Opponent: how much this defense allows to his position for this stat vs league average, shrunk by games played.
   4. Game script: his team's implied points (from spread and total) vs his team's season average, applied mildly
      to passing and receiving, and to rushing by favorite/underdog. Never applied to the same stat twice.
   5. Distribution: yards are lognormal (skewed, a line sits near the median), small counts are Poisson,
      volume counts (attempts, completions, carries) are normal.
   6. The resulting chance is moved toward 50% by a per-stat factor the backtest measured (k), because the posted
      line already holds most of the information. Without a measured k the default is 0.4.
   Nothing here sees the game being predicted: the backtest passes only earlier games. */
(function(root){
const Phi=z=>{const t=1/(1+.2316419*Math.abs(z)),d=.3989423*Math.exp(-z*z/2),p=d*t*(.3193815+t*(-.3565638+t*(1.781478+t*(-1.821256+t*1.330274))));return z>0?1-p:p};
const poisCdf=(k,l)=>{let s=0,t=Math.exp(-l);for(let i=0;i<=k;i++){s+=t;t*=l/(i+1)}return Math.min(1,s)};
/* stat key -> how to read it from a box row, its distribution, default spread and which adjustments apply */
const STATS={
  pYds:{f:v=>v.pYds,d:"logn",cv:.30,opp:"pass",gs:"pass",lbl:"Passing yards",pos:["QB"]},
  cmp:{f:v=>v.cmp,d:"norm",cv:.20,opp:"pass",gs:"pass",lbl:"Completions",pos:["QB"]},
  att:{f:v=>v.att,d:"norm",cv:.17,gs:"pass",lbl:"Pass attempts",pos:["QB"]},
  pTD:{f:v=>v.pTD,d:"pois",opp:"passTD",gs:"pts",lbl:"Passing TDs",pos:["QB"]},
  int:{f:v=>v.int,d:"pois",lbl:"Interceptions",pos:["QB"]},
  pRYds:{f:v=>v.pYds+v.rYds,d:"logn",cv:.28,opp:"pass",gs:"pass",lbl:"Pass + rush yards",pos:["QB"]},
  car:{f:v=>v.car,d:"norm",cv:.33,gs:"rush",lbl:"Rush attempts",pos:["RB","QB"]},
  rYds:{f:v=>v.rYds,d:"logn",cv:.55,opp:"rush",gs:"rush",lbl:"Rushing yards",pos:["RB","QB","WR"]},
  rLng:{f:v=>v.rLng,d:"logn",cv:.60,lbl:"Longest rush",pos:["RB","QB"]},
  rec:{f:v=>v.rec,d:"pois",opp:"recs",gs:"pass",lbl:"Receptions",pos:["WR","TE","RB"]},
  recYds:{f:v=>v.recYds,d:"logn",cv:.70,opp:"rec",gs:"pass",lbl:"Receiving yards",pos:["WR","TE","RB"]},
  recLng:{f:v=>v.recLng,d:"logn",cv:.60,lbl:"Longest reception",pos:["WR","TE","RB"]},
  rRecYds:{f:v=>v.rYds+v.recYds,d:"logn",cv:.45,opp:"scrim",gs:"rush",lbl:"Rush + rec yards",pos:["RB","WR"]},
  kPts:{f:v=>v.kPts,d:"norm",cv:.45,gs:"pts",lbl:"Kicking points",pos:["K","PK"]},
  fgM:{f:v=>v.fgM,d:"pois",gs:"pts",lbl:"Field goals made",pos:["K","PK"]},
  xpM:{f:v=>v.xpM,d:"pois",gs:"pts",lbl:"Extra points made",pos:["K","PK"]},
  td:{f:v=>v.rTD+v.recTD,d:"pois",opp:"td",gs:"pts",lbl:"Anytime touchdown",pos:["RB","WR","TE","QB"],yn:1}};
/* what a defense "allows" for each opponent key, per position group */
const OPPF={pass:v=>v.pYds,passTD:v=>v.pTD,rush:v=>v.rYds,recs:v=>v.rec,rec:v=>v.recYds,scrim:v=>v.rYds+v.recYds,td:v=>v.rTD+v.recTD};
const grp=p=>/^(QB)$/.test(p)?"QB":/^(RB|FB)$/.test(p)?"RB":/^WR$/.test(p)?"WR":/^TE$/.test(p)?"TE":/^(PK|K)$/.test(p)?"K":"X";

function index(S){const cols=S.cols;const P={},T={},games=S.games||[];
  games.forEach(g=>{const ht=g.h[0],at=g.a[0];
    /* each team's passer that game (most attempts): lets the role-change test spot games played with another QB */
    const ai=cols.indexOf("att")+1,qbOf={};Object.entries(g.p).forEach(([id,r])=>{const t=r[0];if((r[ai]||0)>=10&&(!qbOf[t]||r[ai]>qbOf[t][1]))qbOf[t]=[id,r[ai]]});
    [[ht,at,1,g.h[1],g.a[1]],[at,ht,0,g.a[1],g.h[1]]].forEach(([t,o,home,pf,pa])=>{(T[t]=T[t]||[]).push({gid:g.id,d:g.d,w:g.w,opp:o,home,pf,pa,sp:g.sp!=null?(home?g.sp:-g.sp):null,tot:g.tot,qb:qbOf[t]?qbOf[t][0]:null})});
    const wx=g.ven&&g.ven.in?null:g.wx||null;const tt={};Object.values(g.p).forEach(r=>{tt[r[0]]=(tt[r[0]]||0)+(r[cols.indexOf("tgt")+1]||0)});
    Object.entries(g.p).forEach(([id,r])=>{const v={};cols.forEach((c,i)=>v[c]=r[i+1]||0);const t=r[0],o=t===ht?at:ht;(P[id]=P[id]||[]).push({gid:g.id,d:g.d,w:g.w,t,opp:o,home:t===ht?1:0,v,x:(g.x&&g.x[id])||{},wx,teamTgt:tt[t]||0,qb:qbOf[t]?qbOf[t][0]:null})})});
  Object.values(P).forEach(a=>a.sort((x,y)=>x.d<y.d?-1:1));Object.values(T).forEach(a=>a.sort((x,y)=>x.d<y.d?-1:1));
  /* pressure each defense generated: share of the opposing QB's dropbacks under pressure (PFR via nflverse) */
  const PR={};games.forEach(g=>{Object.entries(g.x||{}).forEach(([id,x])=>{if(x.prs==null)return;const r=g.p[id];if(!r)return;const o=r[0]===g.h[0]?g.a[0]:g.h[0];(PR[o]=PR[o]||[]).push({d:g.d,v:x.prs})})});
  return{S,P,T,PR,pos:id=>grp((S.ath[id]||[])[1]||""),name:id=>(S.ath[id]||[])[0]||"",team:id=>(S.ath[id]||[])[2]||null}}

/* what each defense allowed to each position group, per game, using only games before `before` */
function defense(I,before){const D={},L={};const seen={};
  I.S.games.forEach(g=>{if(before&&g.d>=before)return;const ht=g.h[0],at=g.a[0];
    Object.entries(g.p).forEach(([id,r])=>{const pos=I.pos(id);if(pos==="X")return;const t=r[0],o=t===ht?at:ht;const v={};I.S.cols.forEach((c,i)=>v[c]=r[i+1]||0);
      const k=o+"|"+pos,gk=g.id+"|"+k;const d=D[k]||(D[k]={n:0});if(!seen[gk]){seen[gk]=1;d.n++;(L[pos]=L[pos]||{n:0}).n++}
      Object.entries(OPPF).forEach(([f,fn])=>{d[f]=(d[f]||0)+fn(v);L[pos][f]=(L[pos][f]||0)+fn(v)})})});
  return(team,pos,f)=>{const d=D[team+"|"+pos],l=L[pos];if(!d||!l||!l.n||!l[f])return{x:1,n:0};const ra=(d[f]/d.n)/(l[f]/l.n);const w=d.n/(d.n+6);return{x:Math.max(.85,Math.min(1.15,1+(ra-1)*w)),n:d.n,ra}}}

/* opponent adjusted for who it faced (tested): what a defense allowed to each position vs what those same players
   produced in their other games before the cutoff, shrunk by sample size like defense() */
function defenseAdj(I,before){const tot={};Object.entries(I.P).forEach(([id,a])=>{const pos=I.pos(id);if(pos==="X")return;const g=a.filter(x=>!before||x.d<before);if(g.length<2)return;
    const sum={};Object.entries(OPPF).forEach(([f,fn])=>sum[f]=g.reduce((s,x)=>s+fn(x.v),0));tot[id]={g,sum,pos}});
  const D={};Object.values(tot).forEach(({g,sum,pos})=>g.forEach(x=>{const k=x.opp+"|"+pos,d=D[k]||(D[k]={n:{},a:{},e:{}});d.n[x.gid]=1;
    Object.entries(OPPF).forEach(([f,fn])=>{const y=fn(x.v);d.a[f]=(d.a[f]||0)+y;d.e[f]=(d.e[f]||0)+(sum[f]-y)/(g.length-1)})}));
  return(team,pos,f)=>{const d=D[team+"|"+pos];if(!d||!d.e[f])return{x:1,n:0};const n=Object.keys(d.n).length,ra=d.a[f]/d.e[f],w=n/(n+6);return{x:Math.max(.85,Math.min(1.15,1+(ra-1)*w)),n,ra}}}
function teamAvg(I,team,before){const g=(I.T[team]||[]).filter(x=>!before||x.d<before);return g.length?g.reduce((a,x)=>a+x.pf,0)/g.length:null}

/* the projection itself. ctx: {opp, before (ISO date), line, spread (this player's team, negative = favored), total, home, k} */
function project(I,id,st,ctx,DEF){const M=STATS[st];if(!M)return null;const pos=I.pos(id);
  const F0=Object.assign({},DEFAULT_F,(ctx.use&&ctx.use[st])||{},ctx.f||{});
  const hist=(I.P[id]||[]).filter(x=>!ctx.before||x.d<ctx.before);
  /* games he actually played in this role: for QBs at least 10 attempts, otherwise any recorded touch */
  let used=hist.filter(x=>pos==="QB"?x.v.att>=10||st==="car"||st==="rYds":true);
  /* role (tested, off unless the backtest turned it on): drop games he left early, snap share under half his usual */
  if(F0.drop&&pos!=="QB"&&pos!=="K"){const sn=used.map(x=>x.x&&x.x.snap).filter(v=>v!=null).sort((a,b)=>a-b);if(sn.length>=3){const med=sn[sn.length>>1];const keep=used.filter(x=>!(x.x&&x.x.snap!=null&&x.x.snap<.5*med));if(keep.length>=2)used=keep}}
  if(used.length<2)return{n:used.length,why:"Fewer than 2 games this season"};
  const vals=used.map(x=>M.f(x.v));const dec=F0.decay!=null?F0.decay:.8;
  /* role (tested): games his team played with a different QB than the one expected today count half */
  const qbw=x=>F0.qbchg&&ctx.qb&&x.qb&&x.qb!==ctx.qb&&pos!=="QB"&&pos!=="K"?.5:1;
  const wavg=(f,d)=>{let ws=0,s=0;used.slice().reverse().forEach((x,i)=>{const w=Math.pow(d,i)*qbw(x);ws+=w;s+=w*f(x)});return ws?s/ws:0};
  let m0=wavg(x=>M.f(x.v),dec);
  /* passing volume (tested): completions and yards = projected attempts x a longer-run rate, so the three agree */
  if(F0.vol&&/^(cmp|pYds|pRYds)$/.test(st)){const a=wavg(x=>x.v.att,dec),A=wavg(x=>x.v.att,.95);if(A>0){const rate=wavg(x=>M.f(x.v),.95)/A;m0=a*rate}}
  /* role (tested): his share of his group's work (RB carries, or team targets) in his recent games, compared with the
     players expected to play today (ctx.mates: teammates with a line in this game, known before kickoff). When a usual
     teammate is missing, his share is handed out to those who are playing. */
  if(F0.role&&ctx.mates&&/^(car|rYds|rRecYds|rec|recYds)$/.test(st)&&pos!=="QB"&&pos!=="K"){const rush=/^(car|rYds|rRecYds)$/.test(st)&&pos==="RB";const sh=roleShare(I,id,used,ctx.mates,rush,dec);
    if(sh&&sh.sum>0&&sh.sum<.97){const f=Math.max(.8,Math.min(1.6,1/sh.sum));m0*=f;F0._role=f}}
  /* prior season (tested): his per-game average last season, worth F0.prior games */
  const pr=ctx.prior!==undefined?ctx.prior:I.priors&&I.priors[id]?I.priors[id][st]:null;/* the app sets I.priors from data/nfl/priors.json */
  if(F0.prior&&pr!=null&&isFinite(pr))m0=(Math.min(used.length,8)*m0+F0.prior*pr)/(Math.min(used.length,8)+F0.prior);
  const mean=vals.reduce((a,b)=>a+b,0)/vals.length,sd=Math.sqrt(vals.reduce((a,b)=>a+(b-mean)*(b-mean),0)/Math.max(1,vals.length-1));
  /* blend toward the sportsbook line (F0.blend): off by default since Dec 19 2026. The line is a sportsbook number, not a model
     input; the walk-forward was better without it (dev Brier .24848 to .24839, holdout .24911 to .24880, holdout pick hit
     54.2% to 55.8%). See MODEL_CHANGELOG.md. */
  const neff=Math.min(used.length,8),L=ctx.line,bw=F0.blend!=null?F0.blend:2;
  let m=L!=null&&!M.yn&&bw>0?(neff*m0+bw*L)/(neff+bw):m0;const parts=[`${used.length} games, recent-weighted ${r1(m0)}`];
  if(L!=null&&!M.yn&&bw>0)parts.push(`blended toward the line ${L} for sample size`);
  let fo=1,fg=1;const useOpp=F0.opp!=null?F0.opp:F0.ogs,useGs=F0.gs!=null?F0.gs:F0.ogs;
  if(useOpp&&M.opp&&ctx.opp){const D=(F0.oppAdj&&ctx.DEF2?ctx.DEF2:(DEF||defense(I,ctx.before)))(ctx.opp,pos,M.opp);fo=D.x;if(D.n)parts.push(`opponent allows ${r1((D.ra||1)*100)}% of league average to ${pos}s (${D.n} games, counted ${Math.round((fo-1)*100)}%)`)}
  if(useGs&&M.gs&&ctx.spread!=null&&ctx.total!=null){const imp=ctx.total/2-ctx.spread/2,ta=teamAvg(I,I.team(id),ctx.before);
    if(M.gs==="pts"&&ta)fg=Math.max(.85,Math.min(1.15,1+.6*(imp/ta-1)));
    if(M.gs==="pass"&&ta)fg=Math.max(.92,Math.min(1.08,1+.3*(imp/ta-1)+.006*ctx.spread));
    if(M.gs==="rush")fg=Math.max(.92,Math.min(1.08,1-.008*ctx.spread));
    if(fg!==1)parts.push(`team implied ${r1(imp)} pts${ta?` vs ${r1(ta)} average`:""}, ${fg>1?"+":""}${Math.round((fg-1)*100)}% for game script`)}
  const F=F0;let fs=1,fw=1,fp=1;
  /* role: snap share over his last 2 games vs his average this season (nflverse); a real change in role moves usage */
  if(F.snap&&pos!=="QB"&&pos!=="K"){const sn=used.map(x=>x.x&&x.x.snap).filter(v=>v!=null);if(sn.length>=3){const rec=(sn.at(-1)+sn.at(-2))/2,avg=sn.reduce((a,b)=>a+b,0)/sn.length;
    if(avg>.05&&/^(car|rYds|rRecYds|rec|recYds|td)$/.test(st)){fs=Math.max(.8,Math.min(1.2,Math.pow(rec/avg,.6)));if(Math.abs(fs-1)>=.02)parts.push(`snap share ${Math.round(rec*100)}% lately vs ${Math.round(avg*100)}% average (${fs>1?"+":""}${Math.round((fs-1)*100)}%)`)}}}
  /* targets: recent target share x his team's usual targets x his yards per target, blended with the usage average */
  if(F.tgt&&/^(rec|recYds)$/.test(st)){const tr=used.filter(x=>x.x&&x.x.ts!=null&&x.teamTgt>0);if(tr.length>=3){const w=tr.slice(-4);const ts=w.reduce((a,x)=>a+x.x.ts,0)/w.length;
      const team=(I.T[I.team(id)]||[]).filter(x=>!ctx.before||x.d<ctx.before);const tAvg=tr.reduce((a,x)=>a+x.teamTgt,0)/tr.length;const tg=tr.reduce((a,x)=>a+x.v.tgt,0);
      if(tg>=8){const per=st==="rec"?tr.reduce((a,x)=>a+x.v.rec,0)/tg:tr.reduce((a,x)=>a+x.v.recYds,0)/tg;const est=ts*tAvg*per;m=.5*m+.5*est;parts.push(`target share ${Math.round(ts*100)}% (last ${w.length}) of about ${r1(tAvg)} team targets at ${r1(per)} ${st==="rec"?"catches":"yards"} per target: ${r1(est)}`)}}}
  /* pressure: how often this defense pressured QBs vs league (PFR via nflverse) */
  if(F.prs&&pos==="QB"&&ctx.opp&&/^(pYds|cmp|pRYds|pTD)$/.test(st)&&I.PR){const all=[];Object.values(I.PR).forEach(a=>a.forEach(x=>{if(!ctx.before||x.d<ctx.before)all.push(x.v)}));const mine=(I.PR[ctx.opp]||[]).filter(x=>!ctx.before||x.d<ctx.before).map(x=>x.v);
    if(mine.length>=3&&all.length>20){const lg=all.reduce((a,b)=>a+b,0)/all.length,dv=mine.reduce((a,b)=>a+b,0)/mine.length;const w=mine.length/(mine.length+6);fp=Math.max(.9,Math.min(1.1,1-.6*(dv-lg)*w));if(Math.abs(fp-1)>=.01)parts.push(`opponent pressures ${Math.round(dv*100)}% of dropbacks vs ${Math.round(lg*100)}% league (${fp>1?"+":""}${Math.round((fp-1)*100)}%)`)}}
  /* weather at kickoff, outdoor games only (Open-Meteo): wind and rain cut passing and kicking */
  if(F.wx&&ctx.wx&&/^(pYds|cmp|pRYds|recYds|rec|recLng|kPts|fgM|pTD)$/.test(st)){const w=ctx.wx.wind||0,rn=ctx.wx.rain||0;fw=Math.max(.8,1-.012*Math.max(0,w-12)-(rn>=1?.03:0));if(fw<.995)parts.push(`${w} mph wind${rn>=1?", rain":""} at kickoff (${Math.round((fw-1)*100)}%)`)}
  m=m*fo*fg*fs*fp*fw;
  const cv=sd&&mean?Math.max(.5*(M.cv||.4),Math.min(1.6*(M.cv||.4),(used.length*(sd/mean)+4*(M.cv||.4))/(used.length+4))):(M.cv||.4);
  const cvx=cv*(F0.cvs||1),dist=F0.dist||M.d;
  let pOver=null;
  /* touchdowns: no posted line to anchor to, so the rate is shrunk toward a typical rate for the position
     (about 4 games' weight) and the chance is capped; anytime-TD chances are not backtested */
  const L0=L;const Le=ctx.evalLine!=null?ctx.evalLine:L;
  if(M.yn){const prior={RB:.38,WR:.3,TE:.2,QB:.1}[pos]||.15;const lam=(Math.min(used.length,10)*m+4*prior*fo*fg)/(Math.min(used.length,10)+4);m=lam;pOver=Math.min(.65,1-Math.exp(-Math.max(.01,lam)));parts.push(`touchdown rate shrunk toward a typical ${pos} (${prior}/game)`)}
  else if(Le!=null)pOver=tail(dist,Le,m,cvx,vals,F0.zi);
  const hits=Le!=null&&!M.yn?vals.filter(v=>v>Le).length:null;
  /* the trust factor k pulls the model toward the market. At DraftKings' line the market is 50/50; at your book's number
     the market's view is DraftKings' line carried over with the same shape (median at that line), not 50%. */
  let pM=.5;if(!M.yn&&Le!=null&&L0!=null&&Le!==L0){if(M.d==="pois"){let lo=.01,hi=60;for(let i=0;i<50;i++){const md=(lo+hi)/2;(1-poisCdf(Math.floor(L0),md))<.5?lo=md:hi=md}pM=1-poisCdf(Math.floor(Le),(lo+hi)/2)}
    else if(M.d==="logn"){const s2=Math.log(1+cv*cv);pM=Le<=0?1:1-Phi((Math.log(Le)-Math.log(Math.max(.01,L0)))/Math.sqrt(s2))}else pM=1-Phi((Le-L0)/Math.max(.5,cv*Math.max(m,L0)))}
  const k=ctx.k!=null?ctx.k:.4;let pAdj=pOver==null?null:M.yn?pOver:pM+k*(pOver-pM);
  /* market-anchored blend (only where the backtest chose it): logit(q) = a + logit(market) + b*(logit(model) - logit(market)) */
  if(ctx.cal&&pAdj!=null&&!M.yn){const lg=x=>{x=Math.min(1-1e-4,Math.max(1e-4,x));return Math.log(x/(1-x))};pAdj=1/(1+Math.exp(-(ctx.cal.a+lg(pM)+ctx.cal.b*(lg(pOver)-lg(pM)))))}
  return{n:used.length,m,m0,cv,pOver,p:pAdj,pM,k,parts,hits,last:vals.slice(-5),fo,fg,L:Le,L0,lastIn:hist.length?hist[hist.length-1].d:null}}
/* share of RB carries (rush) or of team targets in his recent games, summed over him and today's expected teammates */
function roleShare(I,id,used,mates,rush,dec){const G=I.G||(I.G=Object.fromEntries(I.S.games.map(g=>[g.id,g])));const ci=I.S.cols.indexOf(rush?"car":"tgt")+1;const set=new Set([id,...mates]);
  let ws=0,sum=0,mine=0;used.slice().reverse().forEach((x,i)=>{const g=G[x.gid];if(!g)return;let tot=0,act=0;Object.entries(g.p).forEach(([pid,r])=>{if(r[0]!==x.t)return;const p=I.pos(pid);if(rush?p!=="RB":(p==="QB"||p==="K"))return;const v=r[ci]||0;tot+=v;if(set.has(pid))act+=v});
    if(tot<=0)return;const w=Math.pow(dec,i);ws+=w;sum+=w*act/tot;mine+=w*((g.p[id]||[])[ci]||0)/tot});
  return ws?{sum:sum/ws,mine:mine/ws}:null}
/* P(stat > line) under each shape the backtest compares. logn/gamma: skewed yards; pois/nb: counts (nb allows more
   spread than Poisson, from his own game-to-game variance); norm: volume counts. zi: extra zeros for low-volume players. */
function tail(dist,Le,m,cv,vals,zi){
  let z=0;if(zi&&(dist==="pois"||dist==="nb")&&vals&&vals.length){const o0=vals.filter(v=>v===0).length/vals.length,p0=Math.exp(-Math.max(.05,m));z=Math.max(0,Math.min(.5,(vals.length*(o0-p0))/(vals.length+6)))}
  const mm=Math.max(.05,m/(1-z));let p;
  if(dist==="pois")p=1-poisCdf(Math.floor(Le),mm);
  else if(dist==="nb"){const n=vals?vals.length:0,mu=vals&&n?vals.reduce((a,b)=>a+b,0)/n:mm,va=n>1?vals.reduce((a,b)=>a+(b-mu)*(b-mu),0)/(n-1):mm;
    const phi=Math.max(1,(n*(mu>0?va/mu:1)+6*1.3)/(n+6));p=phi<=1.02?1-poisCdf(Math.floor(Le),mm):1-nbCdf(Math.floor(Le),mm,mm/(phi-1))}
  else if(dist==="logn"){if(m<=0)return 0;const s2=Math.log(1+cv*cv),mu=Math.log(m)-s2/2;p=Le<=0?1:1-Phi((Math.log(Le)-mu)/Math.sqrt(s2))}
  else if(dist==="gamma"){if(m<=0)return 0;const a=1/(cv*cv),th=m/a;p=Le<=0?1:1-gammaP(a,Le/th)}
  else p=1-Phi((Le-m)/Math.max(.5,cv*m));
  return(1-z)*p}
function lgam(x){const c=[76.18009172947146,-86.50532032941677,24.01409824083091,-1.231739572450155,.1208650973866179e-2,-.5395239384953e-5];let y=x,t=x+5.5;t-=(x+.5)*Math.log(t);let s=1.000000000190015;for(const ci of c)s+=ci/++y;return -t+Math.log(2.5066282746310005*s/x)}
function gammaP(a,x){if(x<=0)return 0;if(x<a+1){let s=1/a,d=s,ap=a;for(let i=0;i<300;i++){ap++;d*=x/ap;s+=d;if(Math.abs(d)<Math.abs(s)*1e-12)break}return s*Math.exp(-x+a*Math.log(x)-lgam(a))}
  let b=x+1-a,c=1e300,d=1/b,h=d;for(let i=1;i<300;i++){const an=-i*(i-a);b+=2;d=an*d+b;if(Math.abs(d)<1e-300)d=1e-300;c=b+an/c;if(Math.abs(c)<1e-300)c=1e-300;d=1/d;const del=d*c;h*=del;if(Math.abs(del-1)<1e-12)break}return 1-Math.exp(-x+a*Math.log(x)-lgam(a))*h}
function nbCdf(k,mean,r){const p=r/(r+mean);let t=Math.pow(p,r),s=t;for(let i=1;i<=k;i++){t*=(i-1+r)/i*(1-p);s+=t}return Math.min(1,s)}
const r1=v=>Math.round(v*10)/10;
/* which new factors are on; the backtest turns each off in turn and keeps only what improves out-of-sample results */
const DEFAULT_F={snap:1,tgt:1,prs:1,wx:1,ogs:1,blend:0};
/* live: chance the bet still wins given what he has so far and the share of the game left */
function liveChance(proj,cur,line,side,fracLeft,st){if(!proj||proj.m==null)return null;const M=STATS[st];const need=line-cur;
  if(need<0)return side==="o"?1:0;const rem=proj.m*Math.max(0,fracLeft);if(fracLeft<=0)return side==="o"?(cur>line?1:0):(cur<line?1:0);
  let pOver;if(M&&M.d==="pois"||(M&&M.yn))pOver=1-poisCdf(Math.floor(need),Math.max(.01,rem));
  else{const sd=Math.max(.5,(proj.cv||.5)*proj.m*Math.sqrt(Math.max(.02,fracLeft)));pOver=1-Phi((need-rem)/sd)}
  return side==="o"?pOver:1-pOver}
const api={DEFAULT_F,STATS,index,defense,defenseAdj,tail,gammaP,nbCdf,project,liveChance,grp,teamAvg,Phi,poisCdf};
root.SLNFLModel=api;if(typeof module!=="undefined")module.exports=api;
})(typeof window!=="undefined"?window:globalThis);
