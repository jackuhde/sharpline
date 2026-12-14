/* Sharpline NFL prop backtest: weekly walk-forward with a locked holdout (replaces the two-half split in nfl-backtest.mjs).

   Rules (all enforced here, checked by tests/nflwf.test.mjs):
   - For week W, everything that is fit (the shrink k, the calibration, which factors are on) uses only weeks before W.
     Scoring starts at week 4.
   - The 3 most recent completed weeks are the holdout: never used to fit k, choose a factor or a calibration. They are
     scored once, with everything frozen at what the earlier weeks chose, and reported on their own. A candidate change
     can only be rejected by the holdout (it must not be worse there), never chosen by it.
   - Inputs: the DraftKings line ESPN recorded before kickoff, box scores from earlier games only, closing spread and
     total (posted before kickoff). Each row keeps the time of its newest input so the leakage test can check it.
   - A factor is kept for a stat only if it lowers out-of-sample error (this season's walk-forward Brier, or projection
     error on 2022 to 2025 from nflverse), survives Benjamini-Hochberg at 10% across every test run, and is not worse on
     the holdout. A stat is trusted only if its picked-side hit rate survives the same correction and its holdout hit
     rate is at least 52.4%. Every other stat gets k = 0, which the app shows as "No lean".
   Writes data/nfl/model.json (what the app reads) and data/nfl/backtest-report.json (everything). */
import fs from "fs";import {fileURLToPath} from "url";import M from "../nfl-model.js";import * as L from "./nfl-wf-lib.mjs";
export const HOLDOUT_WEEKS=3,START_WEEK=4,PICK=.03,BREAKEVEN=.524,FDR=.1;
const rd=p=>{try{return JSON.parse(fs.readFileSync(p,"utf8"))}catch(e){return null}};
const isoMs=d=>Date.parse(String(d).replace(/Z$/,"").length===16?d.replace("Z",":00Z"):d);

/* candidate changes, one at a time against the current model. f = settings handed to nfl-model.js project(). */
export function candidates(st,base){const D=M.STATS[st].d,out=[];const flip=k=>({[k]:base[k]?0:1});
  [.7,.9,1].forEach(v=>out.push({name:"decay "+v,group:"decay",f:{decay:v},prior:1}));
  [0,4].forEach(v=>out.push({name:"line weight "+v,group:"blend",f:{blend:v}}));
  out.push({name:(base.opp??base.ogs)?"no opponent":"opponent",group:"opp",f:{opp:(base.opp??base.ogs)?0:1},prior:1});
  out.push({name:(base.gs??base.ogs)?"no game script":"game script",group:"gs",f:{gs:(base.gs??base.ogs)?0:1},prior:1});
  out.push({name:"opponent adjusted for schedule",group:"oppAdj",f:{opp:1,oppAdj:1},prior:1});
  ["snap","prs","wx"].forEach(k=>out.push({name:(base[k]?"no ":"")+{snap:"snap share",prs:"pressure",wx:"weather"}[k],group:k,f:flip(k)}));
  out.push({name:(base.tgt?"no ":"")+"target share",group:"tgt",f:flip("tgt"),prior:1});
  out.push({name:"drop early exits",group:"drop",f:{drop:1}});
  out.push({name:"QB change",group:"qbchg",f:{qbchg:1},prior:1});
  if(/^(car|rYds|rRecYds|rec|recYds)$/.test(st))out.push({name:"role change (missing teammates)",group:"role",f:{role:1}});
  if(/^(cmp|pYds|pRYds)$/.test(st))out.push({name:"passing volume",group:"vol",f:{vol:1},prior:1});
  out.push({name:"prior season",group:"prior",f:{prior:4},prior:1});
  if(D==="logn")out.push({name:"gamma shape",group:"dist",f:{dist:"gamma"},prior:1});
  if(D==="pois")out.push({name:"negative binomial",group:"dist",f:{dist:"nb"},prior:1},{name:"extra zeros",group:"zi",f:{zi:1},prior:1});
  if(/^(car|cmp|att)$/.test(st))out.push({name:"negative binomial",group:"dist",f:{dist:"nb"},prior:1});
  if(D==="logn"||D==="norm")[.8,1.25].forEach(v=>out.push({name:"spread x"+v,group:"cvs",f:{cvs:v},prior:1}));
  return out}

/* the expected passer per team per game: the QB with a passing-yards line (known before kickoff) */
function expectedQB(S,LNg,g){const q={};Object.entries(LNg.l).forEach(([k,[ln]])=>{const [id,st]=k.split("|");if(st!=="pYds")return;const r=g.p[id];const t=r?r[0]:(S.ath[id]||[])[2];if(t&&(!q[t]||ln>q[t][1]))q[t]=[id,ln]});
  return Object.fromEntries(Object.entries(q).map(([t,v])=>[t,v[0]]))}
