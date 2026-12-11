// Game Top 10 rule (Dec 5 2026), shared by the live list (gametop.mjs) and its walk-forward backtest (game-model.mjs).
// For each game, three markets (spread, total, moneyline). In each market the side with the higher EV at its price, using the
// game model's own chance (team ratings; no injuries, rest or lineups). The game model's walk-forward test hasn't shown it beats
// DraftKings' closing line, so these are tracked model opinions, not tested bets.
// Rules: games where the model is beyond its disagreement limits stay in but are marked big (it may be missing injury news;
// the app shows a warning on them); moneylines only between -300 and
// +300; per game at most one of spread or moneyline plus the total; only sides with positive EV at the price; ranked by
// chance edge (model chance minus DraftKings' no-vig chance; EV would push longshots to the top); top 10.
export const RULE="the game model's favorite sides: in each game the higher-EV side of the spread, total and moneyline at DraftKings' price, using the model's own chance (team ratings, adjusted for NBA regulars and NFL starting QBs who are out or doubtful; no rest or lineups). Picks where the model is far off the market are marked: it may be missing injury or lineup news. Moneylines -300 to +300. At most one of spread or moneyline per game, plus the total. Only sides with positive EV at the price, ranked by how far the model's chance is above DraftKings' no-vig chance. Top 10. The model has no tested edge over DraftKings yet, so these are tracked, not recommended bets.";
export const Phi=x=>{const t=1/(1+.2316419*Math.abs(x)),d=.3989423*Math.exp(-x*x/2),p=d*t*(.3193815+t*(-.3565638+t*(1.781478+t*(-1.821256+t*1.330274))));return x>0?1-p:p};
export const dec=a=>a>0?1+a/100:1+100/Math.abs(a);
export const toAm=d=>d>=2?Math.round((d-1)*100):Math.round(-100/(d-1));
export const fairAm=p=>toAm(1/p);
const r4=v=>Math.round(v*1e4)/1e4,r1=v=>Math.round(v*10)/10;
/* P: {m: home margin, t: total}; L: {spH (home spread), spHo, spAo, tot, ov, un, mlh, mla}; lim: {total, spread, win} */
export function candidates(gid,home,away,P,L,sdM,sdT,lim){const out=[];lim=lim||{total:8,spread:5,win:.15};
  const flags=[];if(L.tot!=null&&Math.abs(P.t-L.tot)>lim.total)flags.push("total");if(L.spH!=null&&Math.abs(P.m+L.spH)>lim.spread)flags.push("spread");
  if(L.spH!=null&&Math.abs(Phi(P.m/sdM)-Phi(-L.spH/sdM))>lim.win)flags.push("win");const big=flags.length?flags.join(", "):undefined;
  const add=(mkt,side,line,price,p,proj,other)=>{if(price==null||!isFinite(price)||p==null)return;const q=other!=null?(1/dec(price))/((1/dec(price))+(1/dec(other))):.5;
    out.push({id:`${gid}|${mkt}|${side}`,gid,home,away,mkt,side,line,price,p:r4(p),pMkt:r4(q),edge:r4(p-q),ev:r4(p*dec(price)-1),fair:fairAm(p),proj,big})};
  if(L.spH!=null){const pc=Phi((P.m+L.spH)/sdM),ho=L.spHo??-110,ao=L.spAo??-110,eh=pc*dec(ho)-1,ea=(1-pc)*dec(ao)-1;
    eh>=ea?add("spread","home",L.spH,ho,pc,r1(P.m),ao):add("spread","away",-L.spH,ao,1-pc,r1(P.m),ho)}
  if(L.tot!=null){const po=1-Phi((L.tot-P.t)/sdT),oo=L.ov??-110,uo=L.un??-110,eo=po*dec(oo)-1,eu=(1-po)*dec(uo)-1;
    eo>=eu?add("total","over",L.tot,oo,po,r1(P.t),uo):add("total","under",L.tot,uo,1-po,r1(P.t),oo)}
  if(L.mlh!=null&&L.mla!=null){const ph=Phi(P.m/sdM),eh=ph*dec(L.mlh)-1,ea=(1-ph)*dec(L.mla)-1,ok=a=>a>=-300&&a<=300;
    if(eh>=ea){if(ok(L.mlh))add("ml","home",null,L.mlh,ph,r1(P.m),L.mla)}else if(ok(L.mla))add("ml","away",null,L.mla,1-ph,r1(P.m),L.mlh)}
  return{flags,list:out}}
/* the tuned version of the rule (Dec 6 2026; scripts/engine/gamerule-tune.mjs picks it per sport from the walk-forward test):
   shrink = share of the model's gap from the no-vig chance that is kept; dropBig = leave out picks far off the market */
export const VARIANTS=[];for(const shrink of [1,.5,.25])for(const dropBig of [false,true])VARIANTS.push({shrink,dropBig});
export const vKey=v=>`k${v.shrink}${v.dropBig?"-nobig":""}`;
export function adjust(all,v){if(!v)return all;return all.filter(c=>!(v.dropBig&&c.big)).map(c=>{if(v.shrink===1||c.pMkt==null)return c;const p=c.pMkt+v.shrink*(c.p-c.pMkt);
  return{...c,p:r4(p),edge:r4(p-c.pMkt),ev:r4(p*dec(c.price)-1),fair:fairAm(p),shrunk:v.shrink}})}
export function top10(all){const byG={};all.forEach(c=>{(byG[c.gid]=byG[c.gid]||[]).push(c)});const keep=[];
  Object.values(byG).forEach(cs=>{const side=cs.filter(c=>c.mkt!=="total").sort((a,b)=>b.edge-a.edge)[0];if(side)keep.push(side);const t=cs.find(c=>c.mkt==="total");if(t)keep.push(t)});
  return keep.filter(c=>c.ev>0).sort((a,b)=>b.edge-a.edge).slice(0,10).map((c,i)=>({...c,rank:i+1}))}
/* grade one pick from the final score (hs home, as away) */
export function grade(c,hs,as){const mar=hs-as;let res;
  if(c.mkt==="ml")res=mar===0?"P":(c.side==="home")===(mar>0)?"W":"L";
  else if(c.mkt==="spread"){const v=c.side==="home"?mar+c.line:-mar+c.line;res=v===0?"P":v>0?"W":"L"}
  else{const t=hs+as;res=t===c.line?"P":(c.side==="over")===(t>c.line)?"W":"L"}
  return{res,score:[hs,as],pl:res==="W"?r4(dec(c.price)-1):res==="L"?-1:0}}
export function summary(rs){const g=rs.filter(r=>r&&(r.res==="W"||r.res==="L")),W=g.filter(r=>r.res==="W").length,u=rs.reduce((s,r)=>s+(r&&r.pl||0),0),n=rs.filter(r=>r).length;
  const pl=rs.filter(r=>r).map(r=>r.pl),m=n?u/n:0,sd=n>1?Math.sqrt(pl.reduce((s,v)=>s+(v-m)**2,0)/(n-1)):0,h=n>1?1.96*sd/Math.sqrt(n):null;
  return{n,W,L:g.length-W,PV:n-g.length,units:r4(u),roi:n?r4(m):null,roiLo:h==null?null:r4(m-h),roiHi:h==null?null:r4(m+h)}}
