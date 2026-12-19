/* Sharpline independent projection engine (NBA player stats), Dec 1 2026.

   ARCHITECTURE RULE: this file never sees a sportsbook line or price. Its only inputs are box scores (minutes and stats
   by player and game), final scores, dates, home/away, starters and who played. buildGames() copies only those fields
   out of the raw history, so the spreads, totals and prop prices stored next to them can't leak in.
   tests/engine.test.js checks this by changing every market number and comparing the output byte for byte.

   For one player in one game the engine produces:
     Model A  history:     projected minutes x per-minute rate (recency-weighted, shrunk toward the league rate for the role)
     Model B  matchup:     A x opponent's allowed rate for the stat x expected pace (from Sharpline's own team ratings)
     Model C  opportunity: minutes re-projected for teammates out of the last game and blowout risk, x the rate
     Model D  boosted:     gradient-boosted stumps on earlier residuals (nonlinear: rest, role change, trends, margin...)
     Model F  ensemble:    weighted geometric blend of A to D; weights chosen on earlier games only (walk-forward)
   Distribution: minutes are uncertain (normal, player-specific spread); given minutes each stat is negative binomial with
   a dispersion fitted out of sample, so counts are discrete, skewed and never negative. Combos use their own fitted
   dispersion on the combined total, which carries the correlation between points, rebounds and assists.
   simulate() runs a Monte Carlo (10,000 draws by default) with shared minutes and a shared game-level factor, for joint
   (parlay) probabilities. */
