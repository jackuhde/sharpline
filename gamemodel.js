/* Sharpline game model on the Lines tabs (NBA and NFL). Team ratings come from data/<sport>/gamemodel.json, built daily
   from earlier games only (scripts/game-model.mjs). Every market shows the model's projected score, its chances and how
   its walk-forward backtest went against DraftKings' closing line. A market only gives picks when that backtest passed;
   otherwise the numbers are shown for reference and labeled as having no edge. */
(function(){
const M={},busy={};const ALIAS={GSW:"GS",NOP:"NO",NYK:"NY",SAS:"SA",UTA:"UTAH",WAS:"WSH"};
function load(sp){if(M[sp]||busy[sp])return;busy[sp]=1;fetch(`data/${sp}/gamemodel.json?v=${Math.floor(Date.now()/36e5)}`).then(r=>r.ok?r.json():null).then(j=>{M[sp]=j||{};if(j&&window.GameModel.onload)window.GameModel.onload(sp)}).catch(()=>{M[sp]={}})}
const Phi=x=>{const t=1/(1+.2316419*Math.abs(x)),d=.3989423*Math.exp(-x*x/2),p=d*t*(.3193815+t*(-.3565638+t*(1.781478+t*(-1.821256+t*1.330274))));return x>0?1-p:p};
function project(sp,home,away){load(sp);const m=M[sp];if(!m||!m.R)return null;const a=x=>(window.SLTeams&&SLTeams.espn(x))||ALIAS[x]||x;const H=m.R[a(home)],A=m.R[a(away)];if(!H||!A)return null;
  let hs=m.avg+m.hfa/2+H[0]-A[1],as=m.avg-m.hfa/2+A[0]-H[1];const qb=[];
  /* NFL: the usual starting QB ruled out or doubtful (ESPN injuries) costs the team qb.beta points, when the test switched it on */
  if(sp==="nfl"&&m.qb&&m.qb.on&&m.qb.usual&&window.NFL&&NFL.N&&NFL.N.inj){const out=t=>{const id=m.qb.usual[a(t)],j=id&&NFL.N.inj[id];return j&&(j.lv==="out"||j.lv==="doubt")};
    if(out(home)){hs+=m.qb.beta;qb.push(a(home))}if(out(away)){as+=m.qb.beta;qb.push(a(away))}}
  /* NBA: regulars Out or Doubtful on ESPN's report (window.SL_INJ, keyed by normalized name) -> the missing-players
     adjustment, when its walk-forward test switched it on (data/nba/gamemodel.json inj) */
  const io=[];if(sp==="nba"&&m.inj&&m.inj.on&&m.inj.teams&&window.SL_INJ&&window.SharpLive){const I=window.SL_INJ,n=SharpLive.norm;
    const x=t=>(m.inj.teams[a(t)]||[]).reduce((q,r)=>{const j=r.name&&I[n(r.name)],o=!!j&&(j.level==="out"||j.level==="doubt");if(o&&r.rate>=.5)io.push(r.name);return q+r.v*(r.rate-(o?0:1))},0),xh=x(home),xa=x(away);
    hs+=m.inj.bo*xh+m.inj.bp*xa;as+=m.inj.bo*xa+m.inj.bp*xh}
  return{hs,as,m:hs-as,t:hs+as,M:m,qbOut:qb,injOut:io}}
const r1=v=>Math.round(v*10)/10,pc=p=>Math.round(p*100)+"%";
/* compare the model with the market. Dec 1 2026 review: beyond these limits the model is very likely missing information
   (injuries, rest, lineup news it doesn't read), so the card shows a warning and no chance headline. */
function check(sp,home,away,spH,tot){const P=project(sp,home,away);if(!P)return null;const m=P.M,L=m.limits||{total:8,spread:5,win:.15},sdM=m.sdM||14;
  const mktMargin=spH!=null?-spH:null,mktWin=spH!=null?Phi(-spH/sdM):null,win=Phi(P.m/sdM),flags=[];
  if(tot!=null&&Math.abs(P.t-tot)>L.total)flags.push(`total ${r1(P.t)} vs the market's ${tot}`);
  if(mktMargin!=null&&Math.abs(P.m-mktMargin)>L.spread)flags.push(`margin ${r1(P.m)} vs the market's ${r1(mktMargin)}`);
  if(mktWin!=null&&Math.abs(win-mktWin)>L.win)flags.push(`home win chance ${pc(win)} vs the market's about ${pc(mktWin)}`);
  return{P,flags,win,mktWin,warn:flags.length>0}}
/* sp: home spread (negative = home favored), tot: total. The final chance is the market's blended with the model at the weight
   its walk-forward test supports (data/<sport>/gamemodel.json markets.*.blend); with no tested weight it is the market's own. */
function html(sp,home,away,spH,tot,btn){btn=btn||(()=>"");const C=check(sp,home,away,spH,tot);if(!C)return M[sp]?`<div class="gm-box dim">Sharpline game model unavailable: ${h(why(sp,home,away))}.</div>`:`<div class="gm-box dim">Loading Sharpline's game model…</div>`;
  const P=C.P,m=P.M,mk=m.markets||{},sdM=m.sdM||14,sdT=m.sdT||19,lgt=p=>Math.log(p/(1-p)),sg=z=>1/(1+Math.exp(-z));
  const fin=(k,pm,pModel)=>{const B=(mk[k]||{}).blend||{};return sg((B.a||0)+(B.b??1)*lgt(pm)+(B.c||0)*(lgt(pModel)-lgt(pm)))};
  const head=`<div class="gm-h">Sharpline game model <span>${h(away)} ${r1(P.as)} · ${h(home)} ${r1(P.hs)}</span></div>${P.qbOut&&P.qbOut.length?`<div class="hint" style="margin:2px 0 6px">Backup QB adjustment for ${h(P.qbOut.join(", "))}: usual starter out or doubtful, ${Math.abs(m.qb.beta)} points fewer.</div>`:""}${P.injOut&&P.injOut.length?`<div class="hint" style="margin:2px 0 6px">Adjusted for players out: ${h(P.injOut.join(", "))}.</div>`:""}`;
  const how=`<details class="gm-d"><summary>How it's built and how it tested</summary><p>Team offense and defense ratings from this season's scores only (no rest or lineups${sp==='nfl'&&m.qb?"; NFL adds one adjustment when a team's usual starting QB is out or doubtful":""}${sp==='nba'&&m.inj&&m.inj.on?"; NBA adjusts for regulars who are out or doubtful":""}), fitted on earlier games. ${sp==='nfl'&&m.qb?h(m.qb.note):""}${sp==='nba'&&m.inj?h(m.inj.note):""} Walk-forward against DraftKings' closing line: ${Object.entries(mk).map(([k,v])=>`<b>${k==="ml"?"moneyline":k}</b>: model log loss ${v.model&&v.model.logLoss!=null?v.model.logLoss:"–"} vs market ${v.market&&v.market.logLoss!=null?v.market.logLoss:"–"} on ${v.n} games`).join("; ")}. ${Object.values(mk).some(v=>v.trusted)?"":"The model hasn't beaten the closing line on any market, so the final chances below are the market's own and there is no bet here."} Full numbers on the Methodology page.</p></details>`;
  if(C.warn)return`<div class="gm-box warn">${head}<div class="gm-warn"><b>Large disagreement with the market, likely missing information.</b> ${h(C.flags.join("; "))}. The model doesn't read injuries, rest or lineup news, so no chance is shown.</div>${how}</div>`;
  const row=(lbl,txt,k,b)=>{const t=mk[k]||{};return`<div class="gm-r"><b>${lbl}</b><span>${txt}${t.trusted?b||"":""}</span><em class="${t.trusted?"ok":"no"}">${t.trusted?"tested edge":"model alone · no tested edge"}</em></div>`};
  const cov=spH!=null?Phi((P.m+spH)/sdM):null,ovr=tot!=null?1-Phi((tot-P.t)/sdT):null;
  const fav=P.m>=0?home:away;
  return`<div class="gm-box">${head}
    ${row("Projected",`${h(fav)} by ${r1(Math.abs(P.m))}, ${r1(P.t)} total`,"ml")}
    ${spH!=null?row("Spread",`model alone: ${cov>=.5?h(home)+" "+(spH>0?"+":"")+spH:h(away)+" "+(spH<0?"+":"")+(-spH)} ${pc(Math.max(cov,1-cov))} · final ${pc(Math.max(fin("spread",.5,cov),1-fin("spread",.5,cov)))}`,"spread",btn("sp",cov>=.5?"home":"away")):""}
    ${tot!=null?row("Total",`model alone: ${ovr>=.5?"Over":"Under"} ${tot} ${pc(Math.max(ovr,1-ovr))} · final ${pc(Math.max(fin("total",.5,ovr),1-fin("total",.5,ovr)))}`,"total",btn("tot",ovr>=.5?"over":"under")):""}
    ${how}</div>`}
const h=s=>String(s==null?"":s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
window.GameModel={load,project,html,check,rhoMT:sp=>{load(sp);const m=M[sp];return m&&m.rhoMT!=null?m.rhoMT:null},onload:sp=>{try{if(sp==="nfl"&&window.NFL)NFL.paint();if(sp==="nba"&&typeof renderLines==="function")renderLines()}catch(e){}}};
})();
