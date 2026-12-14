/* NFL game model backtest: weekly walk-forward over 2022 to this season (nflverse prior seasons + this season), with the
   same locked holdout as the prop backtest (this season's last 3 completed weeks).
   Candidate team models, each predicting both teams' points from earlier games only:
     points   ratings from points scored and allowed (what scripts/game-model.mjs does now, extended to prior seasons)
     epa      offense and defense EPA per play, pass and rush separately (nflverse team stats), turned into points by a
              regression fitted on earlier games
   and one-at-a-time additions: backup QB starting, rest difference, home field fitted on past seasons (instead of a
   fixed 1.5 points), and wind on totals. Half-life and season carryover are tuned on 2022 to 2024 only.
   Scored with log loss against DraftKings' closing spread, total and moneyline. final = market unless the model term of
   logit(final) = a + b*logit(market) + c*(logit(model) - logit(market)) passes a likelihood-ratio test (p < .005) on the
   walk-forward games before the holdout AND lowers log loss on the holdout. The disagreement guard in the app is unchanged.
   Writes the "game" section of data/nfl/backtest-report.json. */
import fs from "fs";import {fileURLToPath} from "url";import * as L from "./nfl-wf-lib.mjs";
const rd=p=>{try{return JSON.parse(fs.readFileSync(p,"utf8"))}catch(e){return null}};
const Phi=L.Phi,lgt=L.logit,sig=L.expit;
const dec=a=>a>0?1+a/100:1+100/Math.abs(a),devig=(a,b)=>{const pa=1/dec(a),pb=1/dec(b);return pa/(pa+pb)};

export function loadGames(S,H){const G=[];
  for(const [yr,Y] of Object.entries(H.seasons)){Y.games.forEach(g=>{const T=Y.team||{};G.push({id:g.id,yr:+yr,w:g.w,t:g.t,d:g.d,h:g.h[0],a:g.a[0],hs:g.h[1],as:g.a[1],sp:g.sp,tot:g.tot,ml:g.ml,
    wind:g.wx&&g.wx.wind!=null?g.wx.wind:null,rest:g.rest,qh:g.qb&&g.qb[0],qa:g.qb&&g.qb[1],neutral:g.neutral,eh:T[g.id+"|"+g.h[0]]||null,ea:T[g.id+"|"+g.a[0]]||null})})}
  const C=H.current||{},CT=H.currentTeam||{};
  const qbOf=(g,t)=>{let best=null,att=0;Object.entries(g.p||{}).forEach(([id,r])=>{if(r[0]===t&&(S.ath[id]||[])[1]==="QB"&&r[2]>att){att=r[2];best=id}});return best};
  S.games.forEach(g=>{const c=C[g.id]||{};G.push({id:g.id,yr:S.season,w:g.w,t:g.t,d:g.d,h:g.h[0],a:g.a[0],hs:g.h[1],as:g.a[1],sp:g.sp,tot:g.tot,ml:c.ml||[null,null],
    wind:g.ven&&g.ven.in?null:g.wx&&g.wx.wind!=null?g.wx.wind:null,rest:c.rest||null,qh:qbOf(g,g.h[0]),qa:qbOf(g,g.a[0]),neutral:c.neutral||0,eh:CT[g.id+"|"+g.h[0]]||null,ea:CT[g.id+"|"+g.a[0]]||null,cur:1})});
  return G.filter(g=>g.hs!=null&&g.as!=null).sort((x,y)=>x.d<y.d?-1:1)}

/* team form from earlier games: exponentially weighted by games played (half-life hl), last season's games carried at
   weight `carry` (rosters change, so older seasons count less) */
function form(prior,team,yr,hl,carry){let w=0,pf=0,pa=0,op=0,opp=0,or=0,orp=0,dp=0,dpp=0,dr=0,drp=0,n=0;
  for(let i=prior.length-1,k=0;i>=0;i--){const g=prior[i];const home=g.h===team;if(!home&&g.a!==team)continue;const ww=Math.pow(.5,k/hl)*(g.yr===yr?1:Math.pow(carry,yr-g.yr));k++;if(ww<.01)break;
    const me=home?g.eh:g.ea,th=home?g.ea:g.eh;w+=ww;pf+=ww*(home?g.hs:g.as);pa+=ww*(home?g.as:g.hs);n++;
    if(me&&th){op+=ww*me.pe;opp+=ww*me.pp;or+=ww*me.re;orp+=ww*me.rp;dp+=ww*th.pe;dpp+=ww*th.pp;dr+=ww*th.re;drp+=ww*th.rp}}
  if(!w)return null;return{n,pf:pf/w,pa:pa/w,offP:opp?op/opp:0,offR:orp?or/orp:0,defP:dpp?dp/dpp:0,defR:drp?dr/drp:0,pRate:opp+orp?opp/(opp+orp):.58,plays:(opp+orp)/w}}