/* last season's per-game average per player and stat (nflverse), the "prior season" input */
export function priorMeans(H,year){const out={};const yr=H&&H.seasons&&H.seasons[year];if(!yr)return out;const cols=H.cols;
  yr.games.forEach(g=>Object.entries(g.p).forEach(([id,r])=>{const v={};cols.forEach((c,i)=>v[c]=r[i+1]||0);const o=out[id]||(out[id]={n:0,qn:0,s:{}});o.n++;const qb=v.att>=10;if(qb)o.qn++;
    Object.entries(M.STATS).forEach(([st,S])=>{if(S.yn)return;if(/^(pYds|cmp|att|pTD|int|pRYds)$/.test(st)&&!qb)return;o.s[st]=(o.s[st]||0)+S.f(v)})}));
  const res={};Object.entries(out).forEach(([id,o])=>{res[id]={};Object.entries(o.s).forEach(([st,s])=>{const n=/^(pYds|cmp|att|pTD|int|pRYds)$/.test(st)?o.qn:o.n;if(n>=4)res[id][st]=s/n})});return res}

/* one row per DraftKings line with every candidate's raw chance (k = 1). cfg: stat -> settings of the current model. */
export function buildRows(S,LN,cfg,opt={}){const I=M.index(S),rows=[],prior=opt.prior||{};const want=opt.stats?new Set(opt.stats):null;
  for(const g of S.games){const LG=LN.games[g.id];if(!LG||(opt.weeks&&!opt.weeks.includes(g.w)))continue;
    const DEF=M.defense(I,g.d),DEF2=M.defenseAdj(I,g.d),QB=expectedQB(S,LG,g);const kick=isoMs(g.d);
    /* teammates expected to play: everyone on the team with a rushing or receiving line in this game */
    const MATES={};Object.keys(LG.l).forEach(k=>{const[pid,s2]=k.split("|");if(!/^(car|rYds|rRecYds|rec|recYds|recLng)$/.test(s2))return;const r=g.p[pid];const t=r?r[0]:(S.ath[pid]||[])[2];if(t)(MATES[t]=MATES[t]||new Set()).add(pid)});
    for(const[key,[line,open]]of Object.entries(LG.l)){const[id,st]=key.split("|");if(!M.STATS[st]||M.STATS[st].yn||(want&&!want.has(st)))continue;const r=g.p[id];if(!r)continue;
      const v={};S.cols.forEach((c,i)=>v[c]=r[i+1]||0);const y=M.STATS[st].f(v);if(y===line)continue;
      const home=r[0]===g.h[0],base=cfg[st]||{};
      const ctx={opp:home?g.a[0]:g.h[0],before:g.d,line,spread:g.sp!=null?(home?g.sp:-g.sp):null,total:g.tot??null,wx:g.ven&&g.ven.in?null:g.wx||null,k:1,qb:QB[r[0]]||null,prior:(prior[id]||{})[st],DEF2,mates:[...(MATES[r[0]]||[])].filter(x=>x!==id)};
      const P0=M.project(I,id,st,{...ctx,f:base},DEF);if(!P0||P0.pOver==null)continue;
      const row={g:g.id,w:g.w,st,id,pos:I.pos(id),line,open:open??null,y:y>line?1:0,val:y,kick,lineAt:LG.at?Date.parse(LG.at):null,backfilled:!!LG.final,
        lastIn:P0.lastIn?isoMs(P0.lastIn):null,p:{base:P0.pOver},m:{base:P0.m},spread:ctx.spread};
      for(const c of (opt.cands?opt.cands(st,base):candidates(st,base))){const Q=M.project(I,id,st,{...ctx,f:{...base,...c.f}},DEF);row.p[c.name]=Q&&Q.pOver!=null?Q.pOver:null;row.m[c.name]=Q?Q.m:null}
      if(opt.openAlso&&open!=null&&open!==line){const Q=M.project(I,id,st,{...ctx,line:open,f:opt.openCfg?opt.openCfg[st]||base:base},DEF);row.pOpen=Q&&Q.pOver}
      rows.push(row)}}
  return rows}