(function(root){"use strict";
const STATS=["pts","reb","ast","tpm","stl","blk"],COMBOS={pra:["pts","reb","ast"],pr:["pts","reb"],pa:["pts","ast"],ra:["reb","ast"],sb:["stl","blk"]};
const ALL=STATS.concat(Object.keys(COMBOS));
const DK={"Points":"pts","Rebounds":"reb","Assists":"ast","3-Pointers":"tpm","Steals":"stl","Blocks":"blk","Pts+Reb+Ast":"pra","Pts+Reb":"pr","Pts+Ast":"pa","Reb+Ast":"ra","Stl+Blk":"sb"};
const LABEL={pts:"Points",reb:"Rebounds",ast:"Assists",tpm:"3-Pointers",stl:"Steals",blk:"Blocks",pra:"Pts+Reb+Ast",pr:"Pts+Reb",pa:"Pts+Ast",ra:"Reb+Ast",sb:"Stl+Blk"};
const MODELS=["A","B","C","D"];
/* default parameters (version v1); the improve job may publish new versions, see data/engine/models */
const DEFAULTS={hlRate:18,m0:150,hlMin:6,oppK:1500,paceExp:.6,redist:.7,blowB:.025,rounds:60,lr:.08,lam:30,minGames:1,calib:0,minShr:0,minRef:26};/* calib 1: Platt-calibrate the model chance per stat on earlier weeks (scripts/engine/backtest.mjs) */
const GH=[[-2.651961356835233,.0009717812450995],[-1.673551628767471,.05451558281912703],[-.8162878828589647,.4256072526101278],[0,.8102646175568073],[.8162878828589647,.4256072526101278],[1.673551628767471,.05451558281912703],[2.651961356835233,.0009717812450995]].map(([x,w])=>[x*Math.SQRT2,w/Math.sqrt(Math.PI)]);/* Gauss-Hermite for a standard normal */

/* ---------- raw history -> market-free games ---------- */
function buildGames(raw){const out=[];for(const [id,g] of Object.entries(raw.games||raw)){if(!g||!g.pl)continue;
  out.push({id,d:g.d,hid:String(g.hid),aid:String(g.aid),hs:g.hs==null?null:+g.hs,as:g.as==null?null:+g.as,
    pl:g.pl.map(r=>({ath:String(r[0]),name:r[1],team:String(r[2]),played:!!r[3],start:!!r[4],min:+r[5]||0,pts:r[6],reb:r[7],ast:r[8],tpm:r[9],stl:r[10],blk:r[11],to:r[12]}))})}
  return out.sort((a,b)=>a.d<b.d?-1:a.d>b.d?1:a.id<b.id?-1:1)}
const val=(r,s)=>COMBOS[s]?COMBOS[s].reduce((a,k)=>a+(+r[k]||0),0):+r[s]||0;

/* ---------- running state, updated one date at a time ---------- */
function State(P){this.P=Object.assign({},DEFAULTS,P||{});this.pl={};this.tm={};this.lg={min:{s:0,b:0},x:{s:{},b:{}},pts:0,g:0};this.last=null;
  STATS.forEach(k=>{this.lg.x.s[k]=0;this.lg.x.b[k]=0})}
State.prototype.team=function(t){return this.tm[t]||(this.tm[t]={g:[],allow:{min:0},lastG:null})};
State.prototype.add=function(g){/* fold one finished game into the state */
  if(g.hs==null||g.as==null)return;const T={[g.hid]:{f:g.hs,a:g.as,o:g.aid,h:1},[g.aid]:{f:g.as,a:g.hs,o:g.hid,h:0}};
  for(const t of [g.hid,g.aid]){const S=this.team(t);S.g.push({d:g.d,f:T[t].f,a:T[t].a,o:T[t].o,played:g.pl.filter(r=>r.team===t&&r.played).map(r=>r.ath)});S.lastG=g.d}
  this.lg.pts+=g.hs+g.as;this.lg.g++;
  for(const r of g.pl){if(r.team!==g.hid&&r.team!==g.aid)continue;const P=this.pl[r.ath]||(this.pl[r.ath]={name:r.name,g:[]});P.name=r.name;P.team=r.team;
    if(!r.played){P.g.push({d:g.d,dnp:1,team:r.team});continue}
    const row={d:g.d,team:r.team,start:r.start,min:r.min,home:r.team===g.hid};STATS.forEach(k=>row[k]=+r[k]||0);P.g.push(row);
    const role=r.start?"s":"b";this.lg.min[role]+=r.min;STATS.forEach(k=>this.lg.x[role][k]+=row[k]);
    const O=this.team(T[r.team].o).allow;O.min+=r.min;STATS.forEach(k=>O[k]=(O[k]||0)+row[k])}
  this.last=g.d};
State.prototype.lgRate=function(role,k){const m=this.lg.min[role]||1;return this.lg.x[role][k]/m||0};
State.prototype.lgAll=function(k){const m=(this.lg.min.s+this.lg.min.b)||1;return(this.lg.x.s[k]+this.lg.x.b[k])/m||0};
function teamNums(S,t){const T=S.tm[t];if(!T||!T.g.length)return{n:0,f:0,a:0};let f=0,a=0;T.g.forEach(x=>{f+=x.f;a+=x.a});return{n:T.g.length,f:f/T.g.length,a:a/T.g.length}}
const dayDiff=(a,b)=>Math.round((Date.parse(b+"T12:00:00Z")-Date.parse(a+"T12:00:00Z"))/864e5);

/* ---------- one player, one upcoming game ---------- */
State.prototype.project=function(ath,ctx){const P=this.P,Pl=this.pl[ath];if(!Pl)return null;const team=ctx.team||Pl.team,opp=ctx.opp,home=!!ctx.home,d=ctx.d;
  const G=Pl.g.filter(x=>!x.dnp);if(G.length<P.minGames)return null;
  const rec=G.slice().reverse();/* newest first */
  /* minutes: recency-weighted mean and spread */
  let wm=0,ws=0,ws2=0;rec.forEach((x,i)=>{const w=Math.pow(.5,i/P.hlMin);wm+=w*x.min;ws+=w;ws2+=w*x.min*x.min});
  const mMean=wm/ws,mVar=Math.max(0,ws2/ws-mMean*mMean),nEff=Math.min(rec.length,2*P.hlMin);
  const startShare=rec.slice(0,10).filter(x=>x.start).length/Math.min(10,rec.length),role=rec[0].start?"s":"b";
  const sdMin=Math.max(2.5,Math.sqrt((mVar*nEff+(role==="s"?25:36)*3)/(nEff+3)));
  /* rates: recency-weighted, shrunk toward the league rate for the role by m0 minutes */
  const rate={};STATS.forEach(k=>{let x=0,m=0;rec.forEach((g,i)=>{const w=Math.pow(.5,i/P.hlRate);x+=w*g[k];m+=w*g.min});const lr=this.lgRate(role,k);rate[k]=(x+P.m0*lr)/(m+P.m0)});
  /* matchup: what the opponent allows per minute, shrunk to the league; pace from Sharpline's own team scoring numbers */
  const oA=(this.tm[opp]||{}).allow||{min:0},opF={};STATS.forEach(k=>{const lr=this.lgAll(k);opF[k]=lr>0?((oA[k]||0)+P.oppK*lr)/((oA.min||0)*lr+P.oppK*lr):1});
  const lgT=this.lg.g?this.lg.pts/this.lg.g:220,a=teamNums(this,team),b=teamNums(this,opp),sh=n=>n/(n+6);
  const tF=a.n?lgT/2+sh(a.n)*(a.f-lgT/2):lgT/2,tA=a.n?lgT/2+sh(a.n)*(a.a-lgT/2):lgT/2,oF=b.n?lgT/2+sh(b.n)*(b.f-lgT/2):lgT/2,oAg=b.n?lgT/2+sh(b.n)*(b.a-lgT/2):lgT/2;
  const eTotal=(tF+oAg)/2+(oF+tA)/2,eMargin=((tF-tA)-(oF-oAg))/2+(home?1.5:-1.5),pace=Math.pow(eTotal/lgT,P.paceExp);
  /* opportunity: teammates who were rotation players but missed the team's last game, and blowout risk */
  const TS=this.tm[team],lastTeamG=TS&&TS.g.length?TS.g[TS.g.length-1]:null;let missing=0,avail=0;
  if(lastTeamG){for(const [id,Q] of Object.entries(this.pl)){if(Q.team!==team)continue;const qg=Q.g.filter(x=>!x.dnp&&x.team===team).slice(-5);if(qg.length<3)continue;
    const am=qg.reduce((s,x)=>s+x.min,0)/qg.length;if(am<15)continue;if(lastTeamG.played.includes(id)){avail+=am}else if(id!==ath)missing+=am}}
  const outLast=lastTeamG&&!lastTeamG.played.includes(ath),share=avail>0?mMean/avail:0;
  let minC=mMean+P.redist*missing*share*(outLast?0:1);minC*=1-(role==="s"?P.blowB*Math.max(0,Math.abs(eMargin)-6)/4:0);minC=Math.max(1,Math.min(44,minC));
  const rest=TS&&TS.lastG?Math.min(4,dayDiff(TS.lastG,d)):3,mine=rec[0]?dayDiff(rec[0].d,d):9;
  const last5=rec.slice(0,5),r5={};STATS.forEach(k=>{const m=last5.reduce((s,x)=>s+x.min,0);r5[k]=m?last5.reduce((s,x)=>s+x[k],0)/m:rate[k]});
  const seasonMin=G.reduce((s,x)=>s+x.min,0)/G.length;
  const feat={home:home?1:0,rest,b2b:rest<=1?1:0,startLast:rec[0].start?1:0,startShare,minTrend:mMean-seasonMin,missing,outLast:outLast?1:0,
    absMargin:Math.abs(eMargin),eMargin:home?eMargin:-eMargin,eTotal,games:G.length,proj:mMean,sdMin,daysOff:Math.min(mine,15)};
  /* minutes regression to the mean (params.minShr, Dec 19 2026): projected minutes pulled toward minRef. The live log showed
     sub-18-minute players beating their projected minutes by 3.5 and 34+ minute players falling 2.2 short. 0 = off. */
  const mEff=P.minShr?mMean+P.minShr*(P.minRef-mMean):mMean;if(P.minShr)minC=Math.max(1,Math.min(44,minC+P.minShr*(P.minRef-minC)));
  const mu={};STATS.forEach(k=>{const A=mEff*rate[k],B=A*opF[k]*pace,C=minC*rate[k];mu[k]={A,B,C,base:B*minC/mEff,f:{trend:r5[k]/(rate[k]||1e-9),opp:opF[k]}}});
  return{ath,name:Pl.name,team,opp,home,d,games:G.length,lastPlayed:rec[0].d,mMean,minC,sdMin,rate,opF,pace,eTotal,eMargin,missing,outLast,feat,mu}};

/* ---------- Model D: gradient-boosted stumps on log residuals (fit on earlier games only) ---------- */
const FEATS=["home","rest","b2b","startLast","startShare","minTrend","missing","outLast","absMargin","eMargin","eTotal","games","proj","sdMin","daysOff","trend","opp"];
function fx(row,k){const f=row.feat;return k==="trend"?row.mu.f.trend:k==="opp"?row.mu.f.opp:f[k]}
function fitStumps(rows,stat,P){/* Poisson log-link boosting: each stump is a Newton step on the count likelihood, so the mean stays unbiased */
  P=Object.assign({},DEFAULTS,P||{});const n=rows.length;if(n<300)return[];
  const y=rows.map(r=>r.y[stat]),mu0=rows.map(r=>Math.max(.05,r.mu[stat].base)),z=new Float64Array(n),trees=[];
  const cols=FEATS.map(k=>{const v=rows.map(r=>{const x=fx({feat:r.feat,mu:r.mu[stat]},k);return isFinite(x)?x:0});const sv=v.slice().sort((a,b)=>a-b);const qs=[.1,.2,.3,.4,.5,.6,.7,.8,.9].map(q=>sv[Math.floor(q*(n-1))]);return{k,v,qs:[...new Set(qs)]}});
  for(let t=0;t<P.rounds;t++){const g=new Float64Array(n),h=new Float64Array(n);let G=0,H=0;for(let i=0;i<n;i++){const m=mu0[i]*Math.exp(z[i]);g[i]=y[i]-m;h[i]=m;G+=g[i];H+=h[i]}
    let best=null;const lam=P.lam*(H/n);
    for(const c of cols)for(const th of c.qs){let gl=0,hl=0,nl=0;for(let i=0;i<n;i++)if(c.v[i]<=th){gl+=g[i];hl+=h[i];nl++}
      const gr=G-gl,hr=H-hl;if(nl<50||n-nl<50)continue;const gain=gl*gl/(hl+lam)+gr*gr/(hr+lam)-G*G/(H+lam);if(!best||gain>best.gain)best={gain,k:c.k,th,l:gl/(hl+lam)*P.lr,r:gr/(hr+lam)*P.lr,c}}
    if(!best||best.gain<=0)break;trees.push({k:best.k,th:best.th,l:+best.l.toFixed(5),r:+best.r.toFixed(5)});for(let i=0;i<n;i++)z[i]+=best.c.v[i]<=best.th?best.l:best.r}
  return trees}
function applyStumps(trees,pr,stat){let z=0;for(const t of trees||[]){const x=fx({feat:pr.feat,mu:pr.mu[stat]},t.k);z+=(isFinite(x)?x:0)<=t.th?t.l:t.r}return Math.max(-.7,Math.min(.7,z))}

/* ---------- fitted pieces for a cutoff: Model D trees, ensemble weights, dispersions ---------- */
function lgam(x){const c=[76.18009172947146,-86.50532032941677,24.01409824083091,-1.231739572450155,.1208650973866179e-2,-.5395239384953e-5];let y=x,t=x+5.5;t-=(x+.5)*Math.log(t);let s=1.000000000190015;for(const q of c)s+=q/++y;return-t+Math.log(2.5066282746310005*s/x)}
function nbLogPmf(k,mu,kap){mu=Math.max(mu,1e-6);return lgam(k+kap)-lgam(kap)-lgam(k+1)+kap*Math.log(kap/(kap+mu))+k*Math.log(mu/(kap+mu))}
function means(pr,stat,fit){/* per-model means for a stat (combos add their parts) */
  if(COMBOS[stat]){const o={A:0,B:0,C:0,D:0,F:0};COMBOS[stat].forEach(k=>{const m=means(pr,k,fit);MODELS.concat("F").forEach(x=>o[x]+=m[x])});return o}
  const u=pr.mu[stat],D=u.base*Math.exp(applyStumps(fit&&fit.trees&&fit.trees[stat],pr,stat)),o={A:u.A,B:u.B,C:u.C,D};
  const w=(fit&&fit.w&&fit.w[stat])||{A:.1,B:.3,C:.2,D:.4};let z=0,sw=0;MODELS.forEach(m=>{z+=w[m]*Math.log(o[m]+.05);sw+=w[m]});o.F=Math.max(0,Math.exp(z/sw)-.05);return o}
/* dispersion: "nb2" = one shape for everyone (variance mu + mu^2/k); "nb1" = shape grows with the mean (variance (1+1/c) mu),
   which suits points, where a 30-point scorer is not proportionally as erratic as a 4-point one. The data picks per stat. */
const kapOf=(fit,s,mm)=>{const d=fit&&fit.disp&&fit.disp[s];if(d&&d.mode==="nb1")return Math.max(.3,d.c*mm);return(d&&d.k)||(fit&&fit.kap&&fit.kap[s])||10};
function mixLogLik(y,mu,proj,sdMin,disp){let p=0;for(const [z,w] of GH){const m=Math.max(1,proj+sdMin*z),mm=Math.max(1e-6,mu*m/proj);p+=w*Math.exp(nbLogPmf(y,mm,disp.mode==="nb1"?Math.max(.3,disp.c*mm):disp.k))}return Math.log(Math.max(p,1e-300))}
const KGRID=[1.5,2.5,4,6,9,14,22,35,60,100,250],CGRID=[.08,.15,.25,.4,.6,.9,1.4,2.2,3.5];
function fitCut(rows,P){/* rows: earlier player-games {pr-like: feat, mu, y, mMean, sdMin} */
  const fit={trees:{},w:{},kap:{},n:rows.length};
  /* Dec 1 review fix (stacking): the weights used to be fitted on the same games Model D was trained on, so D always looked
     best in-sample and took 100% weight on every stat. Now D is trained on the older 70% of games, the weights are chosen on the
     newer 30% (games D never saw), and D is then refit on everything for use. */
  const ds=[...new Set(rows.map(r=>r.d))].sort(),cutD=ds[Math.floor(ds.length*.7)]||ds[0],older=rows.filter(r=>r.d<cutD),newer=rows.filter(r=>r.d>=cutD);
  const treesOld={};STATS.forEach(s=>{treesOld[s]=fitStumps(older.length>=300?older:rows,s,P)});
  STATS.forEach(s=>{fit.trees[s]=fitStumps(rows,s,P)});
  /* ensemble weights: simplex grid (step 0.1), minimise Poisson deviance on the held-out newer games */
  const grid=[];for(let a=0;a<=10;a++)for(let b=0;a+b<=10;b++)for(let c=0;a+b+c<=10;c++)grid.push({A:a/10,B:b/10,C:c/10,D:(10-a-b-c)/10});
  const WR=newer.length>=200?newer:rows;fit.wRows=WR.length;
  STATS.forEach(s=>{const M=WR.map(r=>{const u=r.mu[s];return{A:Math.log(u.A+.05),B:Math.log(u.B+.05),C:Math.log(u.C+.05),D:Math.log(u.base*Math.exp(applyStumps(treesOld[s],r,s))+.05),y:r.y[s]}});
    let best=null;for(const w of grid){let dev=0;for(const m of M){const mu=Math.max(.05,Math.exp(w.A*m.A+w.B*m.B+w.C*m.C+w.D*m.D)-.05);dev+=mu-m.y*Math.log(mu)}if(!best||dev<best.dev)best={dev,w}}
    fit.w[s]=best?best.w:{A:.1,B:.3,C:.2,D:.4}});
  /* dispersion given minutes uncertainty, per stat and per combo */
  fit.disp={};ALL.forEach(s=>{const R=rows.length>1500?rows.filter((r,i)=>i%Math.ceil(rows.length/1500)===0):rows;let best=null;const mus=R.map(r=>means(r,s,fit).F);
    const tryD=d=>{let ll=0;R.forEach((r,i)=>{ll+=mixLogLik(val(r.y,s),mus[i],r.mMean,r.sdMin,d)});if(!best||ll>best.ll)best={ll,d}};
    KGRID.forEach(k=>tryD({mode:"nb2",k}));CGRID.forEach(c=>tryD({mode:"nb1",c}));fit.disp[s]=best?best.d:{mode:"nb2",k:10};fit.kap[s]=best&&best.d.mode==="nb2"?best.d.k:null});
  /* shared game factor for the Monte Carlo joint: from the correlation of points with rebounds and assists after the means */
  let sxy=0,sxx=0,syy=0;rows.forEach(r=>{const f=means(r,"pts",fit).F,g=means(r,"reb",fit).F+means(r,"ast",fit).F;const a=(r.y.pts-f)/Math.sqrt(f+1),b=(r.y.reb+r.y.ast-g)/Math.sqrt(g+1);sxy+=a*b;sxx+=a*a;syy+=b*b});
  fit.rho=sxx&&syy?+(sxy/Math.sqrt(sxx*syy)).toFixed(3):0;return fit}

/* ---------- distributions ---------- */
function pmf(pr,stat,fit,opt){const mu=opt&&opt.mu!=null?opt.mu:means(pr,stat,fit).F,k0=kapOf(fit,stat,mu),proj=pr.mMean,sd=pr.sdMin;
  const K=Math.ceil(mu*3+12+4*Math.sqrt(mu*(1+mu/k0)));const p=new Float64Array(K+1);
  for(const [z,w] of GH){const m=Math.max(1,proj+sd*z),mm=Math.max(1e-6,mu*m/proj),kap=kapOf(fit,stat,mm),q=mm/(kap+mm);let t=Math.exp(kap*Math.log(kap/(kap+mm)));for(let k=0;k<=K;k++){p[k]+=w*t;t*=(k+kap)/(k+1)*q}}
  let s=0;for(let k=0;k<=K;k++)s+=p[k];for(let k=0;k<=K;k++)p[k]/=s;return Array.from(p)}
function summary(p){let mean=0,v=0,c=0,med=null,p10=null,p90=null;p.forEach((x,k)=>{mean+=k*x});p.forEach((x,k)=>{v+=(k-mean)*(k-mean)*x;c+=x;if(p10==null&&c>=.1)p10=k;if(med==null&&c>=.5)med=k;if(p90==null&&c>=.9)p90=k});return{mean,sd:Math.sqrt(v),median:med,p10,p90}}
function probAt(p,L){/* over, under, push at line L (pushes only on whole numbers) */let o=0,u=0,pu=0;p.forEach((x,k)=>{if(k>L)o+=x;else if(k<L)u+=x;else pu+=x});return{over:o,under:u,push:pu}}
function fairLine(p){/* the half-point line whose over chance is closest to 50% */let best=null;for(let L=.5;L<p.length;L+=1){const o=probAt(p,L).over;if(!best||Math.abs(o-.5)<Math.abs(best.o-.5))best={L,o}}return best?best.L:.5}
const toAm=pr=>{if(!(pr>0&&pr<1))return null;return pr>=.5?Math.round(-100*pr/(1-pr)):Math.round(100*(1-pr)/pr)};
function fairOdds(p,L){const x=probAt(p,L),n=x.over+x.under;return{over:toAm(x.over/n),under:toAm(x.under/n),push:x.push}}

/* ---------- Monte Carlo (joint outcomes for parlays and cross-market checks) ---------- */
function rng(seed){let s=seed>>>0||1;return()=>{s^=s<<13;s>>>=0;s^=s>>17;s^=s<<5;s>>>=0;return s/4294967296}}
function gauss(R){let u=0,v=0;while(u===0)u=R();v=R();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v)}
function gamma(R,k){if(k<1){return gamma(R,k+1)*Math.pow(R(),1/k)}const d=k-1/3,c=1/Math.sqrt(9*d);for(;;){let x,v;do{x=gauss(R);v=1+c*x}while(v<=0);v=v*v*v;const u=R();if(u<1-.0331*x*x*x*x||Math.log(u)<.5*x*x+d*(1-v+Math.log(v)))return d*v}}
function poisson(R,l){if(l<30){let L=Math.exp(-l),k=0,p=1;do{k++;p*=R()}while(p>L);return k-1}return Math.max(0,Math.round(l+Math.sqrt(l)*gauss(R)))}
function simulate(pr,fit,n,seed){n=n||10000;const R=rng(seed||12345),rho=Math.max(0,Math.min(.6,(fit&&fit.rho)||0)),alpha=rho>0?1/Math.max(.01,rho*.15):1e9;
  const mu={};STATS.forEach(s=>mu[s]=means(pr,s,fit).F);const out={};STATS.forEach(s=>out[s]=new Int16Array(n));
  for(let i=0;i<n;i++){const m=Math.max(1,pr.mMean+pr.sdMin*gauss(R)),g=alpha<1e8?gamma(R,alpha)/alpha:1;
    STATS.forEach(s=>{const kap=kapOf(fit,s,mu[s]*m/pr.mMean),k2=alpha<1e8?Math.max(.5,1/Math.max(1e-3,(1+1/kap)/(1+1/alpha)-1)):kap;const lam=mu[s]*m/pr.mMean*(["pts","reb","ast","tpm"].includes(s)?g:1)*gamma(R,k2)/k2;out[s][i]=poisson(R,lam)})}
  return out}
function simVal(S,s,i){return COMBOS[s]?COMBOS[s].reduce((a,k)=>a+S[k][i],0):S[s][i]}
/* joint chance that every leg wins; legs: [{stat, side:"o"|"u", line}], all on the same player's simulation */
function jointProb(S,legs){const n=S.pts.length;let w=0,ok=0;for(let i=0;i<n;i++){let all=true,push=false;for(const l of legs){const v=simVal(S,l.stat,i);if(v===l.line){push=true;break}if(l.side==="o"?v<l.line:v>l.line){all=false;break}}if(push)continue;w++;if(all)ok++}return w?ok/w:null}

/* ---------- confidence ---------- */
function confidence(pr,stat,fit,ctx){const m=means(pr,stat,fit),vals=MODELS.map(k=>Math.log(m[k]+.5)),avg=vals.reduce((a,b)=>a+b,0)/4,dis=Math.sqrt(vals.reduce((a,b)=>a+(b-avg)*(b-avg),0)/4);
  const why=[];let score=1;if(pr.games<5){score-=.4;why.push(`only ${pr.games} games this season`)}else if(pr.games<10){score-=.15;why.push(`${pr.games} games this season`)}
  if(dis>.12){score-=.3;why.push("the four models disagree")}else if(dis>.07){score-=.12;why.push("the models partly disagree")}
  const off=dayDiff(pr.lastPlayed,pr.d);if(off>10){score-=.3;why.push(`no game in ${off} days`)}
  if(pr.sdMin>8){score-=.15;why.push("minutes swing a lot")}if(pr.outLast){score-=.15;why.push("missed his team's last game")}
  if(ctx&&ctx.injury){score-=.4;why.push("on the injury report: "+ctx.injury)}if(ctx&&ctx.injuryUnknown){score-=.15;why.push("injury report unavailable")}
  score=Math.max(0,Math.min(1,score));return{lv:score>=.75?"High":score>=.45?"Medium":"Low",score:+score.toFixed(2),disagree:+dis.toFixed(3),why}}

/* ---------- the full independent line for one player ---------- */
function trimPmf(p){let c=0,n=p.length;for(let k=0;k<p.length;k++){c+=p[k];if(c>=.9995){n=k+1;break}}return p.slice(0,n).map(x=>+x.toFixed(4))}
function lineFor(pr,fit,ctx,stats){const o={};for(const s of stats||ALL){const p=pmf(pr,s,fit),S=summary(p),L=fairLine(p),m=means(pr,s,fit);
  o[s]={mean:+S.mean.toFixed(2),median:S.median,p10:S.p10,p90:S.p90,sd:+S.sd.toFixed(2),fair:L,pOver:+probAt(p,L).over.toFixed(4),odds:fairOdds(p,L),
    models:Object.fromEntries(MODELS.concat("F").map(k=>[k,+m[k].toFixed(2)])),conf:confidence(pr,s,fit,ctx),pmf:trimPmf(p)}}
  return o}

const api={STATS,COMBOS,ALL,DK,LABEL,MODELS,DEFAULTS,FEATS,buildGames,val,State,fitCut,fitStumps,applyStumps,means,pmf,summary,probAt,fairLine,fairOdds,toAm,simulate,jointProb,confidence,lineFor,nbLogPmf,lgam};
root.SLEngine=api;if(typeof module!=="undefined")module.exports=api})(typeof window!=="undefined"?window:globalThis);