const usualQB=(prior,team,yr)=>{const c={};prior.forEach(x=>{if(x.yr!==yr)return;const q=x.h===team?x.qh:x.a===team?x.qa:null;if(q)c[q]=(c[q]||0)+1});const e=Object.entries(c).sort((a,b)=>b[1]-a[1])[0];return e&&e[1]>=2?e[0]:null};

/* features for one side (team t at home or away vs opponent o) */
function feats(prior,g,side,cfg){const yr=g.yr,t=side?g.h:g.a,o=side?g.a:g.h;const F=form(prior,t,yr,cfg.hl,cfg.carry),O=form(prior,o,yr,cfg.hl,cfg.carry);if(!F||!O||F.n<3||O.n<3)return null;
  const x=[1];if(cfg.model==="points"){x.push(F.pf,O.pa)}else{x.push(F.offP*F.pRate,F.offR*(1-F.pRate),O.defP*F.pRate,O.defR*(1-F.pRate),F.plays,O.plays)}
  x.push(g.neutral?0:side?(cfg.hfa?1:0):(cfg.hfa?-1:0));
  if(cfg.qb){const u=usualQB(prior,t,yr),q=side?g.qh:g.qa;x.push(u&&q&&q!==u?1:0)}
  if(cfg.rest){const r=g.rest;x.push(r?Math.max(-7,Math.min(7,(side?r[0]-r[1]:r[1]-r[0])))/7:0)}
  if(cfg.wind)x.push(g.wind!=null?Math.max(0,g.wind-10):0);
  return x}
function ridge(X,y,lam){const k=X[0].length,A=Array.from({length:k},()=>new Float64Array(k)),b=new Float64Array(k);X.forEach((x,i)=>{for(let a=0;a<k;a++){b[a]+=x[a]*y[i];for(let c=0;c<k;c++)A[a][c]+=x[a]*x[c]}});
  for(let a=1;a<k;a++)A[a][a]+=lam;const M=A.map((r,i)=>[...r,b[i]]);for(let i=0;i<k;i++){let m=i;for(let r=i+1;r<k;r++)if(Math.abs(M[r][i])>Math.abs(M[m][i]))m=r;[M[i],M[m]]=[M[m],M[i]];if(Math.abs(M[i][i])<1e-12)continue;
    for(let r=0;r<k;r++){if(r===i)continue;const f=M[r][i]/M[i][i];for(let c=i;c<=k;c++)M[r][c]-=f*M[i][c]}}return M.map((r,i)=>Math.abs(r[i])<1e-12?0:r[k]/r[i])}
/* walk-forward by week: features for every game from earlier games; the points regression refit on earlier games */
export function walk(G,cfg,from){const rows=[];const keyW=g=>g.yr*100+(g.t===3?20+g.w:g.w);const weeks=[...new Set(G.map(keyW))].sort((a,b)=>a-b);
  const FX=new Map();const fx=(g,i)=>{if(!FX.has(g)){const prior=G.slice(0,i).filter(x=>x.d<g.d);FX.set(g,{h:feats(prior,g,1,cfg),a:feats(prior,g,0,cfg)})}return FX.get(g)};
  G.forEach((g,i)=>fx(g,i));
  for(const W of weeks){if(W<from)continue;const tr=[],ty=[];G.forEach(g=>{if(keyW(g)>=W)return;const f=FX.get(g);if(f.h&&f.a){tr.push(f.h,f.a);ty.push(g.hs,g.as)}});if(tr.length<200)continue;
    const beta=ridge(tr,ty,cfg.lam||5);const pred=x=>x.reduce((s,v,j)=>s+v*beta[j],0);
    /* uncertainty: residual spread on the earlier games */
    const res=[];G.forEach(g=>{if(keyW(g)>=W)return;const f=FX.get(g);if(f.h&&f.a)res.push([g.hs-g.as-(pred(f.h)-pred(f.a)),g.hs+g.as-(pred(f.h)+pred(f.a))])});const rec=res.slice(-600);
    const sdM=Math.sqrt(rec.reduce((s,r)=>s+r[0]*r[0],0)/rec.length),sdT=Math.sqrt(rec.reduce((s,r)=>s+r[1]*r[1],0)/rec.length);
    G.forEach(g=>{if(keyW(g)!==W)return;const f=FX.get(g);if(!f.h||!f.a)return;const hs=pred(f.h),as=pred(f.a);rows.push({g,W,m:hs-as,t:hs+as,sdM,sdT})})}
  return rows}