/* prior seasons (nflverse): projection error per stat for each candidate, with no lines (none exist for free) */
const POS_STATS={QB:["pYds","cmp","att","pTD","int","car","rYds","pRYds"],RB:["car","rYds","rec","recYds","rRecYds"],WR:["rec","recYds"],TE:["rec","recYds"],K:["kPts","fgM","xpM"]};
export function priorSeasonRows(H,cfg,stats,opt={}){const out=[];const years=Object.keys(H.seasons).map(Number).sort();
  for(const yr of years){const SY={cols:H.cols,ath:H.ath,games:H.seasons[yr].games};const I=M.index(SY);const prior=priorMeans(H,yr-1);
    for(const g of SY.games){if(g.t!==2)continue;const DEF=M.defense(I,g.d),DEF2=M.defenseAdj(I,g.d);
      for(const[id,r]of Object.entries(g.p)){const pos=I.pos(id);const list=(POS_STATS[pos]||[]).filter(s=>stats.includes(s));if(!list.length)continue;
        const hist=(I.P[id]||[]).filter(x=>x.d<g.d).slice(-4);if(hist.length<2)continue;const av=k=>hist.reduce((a,x)=>a+x.v[k],0)/hist.length;
        /* players who would have props: starters and regular contributors only */
        if(pos==="QB"&&av("att")<20)continue;if(pos==="RB"&&av("car")<6&&av("rec")<2)continue;if((pos==="WR"||pos==="TE")&&av("tgt")<3)continue;
        const v={};H.cols.forEach((c,i)=>v[c]=r[i+1]||0);const home=r[0]===g.h[0];
        for(const st of list){const base=cfg[st]||{};const y=M.STATS[st].f(v);
          const ctx={opp:home?g.a[0]:g.h[0],before:g.d,line:null,spread:g.sp!=null?(home?g.sp:-g.sp):null,total:g.tot??null,wx:g.wx&&g.wx.wind!=null?{wind:g.wx.wind,rain:0}:null,k:1,
            qb:g.qb?(home?g.qb[0]:g.qb[1]):null,prior:(prior[id]||{})[st],DEF2};
          const B=M.project(I,id,st,{...ctx,f:base},DEF);if(!B||B.m==null||B.n<2)continue;
          const t=Math.floor(B.m)+.5;const Bt=M.project(I,id,st,{...ctx,evalLine:t,f:base},DEF);
          const row={yr,g:g.id,st,pos,y:y>t?1:0,val:y,t,m:{base:B.m},p:{base:Bt.pOver}};
          for(const c of candidates(st,base).filter(c=>c.prior)){const Q=M.project(I,id,st,{...ctx,evalLine:t,f:{...base,...c.f}},DEF);row.m[c.name]=Q?Q.m:null;row.p[c.name]=Q?Q.pOver:null}
          out.push(row)}}}}
  return out}

/* rows whose newest input (an earlier game, or the line snapshot) is not strictly before kickoff */
export const leakAudit=rows=>rows.filter(r=>r.lastIn==null||!(r.lastIn<r.kick)||(r.lineAt!=null&&!(r.lineAt<r.kick)));
const kFit=key=>tr=>{const k=L.fitK(tr,r=>r.p[key]);return r=>.5+k*(r.p[key]-.5)};
const blendFit=key=>tr=>{if(tr.length<30)return()=>.5;const b=L.fitBlend(tr,r=>r.p[key]);return r=>L.expit(b.a+b.b*L.logit(r.p[key]))};
/* walk-forward predictions for one stat and one candidate (rows with no value for it are dropped from both sides) */
function wf(rows,weeks,dev,key,fit=kFit){const R=rows.filter(r=>r.p[key]!=null);return L.walkForward(R,weeks,dev,fit(key),START_WEEK)}