const MK={spread:r=>r.g.sp==null||r.g.hs-r.g.as+r.g.sp===0?null:{pm:.5,p:Phi((r.m+r.g.sp)/r.sdM),y:r.g.hs-r.g.as+r.g.sp>0?1:0},
  total:r=>r.g.tot==null||r.g.hs+r.g.as===r.g.tot?null:{pm:.5,p:1-Phi((r.g.tot-r.t)/r.sdT),y:r.g.hs+r.g.as>r.g.tot?1:0},
  ml:r=>!r.g.ml||r.g.ml[0]==null||r.g.ml[1]==null||r.g.hs===r.g.as?null:{pm:devig(r.g.ml[0],r.g.ml[1]),p:Phi(r.m/r.sdM),y:r.g.hs>r.g.as?1:0}};
/* logistic regression with the market as offset-free inputs; returns coefficients and log likelihood */
function lr(X,y){const k=X[0].length;let th=new Array(k).fill(0);if(k>1)th[1]=1;for(let it=0;it<40;it++){const g=new Array(k).fill(0),Hh=Array.from({length:k},()=>new Array(k).fill(0));
  X.forEach((x,i)=>{const p=sig(x.reduce((s,v,j)=>s+v*th[j],0)),w=p*(1-p);for(let a=0;a<k;a++){g[a]+=(y[i]-p)*x[a];for(let b=0;b<k;b++)Hh[a][b]+=w*x[a]*x[b]}});
  for(let a=0;a<k;a++)Hh[a][a]+=1e-6;const st=ridgeSolve(Hh,g);th=th.map((v,j)=>v+st[j]);if(Math.max(...st.map(Math.abs))<1e-9)break}
  const ll=X.reduce((s,x,i)=>s-L.logloss(sig(x.reduce((t,v,j)=>t+v*th[j],0)),y[i]),0);return{th,ll}}
function ridgeSolve(A,b){const n=b.length,M=A.map((r,i)=>[...r,b[i]]);for(let i=0;i<n;i++){let m=i;for(let r=i+1;r<n;r++)if(Math.abs(M[r][i])>Math.abs(M[m][i]))m=r;[M[i],M[m]]=[M[m],M[i]];for(let r=0;r<n;r++){if(r===i)continue;const f=M[r][i]/M[i][i];for(let c=i;c<=n;c++)M[r][c]-=f*M[i][c]}}return M.map((r,i)=>r[n]/r[i])}
/* the blend test on a set of (pm, p, y): LR for the model term c given the market (and its recalibration) */
export function blendTest(S){if(S.length<100)return{n:S.length,c:0,LR:0,p:1};const y=S.map(s=>s.y);const flat=S.every(s=>Math.abs(s.pm-.5)<1e-9);
  const X1=S.map(s=>flat?[1]:[1,lgt(s.pm)]),X2=S.map(s=>flat?[1,lgt(s.p)]:[1,lgt(s.pm),lgt(s.p)-lgt(s.pm)]);const f1=lr(X1,y),f2=lr(X2,y);const LRs=2*(f2.ll-f1.ll);const c=f2.th.at(-1);
  return{n:S.length,a:f2.th[0],b:flat?0:f2.th[1],c,LR:LRs,p:c>0?L.chi2p(Math.max(0,LRs),1):1,f:x=>sig(f2.th.reduce((s,v,j)=>s+v*(flat?[1,lgt(x.p)]:[1,lgt(x.pm),lgt(x.p)-lgt(x.pm)])[j],0))}}