export function run({S,LN,H,old,log=console.log}){
  const weeks=[...new Set(S.games.filter(g=>LN.games[g.id]).map(g=>g.w))].sort((a,b)=>a-b);
  const HOLD=weeks.slice(-HOLDOUT_WEEKS),DEV=weeks.filter(w=>!HOLD.includes(w));
  const statsAll=Object.keys(M.STATS).filter(s=>!M.STATS[s].yn);
  /* the current model: whatever settings the last accepted model.json holds per stat */
  const cfg0={};statsAll.forEach(st=>cfg0[st]=Object.assign({},(old&&old.use&&old.use[st])||{}));
  const prior=priorMeans(H,S.season-1);
  log(`weeks ${weeks.join(",")}; holdout ${HOLD.join(",")}`);
  const rows=buildRows(S,LN,cfg0,{prior});log(`${rows.length} lines with a projection`);
  const stats=statsAll.filter(st=>rows.some(r=>r.st===st));
  /* leakage audit: every row's newest input is before kickoff, and so is the line snapshot when it has a time */
  const leaks=leakAudit(rows);
  /* lines saved after the game (weeks before tracking started): check they aren't in-game lines. In-game lines would
     sit much closer to the final stat than the opening line; compare with lines saved before kickoff. */
  const drift=grp=>{let c=0,o=0,n=0;rows.filter(r=>r.backfilled===grp&&r.open!=null&&r.open!==r.line).forEach(r=>{c+=Math.abs(r.line-r.val);o+=Math.abs(r.open-r.val);n++});return{n,ratio:o?c/o:null}};
  const audit={rows:rows.length,leaks:leaks.length,backfilledLines:rows.filter(r=>r.backfilled).length,driftBackfilled:drift(true),driftPregame:drift(false)};

  /* 1. prior seasons: projection error for each candidate */
  let prows=[];if(H&&H.seasons){prows=priorSeasonRows(H,cfg0,stats);log(`${prows.length} prior-season player games`)}
  /* 2. every test: this season's walk-forward Brier and the prior seasons' error, one p-value each */
  const tests=[];const perStat={};
  for(const st of stats){const R=rows.filter(r=>r.st===st),PR=prows.filter(r=>r.st===st);const base=cfg0[st];
    const bWF=wf(R,weeks,DEV,"base"),bDev=bWF.filter(x=>DEV.includes(x.r.w)),bHold=bWF.filter(x=>HOLD.includes(x.r.w));
    const idx=new Map(bWF.map(x=>[x.r,x.q]));perStat[st]={baseDev:L.score(bDev,PICK),baseHold:L.score(bHold,PICK),cands:[]};
    for(const c of candidates(st,base)){const cWF=wf(R,weeks,DEV,c.name);const cq=new Map(cWF.map(x=>[x.r,x.q]));
      const dev=R.filter(r=>DEV.includes(r.w)&&r.w>=START_WEEK&&cq.has(r)&&idx.has(r)),hold=R.filter(r=>HOLD.includes(r.w)&&cq.has(r)&&idx.has(r));
      const dd=r=>L.brier(cq.get(r),r.y)-L.brier(idx.get(r),r.y);const td=L.pairedTest(dev,dd),th=L.pairedTest(hold,dd);
      /* projection error on this season's lines too (what decides a change when k is 0 and the Brier can't move) */
      const md=r=>r.m[c.name]==null?null:Math.abs(r.m[c.name]-r.val)-Math.abs(r.m.base-r.val);const R4=R.filter(r=>r.w>=START_WEEK);
      const mdev=L.pairedTest(R4.filter(r=>DEV.includes(r.w)),md),mhold=L.pairedTest(R4.filter(r=>HOLD.includes(r.w)),md);
      /* prior seasons: mean absolute error of the projected mean, and Brier at a line set at the projection */
      let tp=null,tb=null,mae=null;if(c.prior&&PR.length){const ok=PR.filter(r=>r.m[c.name]!=null&&r.p[c.name]!=null);
        tp=L.pairedTest(ok,r=>Math.abs(r.m[c.name]-r.val)-Math.abs(r.m.base-r.val));tb=L.pairedTest(ok,r=>L.brier(r.p[c.name],r.y)-L.brier(r.p.base,r.y));
        mae={n:ok.length,base:ok.reduce((a,r)=>a+Math.abs(r.m.base-r.val),0)/ok.length,cand:ok.reduce((a,r)=>a+Math.abs(r.m[c.name]-r.val),0)/ok.length}}
      /* the strongest of the (up to 3) out-of-sample measures, Bonferroni-adjusted within the candidate */
      const ps=[td.p,mdev.p,tp&&tp.p,tb&&tb.p].filter(p=>p!=null);const p=Math.min(1,Math.min(...ps)*ps.length);
      const T={st,name:c.name,group:c.group,f:c.f,dev:{n:td.n,brierDiff:td.mean,se:td.se,p:td.p,maeDiff:mdev.mean,pMae:mdev.p},hold:{n:th.n,brierDiff:th.mean,maeDiff:mhold.mean},prior:tp?{n:tp.n,maeDiff:tp.mean,p:tp.p,brierDiff:tb.mean,pBrier:tb.p,mae}:null,p};
      tests.push(T);perStat[st].cands.push(T)}}
  /* changes are applied only when a week has completed since the last accepted model (re-testing the same weeks over and
     over would wear out the holdout) */
  const newWeek=!old||!old.holdoutWeeks||!old.holdoutWeeks.length||Math.max(...weeks)>Math.max(...old.holdoutWeeks);
  const pass=L.bh(tests.map(t=>t.p),FDR);tests.forEach((t,i)=>{t.bh=pass[i];
    /* kept only if it survives the correction, does not hurt this season's walk-forward, and holds on the holdout */
    /* when k is 0 the calibrated Brier can't move either way; then the projection's own error decides, on both sides */
    const flat=t.dev.brierDiff===0&&t.hold.brierDiff===0;
    const holds=t.hold.n>0&&(t.hold.brierDiff<0||(flat&&t.hold.maeDiff<0));const devOk=flat?!(t.dev.maeDiff>0):!(t.dev.brierDiff>0);
    t.keep=t.bh&&devOk&&holds&&newWeek;
    t.why=!t.bh?"did not survive the multiple-testing correction":!devOk?"worse on this season's walk-forward":!(t.hold.n>0)?"no holdout lines":!holds?(flat?"projection error not lower on the holdout":t.hold.brierDiff===0?"no better on the holdout":"worse on the holdout"):!newWeek?"passed, waiting for a newly completed week before it can be applied":"kept"});
  /* 3. combine what was kept (best one per group), check the combination still beats the current model */
  const cfg1={};const kept={};
  for(const st of stats){const K={};perStat[st].cands.filter(t=>t.keep).forEach(t=>{const cur=K[t.group];const sc=t.dev.brierDiff+(t.prior?t.prior.brierDiff:0);if(!cur||sc<cur.sc)K[t.group]={...t,sc}});
    kept[st]=Object.values(K);cfg1[st]=Object.assign({},cfg0[st],...kept[st].map(t=>t.f))}
  const changed=stats.filter(st=>kept[st].length);let rows1=rows;
  if(changed.length){const R2=buildRows(S,LN,cfg1,{prior,stats:changed,cands:()=>[]});const m=new Map(R2.map(r=>[r.g+"|"+r.id+"|"+r.st,r.p.base]));
    rows.forEach(r=>{if(changed.includes(r.st))r.p.final=m.get(r.g+"|"+r.id+"|"+r.st)??null})}
  rows.forEach(r=>{if(!changed.includes(r.st))r.p.final=r.p.base});
  for(const st of changed){const R=rows.filter(r=>r.st===st&&r.p.final!=null);const a=wf(R,weeks,DEV,"base"),b=wf(R,weeks,DEV,"final");
    const sd=x=>L.score(x.filter(y=>DEV.includes(y.r.w)),PICK).brier,sh=x=>L.score(x.filter(y=>HOLD.includes(y.r.w)),PICK).brier;
    if(!(sd(b)<=sd(a)&&sh(b)<=sh(a))){log(`${st}: combined changes lost to the current model, keeping it`);kept[st].forEach(t=>t.why="kept alone, but the combination lost to the current model");kept[st]=[];cfg1[st]=cfg0[st];R.forEach(r=>r.p.final=r.p.base)}}

  /* 4. calibration: per-stat shrink k vs a market-anchored blend logit(q) = a + b*logit(p), likelihood-ratio tests */
  const cal={},calTests=[];
  for(const st of stats){const R=rows.filter(r=>r.st===st&&r.p.final!=null),Rd=R.filter(r=>DEV.includes(r.w));const n=Rd.length;
    const k=L.fitK(Rd,r=>r.p.final);const LL0=-n*Math.log(2);
    const LLk=Rd.reduce((s,r)=>s-L.logloss(.5+k*(r.p.final-.5),r.y),0);const B=L.fitBlend(Rd,r=>r.p.final);
    const kW=wf(R,weeks,DEV,"final"),bW=wf(R,weeks,DEV,"final",blendFit);
    const T={st,n,k,LRk:2*(LLk-LL0),pK:L.chi2p(Math.max(0,2*(LLk-LL0)),1),a:B.a,b:B.b,LRb:2*(B.LL-LL0),pB:L.chi2p(Math.max(0,2*(B.LL-LL0)),2),
      wfDevK:L.score(kW.filter(x=>DEV.includes(x.r.w)),PICK).brier,wfDevB:L.score(bW.filter(x=>DEV.includes(x.r.w)),PICK).brier,
      holdK:L.score(kW.filter(x=>HOLD.includes(x.r.w)),PICK).brier,holdB:L.score(bW.filter(x=>HOLD.includes(x.r.w)),PICK).brier,kW,bW};
    cal[st]=T;calTests.push(T)}
  const bPass=L.bh(calTests.map(t=>t.pB),FDR);calTests.forEach((t,i)=>{/* the blend must keep the model's direction (b > 0): a negative b just bets against the model */
    t.useBlend=bPass[i]&&t.b>0&&t.wfDevB<t.wfDevK&&t.holdB<t.holdK})

  /* 5. trusted stats: the picked side's hit rate (walk-forward, before the holdout) beats 50% after the correction,
     and the holdout hit rate is at least 52.4% */
  const out={};const edgeP=[];
  for(const st of stats){const C=cal[st],P=C.useBlend?C.bW:C.kW;const dev=L.score(P.filter(x=>DEV.includes(x.r.w)),PICK),hold=L.score(P.filter(x=>HOLD.includes(x.r.w)),PICK);
    const base=perStat[st];const pEdge=dev.picks?L.binomP(dev.hits,dev.picks,.5):1;edgeP.push(pEdge);
    out[st]={dev,hold,pEdge,old:{dev:base.baseDev,hold:base.baseHold}}}
  const ePass=L.bh(edgeP,FDR);stats.forEach((st,i)=>{const o=out[st];o.bh=ePass[i];
    /* one hot week can't carry a stat: the hit rate with its best week removed must still clear 52.4% */
    const wk=Object.values(o.dev.byWeek||{}).filter(v=>v.picks);const best=wk.reduce((b,v)=>!b||v.hit*v.picks-v.picks/2>b.hit*b.picks-b.picks/2?v:b,null);
    o.withoutBest=best&&o.dev.picks>best.picks?(o.dev.hits-best.hit*best.picks)/(o.dev.picks-best.picks):null;
    o.trusted=ePass[i]&&o.hold.picks>=20&&o.hold.hit>=BREAKEVEN&&o.withoutBest!=null&&o.withoutBest>=BREAKEVEN;
    o.why=!o.dev.picks?"the model never leaned far enough to pick":!ePass[i]?"hit rate did not survive the correction":o.hold.picks<20?"under 20 holdout picks":o.hold.hit<BREAKEVEN?`holdout hit rate ${(o.hold.hit*100).toFixed(1)}% is under 52.4%`:!(o.withoutBest>=BREAKEVEN)?"under 52.4% without its best week":"trusted"});
  /* 6. a trusted stat that has gone cold (rolling last 4 weeks under 50% on 40+ picks) is untrusted until it recovers */
  const last4=weeks.slice(-4);const prevUn=(old&&old.untrusted)||{};const untrusted={};
  stats.forEach(st=>{const C=cal[st],P=(C.useBlend?C.bW:C.kW).filter(x=>last4.includes(x.r.w));const s=L.score(P,PICK);out[st].last4=s;
    const cold=s.picks>=40&&s.hit<.5,recovered=s.picks>=40&&s.hit>=BREAKEVEN;
    if(out[st].trusted&&(cold||(prevUn[st]&&!recovered))){untrusted[st]={since:prevUn[st]?prevUn[st].since:new Date().toISOString().slice(0,10),last4:{picks:s.picks,hit:s.hit}};out[st].trusted=false;out[st].why=`cold: last 4 weeks ${s.picks?(s.hit*100).toFixed(1):"-"}% on ${s.picks} picks`}});

  /* closing-line value: on lines that moved, did the model's side at the opening line match where the line went? */
  const clv=clvCheck(S,LN,cfg1,prior,stats);
  /* carries: why the old model's picks hit 37% */
  const carDiag=diagnose(rows.filter(r=>r.st==="car"));
  /* projection accuracy on prior seasons, per stat and position (current model) */
  const priorAcc={};prows.forEach(r=>{const k=r.st+"|"+r.pos,a=priorAcc[k]||(priorAcc[k]={st:r.st,pos:r.pos,n:0,ae:0,bias:0,mean:0});a.n++;a.ae+=Math.abs(r.m.base-r.val);a.bias+=r.m.base-r.val;a.mean+=r.val});
  Object.values(priorAcc).forEach(a=>{a.mae=a.ae/a.n;a.bias/=a.n;a.mean/=a.n;delete a.ae});
  return{newWeek,weeks,HOLD,DEV,rows,stats,cfg0,cfg1,kept,tests,perStat,cal,out,untrusted,audit,clv,carDiag,priorAcc,nPrior:prows.length}}

/* the strict version turns game script off: the closing spread and total may hold news the opening prop line didn't */
function clvCheck(S,LN,cfg,prior,stats){const strict={};stats.forEach(st=>strict[st]={...cfg[st],gs:0});return{withScript:clvOne(S,LN,cfg,prior,stats),strict:clvOne(S,LN,strict,prior,stats)}}
function clvOne(S,LN,cfg,prior,stats){const R=buildRows(S,LN,cfg,{prior,stats,cands:()=>[],openAlso:true,openCfg:cfg}).filter(r=>r.pOpen!=null&&r.open!=null&&r.open!==r.line);
  /* balanced over moves up and moves down, so a model that simply leans one way (or a distribution's shape) scores 50% */
  const by={};R.forEach(r=>{if(Math.abs(r.pOpen-.5)<.005)return;const side=r.pOpen>.5?1:0,up=r.line>r.open?1:0;const b=by[r.st]||(by[r.st]={n:0,agree:0,up:0,upOver:0,down:0,downUnder:0});
    b.n++;if(side===up)b.agree++;if(up){b.up++;if(side)b.upOver++}else{b.down++;if(!side)b.downUnder++}});
  const tot={n:0,agree:0,up:0,upOver:0,down:0,downUnder:0};Object.values(by).forEach(b=>Object.keys(tot).forEach(k=>tot[k]+=b[k]));
  Object.values(by).concat([tot]).forEach(b=>{b.rate=b.n?b.agree/b.n:null;b.balanced=b.up&&b.down?(b.upOver/b.up+b.downUnder/b.down)/2:null;
    /* 2x2 test: is the model's side at the opening line independent of where the line went? */
    const a=b.upOver,c=b.up-b.upOver,d=b.down-b.downUnder,e=b.downUnder,n=b.n,den=(a+c)*(d+e)*(a+d)*(c+e);const x2=den?n*(a*e-c*d)**2/den:0;b.p=(a*e-c*d)>0?L.chi2p(x2,1)/2:1;[b.lo,b.hi]=L.wilson(b.agree,b.n)});
  return{byStat:by,total:tot}}