export function run({S,H,log=console.log}){const G=loadGames(S,H);const cur=S.season;
  const cw=[...new Set(G.filter(g=>g.cur&&g.t===2).map(g=>g.w))].sort((a,b)=>a-b);const HOLD=cw.slice(-3);const isHold=g=>g.cur&&g.t===2&&HOLD.includes(g.w);
  const tuneEnd=(cur-2)*100+99;/* tuning on 2022 to 2024: walk-forward from 2023 */
  const score=(rows,mk,f=x=>x.p)=>{const S2=rows.map(r=>({r,...(MK[mk](r)||{})})).filter(x=>x.y!=null);const ll=S2.reduce((s,x)=>s+L.logloss(f(x),x.y),0)/S2.length,llm=S2.reduce((s,x)=>s+L.logloss(x.pm,x.y),0)/S2.length;return{n:S2.length,ll,llm}};
  const err=rows=>rows.length?rows.reduce((s,r)=>s+Math.abs(r.g.hs-r.g.as-r.m)+Math.abs(r.g.hs+r.g.as-r.t),0)/rows.length:9e9;
  /* 1. tune half-life and carryover for each base model on 2023-2024 (walk-forward), never later games */
  const tuned={};for(const model of ["points","epa"]){let best=null;for(const hl of [4,8,16,32])for(const carry of [.3,.6]){const cfg={model,hl,carry,hfa:1,lam:5};
      const rows=walk(G.filter(g=>g.yr<=cur-2),cfg,(cur-3)*100+1);const e=err(rows);if(!best||e<best.e)best={cfg,e}}tuned[model]=best;log(`tuned ${model}: hl ${best.cfg.hl}, carry ${best.cfg.carry}, error ${best.e.toFixed(2)}`)}
  /* 2. every candidate, walk-forward from 2025 week 1 (everything before is history) */
  const from=(cur-1)*100+1;const C=[];
  for(const model of ["points","epa"]){const base=tuned[model].cfg;
    C.push({name:model,cfg:base});C.push({name:model+" + backup QB",cfg:{...base,qb:1}});C.push({name:model+" + rest",cfg:{...base,rest:1}});
    C.push({name:model+" + wind",cfg:{...base,wind:1}});C.push({name:model+" without home field",cfg:{...base,hfa:0}})}
  const res=C.map(c=>{const rows=walk(G,c.cfg,from);const dev=rows.filter(r=>!isHold(r.g)),hold=rows.filter(r=>isHold(r.g));
    const mk={};for(const k of Object.keys(MK)){const d=score(dev,k),h=score(hold,k);
      /* the blend, fitted on the walk-forward games before the holdout */
      const S2=dev.map(r=>MK[k](r)).filter(Boolean);const B=blendTest(S2);const Sh=hold.map(r=>MK[k](r)).filter(Boolean);
      const hF=B.f?Sh.reduce((s,x)=>s+L.logloss(B.f(x),x.y),0)/Sh.length:null;
      mk[k]={dev:{n:d.n,model:d.ll,market:d.llm},hold:{n:h.n,model:h.ll,market:h.llm,final:hF},blend:{n:B.n,c:B.c,LR:B.LR,p:B.p}}}
    return{name:c.name,cfg:c.cfg,err:{dev:err(dev),hold:err(hold)},markets:mk}});
  /* 3. a blend term counts only if it passes (p < .005) and lowers holdout log loss below the market's */
  const pass=[];res.forEach(r=>Object.entries(r.markets).forEach(([k,m])=>{m.pass=m.blend.p<.005&&m.hold.final!=null&&m.hold.final<m.hold.market;if(m.pass)pass.push(r.name+" "+k)}));
  return{seasons:[...new Set(G.map(g=>g.yr))],holdoutWeeks:HOLD,tuned:Object.fromEntries(Object.entries(tuned).map(([k,v])=>[k,{...v.cfg,error:v.e}])),candidates:res,passed:pass,
    decision:pass.length?`a blend term passed for ${pass.join(", ")}`:"no model term passed the likelihood-ratio test and the holdout: final = DraftKings' closing line in every market (unchanged)"}}

if(process.argv[1]===fileURLToPath(import.meta.url)){const S=rd("data/nfl/stats.json"),H=Object.assign(rd("data/nfl/history.json")||{},rd("data/nfl/history-current.json")||{});const T0=Date.now();const R=run({S,H});
  const r4=v=>v==null?null:Math.round(v*1e4)/1e4;const rep=rd("data/nfl/backtest-report.json")||{};
  rep.game={updated:new Date().toISOString(),...R,candidates:R.candidates.map(c=>({name:c.name,cfg:c.cfg,err:{dev:r4(c.err.dev),hold:r4(c.err.hold)},markets:Object.fromEntries(Object.entries(c.markets).map(([k,m])=>[k,{dev:{n:m.dev.n,model:r4(m.dev.model),market:r4(m.dev.market)},hold:{n:m.hold.n,model:r4(m.hold.model),market:r4(m.hold.market),final:r4(m.hold.final)},blend:{n:m.blend.n,c:r4(m.blend.c),LR:r4(m.blend.LR),p:r4(m.blend.p)},pass:m.pass}]))}))};
  fs.writeFileSync("data/nfl/backtest-report.json",JSON.stringify(rep));
  console.log(`done in ${((Date.now()-T0)/1000).toFixed(0)}s`);for(const c of rep.game.candidates)console.log(c.name.padEnd(28),"err",c.err.dev,c.err.hold,Object.entries(c.markets).map(([k,m])=>`${k} dev ${m.dev.model}/${m.dev.market} hold ${m.hold.model}/${m.hold.market} c ${m.blend.c} p ${m.blend.p}${m.pass?" PASS":""}`).join(" | "));console.log(R.decision)}