function diagnose(R){if(!R.length)return null;const avg=f=>R.reduce((a,r)=>a+f(r),0)/R.length;const grp=f=>{const o={};R.forEach(r=>{const k=f(r);(o[k]=o[k]||[]).push(r)});
    return Object.fromEntries(Object.entries(o).map(([k,a])=>[k,{n:a.length,projMinusActual:a.reduce((s,r)=>s+r.m.base-r.val,0)/a.length,lineMinusActual:a.reduce((s,r)=>s+r.line-r.val,0)/a.length,overRate:a.filter(r=>r.y).length/a.length,modelOver:a.filter(r=>r.p.base>.5).length/a.length}]))};
  return{n:R.length,projMinusActual:avg(r=>r.m.base-r.val),lineMinusActual:avg(r=>r.line-r.val),projMinusLine:avg(r=>r.m.base-r.line),overRate:avg(r=>r.y),
    byPos:grp(r=>r.pos),byScript:grp(r=>r.spread==null?"unknown":r.spread<=-3?"favored by 3+":r.spread>=3?"underdog by 3+":"close")}}

/* ----- main: write model.json and the report ----- */
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const S=rd("data/nfl/stats.json"),LN=rd("data/nfl/lines.json"),H=Object.assign(rd("data/nfl/history.json")||{},rd("data/nfl/history-current.json")||{}),old=rd("data/nfl/model.json");
  const T0=Date.now();const R=run({S,LN,H,old});
  const r4=v=>v==null?null:Math.round(v*1e4)/1e4;const slim=s=>s&&s.n?{n:s.n,brier:r4(s.brier),logloss:r4(s.logloss),picks:s.picks,hit:r4(s.hit),hitLo:r4(s.hitLo),hitHi:r4(s.hitHi)}:{n:0};
  const k={},use={},byStat={},calib={};
  for(const st of R.stats){const C=R.cal[st],o=R.out[st];
    /* production k: fit on the weeks before the holdout only; untrusted stats get 0 ("No lean") */
    k[st]=o.trusted?Math.round(C.k*100)/100:0;use[st]=R.cfg1[st];if(o.trusted&&C.useBlend)calib[st]={a:r4(C.a),b:r4(C.b)};
    const all=R.rows.filter(r=>r.st===st);
    byStat[st]={n:all.length,overRate:r4(all.filter(r=>r.y).length/all.length),brier:r4(o.dev.brier),brier50:.25,logloss:r4(o.dev.logloss),picks:o.dev.picks,hit:r4(o.dev.hit),hitLo:r4(o.dev.hitLo),hitHi:r4(o.dev.hitHi),
      holdout:slim(o.hold),trusted:o.trusted,why:o.why,k:k[st],kFit:r4(C.k)}}
  const ver=((old&&old.version)||1)+(JSON.stringify(use)!==JSON.stringify(old&&old.use)||JSON.stringify(Object.keys(byStat).filter(s=>byStat[s].trusted))!==JSON.stringify(Object.keys((old&&old.byStat)||{}).filter(s=>old.byStat[s].trusted))?1:0);
  const allDev=R.stats.flatMap(st=>{const C=R.cal[st];return(C.useBlend?C.bW:C.kW).filter(x=>R.DEV.includes(x.r.w)).map(x=>({...x,q:R.out[st].trusted?x.q:.5}))});
  const bands=[];for(const[lo,hi]of[[0,.02],[.02,.04],[.04,.06],[.06,.1],[.1,1]]){const P=allDev.filter(x=>{const e=Math.abs(x.q-.5);return e>=lo&&e<hi&&e>0});if(!P.length)continue;const h=P.filter(x=>(x.q>.5)===(x.r.y===1)).length;bands.push({lo,hi,n:P.length,hit:r4(h/P.length),pred:r4(P.reduce((a,x)=>a+Math.max(x.q,1-x.q),0)/P.length)})}
  const model={updated:new Date().toISOString(),version:ver,method:"weekly walk-forward from week 4, last 3 weeks held out, Benjamini-Hochberg 10%",lines:R.rows.length,weeks:R.weeks.length,holdoutWeeks:R.HOLD,
    k,calib,byStat,bands,use,untrusted:R.untrusted,trusted:R.stats.filter(st=>byStat[st].trusted)};
  const report={updated:model.updated,version:ver,newWeek:R.newWeek,weeks:R.weeks,holdoutWeeks:R.HOLD,devWeeks:R.DEV,startWeek:START_WEEK,rules:{pickEdge:PICK,breakeven:BREAKEVEN,fdr:FDR,holdoutWeeks:HOLDOUT_WEEKS},
    audit:R.audit,priorSeasonRows:R.nPrior,
    stats:Object.fromEntries(R.stats.map(st=>{const o=R.out[st],C=R.cal[st];return[st,{trusted:o.trusted,withoutBestWeek:r4(o.withoutBest),trustedBefore:!!(old&&old.byStat&&old.byStat[st]&&old.byStat[st].picks>=100&&old.byStat[st].hit>=.54),why:o.why,pEdge:r4(o.pEdge),
      old:{dev:slim(o.old.dev),holdout:slim(o.old.hold)},new:{dev:slim(o.dev),holdout:slim(o.hold),last4:slim(o.last4)},calibration:o.dev.calibration&&o.dev.calibration.map(c=>({...c,pred:r4(c.pred),actual:r4(c.actual)})),
      byWeek:Object.fromEntries(Object.entries({...o.dev.byWeek||{},...o.hold.byWeek||{}}).map(([w,v])=>[w,{n:v.n,brier:r4(v.brier),picks:v.picks,hit:r4(v.hit)}])),
      kept:R.kept[st].map(t=>t.name),calibrationModel:{k:r4(C.k),pK:r4(C.pK),blend:{a:r4(C.a),b:r4(C.b),LR:r4(C.LRb),p:r4(C.pB)},wfBrierK:r4(C.wfDevK),wfBrierBlend:r4(C.wfDevB),holdBrierK:r4(C.holdK),holdBrierBlend:r4(C.holdB),used:C.useBlend?"blend":"k"}}]})),
    tests:R.tests.map(t=>({st:t.st,name:t.name,dev:{n:t.dev.n,brierDiff:r4(t.dev.brierDiff),p:r4(t.dev.p)},holdout:{n:t.hold.n,brierDiff:r4(t.hold.brierDiff)},prior:t.prior&&{n:t.prior.n,maeDiff:r4(t.prior.maeDiff),p:r4(t.prior.p),brierDiff:r4(t.prior.brierDiff),pBrier:r4(t.prior.pBrier)},p:r4(t.p),bh:t.bh,keep:t.keep,why:t.why})),
    clv:R.clv,carries:R.carDiag,priorSeasonAccuracy:Object.values(R.priorAcc).map(a=>({...a,mae:r4(a.mae),bias:r4(a.bias),mean:r4(a.mean)}))};
  /* last season's per-game averages for the stats that now use them (the app reads this file) */
  const pStats=R.stats.filter(st=>use[st]&&use[st].prior);const PM=priorMeans(H,S.season-1);const inSeason=new Set([...Object.keys(S.ath)]);
  const pri={season:S.season-1,stats:pStats,p:{}};Object.entries(PM).forEach(([id,o])=>{if(!inSeason.has(id))return;const v={};pStats.forEach(st=>{if(o[st]!=null)v[st]=Math.round(o[st]*10)/10});if(Object.keys(v).length)pri.p[id]=v});
  fs.writeFileSync("data/nfl/priors.json",JSON.stringify(pri));
  fs.writeFileSync("data/nfl/model.json",JSON.stringify(model,null,1));
  /* every accepted change is logged with before and after numbers */
  if(ver!==((old&&old.version)||1)&&!process.env.NFL_WF_NOLOG){const d=new Date().toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"});
    const f=x=>x==null?"–":(x*100).toFixed(1)+"%";const lines=[`\n## NFL props v${ver} (${d})`,`Weekly walk-forward (scored from week ${START_WEEK}), holdout weeks ${R.HOLD.join(", ")}, Benjamini-Hochberg at 10% over ${R.tests.length} factor tests. Generated by scripts/nfl-wf.mjs.`,"",
      "| Stat | Changes kept | Walk-forward Brier old → new | Picked side (95%) | Holdout | Trusted before → now |","|---|---|---|---|---|---|"];
    for(const st of R.stats){const s2=report.stats[st];const ob=old&&old.byStat&&old.byStat[st];const before=ob?(ob.trusted!=null?ob.trusted:ob.picks>=100&&ob.hit>=.54):false;
      const chg=R.kept[st].map(t=>t.name).join(", ");if(!chg&&before===s2.trusted)continue;
      lines.push(`| ${st} | ${chg||"none"} | ${s2.old.dev.brier} → ${s2.new.dev.brier} | ${f(s2.new.dev.hit)} (${f(s2.new.dev.hitLo)}-${f(s2.new.dev.hitHi)}) on ${s2.new.dev.picks} | ${f(s2.new.holdout.hit)} on ${s2.new.holdout.picks} | ${before?"yes":"no"} → ${s2.trusted?"yes":"no"}${s2.trusted?"":" ("+s2.why+")"} |`)}
    fs.appendFileSync("CHANGELOG.md",lines.join("\n")+"\n")}fs.writeFileSync("data/nfl/backtest-report.json",JSON.stringify(report));
  console.log(`done in ${((Date.now()-T0)/1000).toFixed(0)}s, version ${ver}, trusted: ${model.trusted.join(", ")||"none"}`);
  for(const st of R.stats){const s=report.stats[st];console.log(st.padEnd(8),"old",s.old.dev.brier,"new",s.new.dev.brier,"hit",s.new.dev.hit,s.new.dev.picks,"hold",s.new.holdout.hit,s.new.holdout.picks,s.trusted?"TRUSTED":"-",s.why,"| kept:",s.kept.join(", "))}
}
