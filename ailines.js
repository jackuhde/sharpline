/* Sharpline model pages (Dec 1 2026 review): the Board's model-only view, the Methodology page, and the distribution and
   line explorer shown in Props rows and player profiles. Every prop number comes from the canonical record (props-core.js,
   built in index.html); this file only lays it out. Files read: data/engine/backtest.json (the one backtest),
   data/engine/audit.json (live record), data/engine/models/registry.json, data/engine/top10/DATE.json and results,
   data/<sport>/gamemodel.json. The distribution comes from data/engine/lines/latest.json, loaded once by index.html (window.ENG). */
(function(){"use strict";
const PC=window.SLProps,esc=s=>String(s==null?"":s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const pc=v=>v==null?"–":(100*v).toFixed(1)+"%",am=v=>v==null||!isFinite(v)||Math.abs(v)>10000?"–":v>0?"+"+v:String(v);
const ago=t=>{if(!t)return"never";const m=Math.round((Date.now()-Date.parse(t))/6e4);return m<1?"just now":m<60?m+" min ago":m<1440?Math.round(m/60)+" h ago":Math.round(m/1440)+" days ago"};
const J=p=>fetch(p+(p.includes("?")?"&":"?")+"t="+Math.floor(Date.now()/3e5),{cache:"no-store"}).then(r=>r.ok?r.json():null).catch(()=>null);
const q=k=>typeof window.tipQ==="function"?window.tipQ(k):"";
const LBL={pts:"Points",reb:"Rebounds",ast:"Assists",tpm:"3-Pointers",stl:"Steals",blk:"Blocks",pra:"Pts+Reb+Ast",pr:"Pts+Reb",pa:"Pts+Ast",ra:"Reb+Ast",sb:"Stl+Blk"};
const C={};async function get(k,p){if(!(k in C))C[k]=await J(p);return C[k]}
/* a table only when it has data; otherwise one line */
const tbl=(head,rows,empty)=>rows.length&&rows.some(r=>r.slice(1).some(c=>c!=null&&c!==""&&c!=="–"&&c!==0))?`<div class="ai-tbl"><table><tr>${head.map(x=>`<th>${x}</th>`).join("")}</tr>${rows.map(r=>`<tr>${r.map(c=>`<td>${c??"–"}</td>`).join("")}</tr>`).join("")}</table></div>`:`<p class="hint">${empty||"Records start after the first graded slate."}</p>`;
const ciTxt=c=>c&&c.n?`${c.mean>=0?"+":""}${(100*c.mean).toFixed(1)}% (95%: ${(100*c.lo).toFixed(1)} to ${(100*c.hi).toFixed(1)})`:"–";
const rate=w=>w&&w.n?`${(100*w.rate).toFixed(1)}% (95%: ${(100*w.lo).toFixed(1)}-${(100*w.hi).toFixed(1)})`:"–";
const nrm=s=>String(s||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/[.'’-]/g,"").replace(/\b(jr|sr|ii|iii|iv)\b/g,"").replace(/\s+/g," ").trim();

/* ---------- distribution + line explorer for one player and stat (Props rows, profiles) ---------- */
function engLines(name){const E=window.ENG;if(!E)return null;const n=nrm(name);for(const g of E.games||[])for(const p of g.players||[])if(nrm(p.name)===n)return p;return null}
function bars(pmf,line){const n=pmf.length,mx=Math.max(...pmf)||1,w=300/n;return`<svg class="ai-pmf" viewBox="0 0 300 70" preserveAspectRatio="none" aria-label="Sharpline's distribution">${pmf.map((v,i)=>`<rect x="${(i*w).toFixed(1)}" y="${(66-60*v/mx).toFixed(1)}" width="${Math.max(1,w-1).toFixed(1)}" height="${(60*v/mx).toFixed(1)}" class="${i>line?"o":"u"}"/>`).join("")}<line x1="${((line+.5)*w).toFixed(1)}" x2="${((line+.5)*w).toFixed(1)}" y1="0" y2="70"/></svg>`}
function exOut(pmf,L){const x=PC.probAt(pmf,L),o=x.over*(1-x.push),u=(1-x.over)*(1-x.push);return`<div class="ai-exo"><div><small>Over ${L}</small><b>${pc(o)}</b><span>fair ${am(PC.toAm(x.over))}</span></div><div><small>Under ${L}</small><b>${pc(u)}</b><span>fair ${am(PC.toAm(1-x.over))}</span></div>${x.push>.0005?`<div><small>Push</small><b>${pc(x.push)}</b><span>on ${L}</span></div>`:""}</div>${bars(pmf,L)}`}
const EX={};
function explorerHTML(name,dkStat){const p=engLines(name),st=PC.DK[dkStat];if(!p||!st||!p.lines||!p.lines[st])return"";const L=p.lines[st],S=PC.summary(L.pmf),key=p.ath+"|"+st,v=EX[key]??S.fair;
  return`<div class="ai-exw"><div class="eyebrow">Sharpline's distribution (model alone, before the market check)</div>
    <p class="hint" style="margin:4px 0">Median ${S.median} · 80% range ${S.p10} to ${S.p90} · mean ${S.mean.toFixed(1)} · fair line ${S.fair}. ${p.min} minutes projected.</p>
    <label>Try any line: <b data-aiexv="${esc(key)}">${v}</b></label><input type="range" min="0.5" max="${Math.max(S.p90+3,S.fair+4)+.5}" step="0.5" value="${v}" data-aiex="${esc(key)}" data-ainame="${esc(name)}" data-aist="${esc(dkStat)}">
    <div data-aiexo="${esc(key)}">${exOut(L.pmf,v)}</div>
    <p class="hint">These are the model's own chances. The chance used for EV and grades is the final chance (market first, the model only as far as testing supports).</p></div>`}
document.addEventListener("input",e=>{const t=e.target;if(!t.dataset||!t.dataset.aiex)return;const p=engLines(t.dataset.ainame),st=PC.DK[t.dataset.aist];if(!p)return;const v=+t.value,key=t.dataset.aiex;EX[key]=v;
  document.querySelectorAll(`[data-aiexv="${CSS.escape(key)}"]`).forEach(x=>x.textContent=v);document.querySelectorAll(`[data-aiexo="${CSS.escape(key)}"]`).forEach(x=>x.innerHTML=exOut(p.lines[st].pmf,v))});
function profileBlock(ath,dkStat,name){const x=name?explorerHTML(name,dkStat):"";return x?`<div class="pf-card ai-pf">${x}</div>`:""}

/* ---------- Board: Pregame Top 10 (model view) ----------
   Dec 2 2026 rule: ranked by the calibrated chance against the actual price (scripts/engine/daily.mjs). The model alone is shown
   next to the market's view, with its EV capped for display. Lists frozen under the old rule (ranked by the model alone) say so. */
const CAP=.10,evCap=v=>v==null?"–":Math.abs(v)>CAP?(v>0?"over +":"under −")+(CAP*100).toFixed(0)+"%":(v>=0?"+":"")+(100*v).toFixed(1)+"%";
/* fair price (break-even at the calibrated chance) and the price you need for +2% EV */
const decAm=d=>d>=2?Math.round((d-1)*100):Math.round(-100/(d-1));
function fairRow(x){if(x.p==null)return"";const fair=decAm(1/x.p),need=decAm(1.02/x.p),dk=x.price,dd=dk>0?1+dk/100:1+100/Math.abs(dk),ok=dd>=1.02/x.p;
  return`<div class="fairrow"><div><small>Fair price</small><b>${am(fair)}</b></div><div class="bet"><small>Bet at</small><b>${am(need)}</b></div><div><small>DK now</small><b class="${ok?"ok":"no"}">${am(dk)}</b></div></div>
    <div class="fairnote">${ok?"DraftKings' price is good enough to bet.":`Only bet it if your book pays ${am(need)} or better.`}</div>`}
/* Top 10 dashboard (postmortem.mjs top10Dash): the server's frozen Top 10 against its results */
function dashHTML(D){const f=x=>x&&x.n?`${x.W}-${x.L}${x.P?"-"+x.P:""} · ${x.units>=0?"+":""}${x.units}u · ROI ${x.roi>=0?"+":""}${(x.roi*100).toFixed(1)}% · won ${(x.winPct*100).toFixed(1)}% vs ${(x.predicted*100).toFixed(1)}% predicted · avg ${x.avgOdds>0?"+":""}${x.avgOdds}${x.clv!=null?` · CLV ${(x.clv*100).toFixed(1)}%`:""}`:"no graded picks";
  const tb=(t,o)=>`<div class="eyebrow" style="margin:10px 0 4px">${t}</div>${Object.entries(o||{}).map(([k,v])=>`<div class="dl"><b>${esc(LBL[k]||k)}</b> ${f(v)}</div>`).join("")}`;
  return`<details class="dd"><summary>Top 10 record, ${esc(dNice(D.first))} to ${esc(dNice(D.last))} (${D.nights} nights, server records)</summary>
    <div class="dl"><b>All</b> ${f(D.all)}</div><div class="dl"><b>Recommended</b> ${f(D.recommended)}</div><div class="dl"><b>Shadow</b> ${f(D.shadow)}</div>
    <div class="dl"><b>Last 7 days</b> ${f(D.last7)}</div><div class="dl"><b>Last 14 days</b> ${f(D.last14)}</div><div class="dl"><b>Last 30 days</b> ${f(D.last30)}</div>
    ${tb("By rule version",D.byRuleVersion)}${tb("By grade",D.byGrade)}${tb("By stat",D.byStat)}${tb("Over vs Under",D.bySide)}${tb("By odds",D.byOdds)}${tb("By rank",D.byRank)}${tb("By week",D.byWeek)}
    <div class="hint" style="margin-top:6px">${esc(D.source)}. Picks your phone logged aren't in the server's records. ${esc(D.note)}</div></details>`}
async function renderModelOnly(el){el.innerHTML=`<div class="hint">Loading…</div>`;const E=window.ENG,B=await get("bt","data/engine/backtest.json");
  if(!E){el.innerHTML=`<div class="empty"><b>Sharpline's lines haven't loaded</b>Refresh in a minute.</div>`;return}
  const [T,R,TR,PMA]=await Promise.all([J(`data/engine/top10/${E.date}.json`),J(`data/engine/results/${E.date}.json`),J("data/engine/models/top10rule.json"),J("data/engine/postmortem/latest.json")]),list=(T?T.list:E.top10||[]).slice();
  const oldRule=list.length&&!list[0].rankBy;list.sort((a,b)=>(a.rank||99)-(b.rank||99));
  const rc=B&&B.rankCheck&&(B.rankCheck.calibratedChance||B.rankCheck.calibratedEv),mo=B&&B.rankCheck&&B.rankCheck.modelOnly;
  const head=oldRule?`<b style="color:var(--ink)">Frozen under the old rule.</b> Today's list was saved before Dec 2's fix and is ranked by the model alone, which picked the props where the model was most wrong${mo&&mo.all.n?` (walk-forward: ${ciTxt(mo.all.roi)} over ${mo.all.n} picks)`:""}. Its EVs are the uncalibrated model's and are not believable. Tomorrow's list uses the new rule.`
    :`<b style="color:var(--ink)">Ranked by calibrated chance against the price, not bets by default.</b> One per player, calibrated chance 40-60% and both prices within about -150 to +150. ${rc&&rc.all.n?`Walk-forward test of this order: ${rc.all.n} picks over ${rc.days} slates, ROI ${ciTxt(rc.all.roi)}, won ${rate(rc.all.winRate)}. The interval includes losing money.`:""} A pick is a bet only when the market-anchored final chance grades B or better; the rest are labeled unproven.`;
  const tune=TR&&TR.checks&&TR.checks.length?(()=>{const c=TR.checks.at(-1),v=TR.versions.find(x=>x.id===TR.current),nm=k=>{const m=/m([\d.]+)k([\d.]+)/.exec(k)||[];return +m[1]?`projection ${m[1]}+ on the pick's side`:"no projection margin"};
    return`<p class="hint t10tune"><b style="color:var(--ink)">Tuned automatically every morning.</b> Rule ${esc(TR.current)} (${nm(`m${v.margin}k${v.shrink}`)}${v.shrink!==1?`, ${Math.round(v.shrink*100)}% of the under/over lean`:""}). Last check ${ago(c.date)}: ${c.best===c.live?"the live rule is still the best version.":`${nm(c.best)} leads on held-out days by ${c.unitsPerDayBetter>0?"+":""}${c.unitsPerDayBetter} units a day, but that's ${c.z} standard errors over ${c.testDays} days; it switches on its own at 1.0 with 10+ days and a better ROI.`}${TR.versions.length>1?` Changes so far: ${TR.versions.slice(1).map(x=>`${esc(x.id)} ${new Date(x.created).toLocaleDateString()}`).join(", ")}.`:""}</p>`})():"";
  const CN={minutes:"minutes cut or off",blowout:"blowout",onLine:"finished right on the line",leanOnly:"projection on the other side",projMiss:"projection missed",variance:"normal variance"};
  const pmH=PMA&&PMA.ledger?(()=>{const t=PMA.ledger.top10LastNight,c=Object.entries(PMA.ledger.byCause.lastNight||{}).sort((a,b)=>b[1].n-a[1].n).map(([k,v])=>`${v.n} ${CN[k]||k}`).join(", "),a=PMA.ledger.lastNight,s=PMA.season&&PMA.season.windows;
    return`<p class="hint t10tune"><b style="color:var(--ink)">Postgame audit, ${esc(dNice(PMA.night))}.</b> Top 10 ${t.W}-${t.L}; all ${a.n} graded picks ${a.W}-${a.L} (${Math.round(a.winPct*100)}% vs ${Math.round(a.predicted*100)}% predicted). Losses: ${c||"none"}.${s?` Season walk-forward: ${Math.round(s.season.winPct*1000)/10}% won vs ${Math.round(s.season.predicted*1000)/10}% predicted.`:""}</p>`})():"";
  el.innerHTML=`${tune}${pmH}<p class="hint" style="margin:6px 2px 12px">${head} ${T?`Saved permanently ${ago(T.frozen)}${T.late?" (late: after the first tip, from games not yet started)":""}.`:"Today's draft; it is saved at the first scheduled run within 6 hours of the first tip."}</p>
    ${(()=>{const item=x=>{const r=R&&(R["top:"+x.id]||R[x.id]),tag=oldRule?`<span class="lean-tag">Old rule · model only</span>`:x.bet?`<span class="lean-tag" style="color:var(--over)">Bet · grade ${esc(x.grade)}</span>`:`<span class="lean-tag">Unproven</span>`;
      const body=oldRule?`Model alone ${pc(x.p)} vs DraftKings no-vig ${pc(x.pMkt)} · model-only EV ${evCap(x.ev)} (uncalibrated) · model median ${x.proj??"–"}, fair line ${x.fair}`
        :`Calibrated chance ${pc(x.p)} · EV ${evCap(x.ev)} at ${am(x.price)} · DraftKings no-vig ${pc(x.pMkt)} · model alone (calibrated) ${pc(x.pModel)}${x.evModel!=null?`, EV ${evCap(x.evModel)}`:""} · median ${x.proj??"–"}, fair line ${x.fair}${x.unproven?" · the market's price doesn't support it":""}`;
      return`<div class="top lean"><div class="rank${!oldRule&&x.rank>=10?" r2":""}">${oldRule?"":x.rank}</div><div class="kind">${tag} ${esc(LBL[x.st]||x.st)}</div>
      <h3 style="margin:4px 0">${esc(x.name)} ${x.side==="o"?"Over":"Under"} ${x.line}${oldRule?` <span class="hint">DraftKings ${am(x.price)}</span>`:""}</h3>
      <div class="fairwrap">${oldRule?"":fairRow(x)}${!oldRule?(PICKS["p|"+x.id]=x,`<div class="t10act">${slipBtn("p",x.id)}</div>`):""}<details class="more"><summary>More numbers</summary><div class="hint">${body}</div></details></div>
      ${r?`<div class="ai-res ${r.res}">${{W:"Won",L:"Lost",P:"Push",V:"Void"}[r.res]} · finished ${r.act??"–"} · ${esc(r.why)}</div>`:""}</div>`};
      if(!list.length)return`<p class="hint">No Top 10 yet today.</p>`;const Q=oldRule?[]:list.filter(x=>x.bet),Sh=list.filter(x=>oldRule||!x.bet),D=PMA&&PMA.top10Dash;
      return`<div class="eyebrow tk-h" style="margin:14px 4px 6px">Qualifying picks (${Q.length})</div>${Q.length?Q.map(item).join(""):`<div class="bb-none"><b>No picks qualify tonight.</b> A pick qualifies only when the market-anchored final chance (DraftKings' no-vig price, moved by Sharpline's model only on stats where the model has beaten the market out of sample) grades B or better at the saved price. None does, so none is recommended.</div>`}
      ${Sh.length?`<details class="dd t10shadow"${Q.length?"":" open"}><summary>Shadow Top 10: ${Sh.length} pick${Sh.length===1?"":"s"} ranked by Sharpline's own calibrated chance, tracked, not recommended${D&&D.shadow.n?` (record ${D.shadow.W}-${D.shadow.L}, ${D.shadow.units>=0?"+":""}${D.shadow.units}u, closing-line value ${D.shadow.clv!=null?(D.shadow.clv*100).toFixed(1)+"%":"–"})`:""}</summary>${Sh.map(item).join("")}</details>`:""}
      ${D?dashHTML(D):""}`})()}
    ${oldRule&&E.top10&&E.top10.length&&E.top10[0].rankBy?`<div class="eyebrow tk-h" style="margin:22px 4px 6px">Same slate under the new rule (not saved, for comparison)</div>${E.top10.map(x=>`<div class="top lean"><div class="rank">${x.rank}</div><div class="kind">${x.bet?`<span class="lean-tag" style="color:var(--over)">Bet · grade ${esc(x.grade)}</span>`:`<span class="lean-tag">Unproven</span>`} ${esc(LBL[x.st]||x.st)}</div>
      <h3 style="margin:4px 0">${esc(x.name)} ${x.side==="o"?"Over":"Under"} ${x.line}${oldRule?` <span class="hint">DraftKings ${am(x.price)}</span>`:""}</h3>
      <div class="hint">Calibrated chance ${pc(x.p)} · EV ${evCap(x.ev)} · DraftKings no-vig ${pc(x.pMkt)} · model alone (calibrated) ${pc(x.pModel)}</div></div>`).join("")}`:""}
    <div id="t10Past"></div>`;
  pastNight(E.date,0)}
/* ---------- past nights: each saved Top 10 with its results, one night at a time ----------
   Reads data/engine/top10/DATE.json and data/engine/results/DATE.json (permanent records; read only). */
const dShift=(d,n)=>{const t=new Date(d+"T12:00:00Z");t.setUTCDate(t.getUTCDate()+n);return t.toISOString().slice(0,10)};
const dNice=d=>new Date(d+"T12:00:00Z").toLocaleDateString([],{weekday:"short",month:"short",day:"numeric",timeZone:"UTC"});
let PAST=null;
async function findNight(from,dir){for(let i=1;i<=21;i++){const d=dShift(from,dir*i);const T=await J(`data/engine/top10/${d}.json`);if(T&&T.list&&T.list.length)return{d,T}}return null}
async function pastNight(today,_){const el=document.getElementById("t10Past");if(!el)return;el.innerHTML=`<div class="hint" style="margin-top:18px">Loading past nights…</div>`;
  const n=await findNight(today,-1);if(!n){el.innerHTML=`<div class="eyebrow tk-h" style="margin:24px 4px 6px">Past nights</div><p class="hint">No earlier saved Top 10 yet.</p>`;return}
  PAST={today,d:n.d};drawNight(n.d,n.T)}
async function drawNight(d,T){const el=document.getElementById("t10Past");if(!el)return;const R=await J(`data/engine/results/${d}.json`)||{};
  const list=T.list.slice().sort((a,b)=>(a.rank||99)-(b.rank||99)),rs=list.map(x=>R["top:"+x.id]||R[x.id]||null);
  const done=rs.filter(r=>r&&(r.res==="W"||r.res==="L")),W=done.filter(r=>r.res==="W").length,L=done.length-W,PV=rs.filter(r=>r&&(r.res==="P"||r.res==="V")).length;
  const u=rs.reduce((a,r)=>a+(r&&typeof r.pl==="number"?r.pl:0),0),pend=rs.filter(r=>!r).length,oldRule=!list[0].rankBy;
  const bets=list.map((x,i)=>[x,rs[i]]).filter(([x,r])=>x.bet&&r&&(r.res==="W"||r.res==="L")),bW=bets.filter(([,r])=>r.res==="W").length;
  const older=await findNight(d,-1),newer=dShift(d,1)<PAST.today?await findNight(d,1):null;const nw=newer&&newer.d<PAST.today?newer:null;
  const ST={pts:"Pts",reb:"Reb",ast:"Ast",tpm:"3PM",pra:"PRA",pr:"Pts+Reb",pa:"Pts+Ast",ra:"Reb+Ast",stl:"Stl",blk:"Blk",to:"TO"};
  el.innerHTML=`<div class="t10p-h"><div class="eyebrow tk-h" style="margin:0">Past nights</div>
      <div class="t10p-nav"><button data-t10d="${older?older.d:""}" ${older?"":"disabled"} aria-label="Earlier night">‹</button><b>${dNice(d)}</b><button data-t10d="${nw?nw.d:""}" ${nw?"":"disabled"} aria-label="Later night">›</button></div></div>
    <div class="t10p-sum"><div><small>Record</small><b class="tk-n">${W}-${L}${PV?"-"+PV:""}</b></div><div><small>Units</small><b class="tk-n ${u>0?"pos":u<0?"neg":""}">${u>0?"+":u<0?"−":""}${Math.abs(u).toFixed(2)}</b></div><div><small>${oldRule?"Rule":"Bets (B or better)"}</small><b class="tk-n">${oldRule?"Old":bets.length?bW+"-"+(bets.length-bW):"None"}</b></div></div>
    <p class="hint" style="margin:6px 2px 10px">1 unit flat on each pick at the listed DraftKings price.${pend?` ${pend} not graded yet; results come in the morning after the games.`:""}${oldRule?" Saved under the old rule (model alone).":""} One night is a tiny sample.</p>
    <div class="t10p-list">${list.map((x,i)=>{const r=rs[i],res=r?r.res:null;
      return`<div class="t10p-row ${res||"pend"}"><span class="t10p-rk">${x.rank||""}</span><span class="t10p-pk"><b>${esc(x.name)}</b> ${x.side==="o"?"O":"U"} ${x.line} ${esc(ST[x.st]||LBL[x.st]||x.st)} <span class="t10p-pr">${am(x.price)}</span>${x.bet&&!oldRule?` <span class="t10p-bet">bet</span>`:""}</span>
        <span class="t10p-act">${r&&r.act!=null?r.act:"–"}</span><span class="t10p-res">${res==="W"?"✓":res==="L"?"✕":res==="P"?"Push":res==="V"?"Void":"…"}</span></div>`}).join("")}</div>`}
document.addEventListener("click",async e=>{const b=e.target.closest("[data-t10d]");if(!b||!b.dataset.t10d||!PAST)return;const d=b.dataset.t10d,T=await J(`data/engine/top10/${d}.json`);if(T){PAST.d=d;drawNight(d,T)}});

/* ---------- Methodology: the one backtest, the live record, versions, sources, grades, glossary ---------- */
async function renderMethodology(el){el.innerHTML=`<div class="hint">Loading…</div>`;
  const [B,A,R,GN,GF,NB]=await Promise.all([get("bt","data/engine/backtest.json"),get("au","data/engine/audit.json"),get("rg","data/engine/models/registry.json"),get("gn","data/nba/gamemodel.json"),get("gf","data/nfl/gamemodel.json"),get("nflbt","data/nfl/backtest-report.json")]);
  let h=`<div class="meth">`;
  h+=`<h2>How a prop is priced</h2><ol class="meth-l">
    <li><b>Sharpline's own distribution</b> for the player and stat, from box scores, minutes, matchups and team strength only. No sportsbook number goes in (a test changes every price and checks nothing moves).</li>
    <li><b>The market</b>: DraftKings' two prices with the vig removed${q("novig")}.</li>
    <li><b>The final chance</b>${q("final")} starts at the market and moves toward the model only as far as walk-forward testing supports for that stat: logit(final) = a + b·logit(market) + c·(logit(model) − logit(market)). Each term has to pass a likelihood-ratio test on 1,000+ earlier lines (p &lt; .005); otherwise it stays at a = 0, b = 1, c = 0 and the final chance is the market's.</li>
    <li><b>Expected value</b>${q("ev")} of the final chance at the price you can bet.</li>
    <li><b>Letter grade</b>: a rank against tonight's slate, not a profit rating. Every priced prop is ordered with sides close to 50/50 first, then by the EV of its calibrated chance at the price (the market blended with the calibrated model, using the walk-forward fit without the significance test), and graded by share of the slate: S top 3% (at most 3 a night), A to 12%, B to 30%, C to 60%, D to 80%, F the rest. On a night when DraftKings' prices leave every prop negative, S is still the best of a losing set, so read the EV. A bet qualifies for the Board only with grade B or better <i>and</i> EV of your minimum or more at the price you can get.</li>
    <li><b>Confidence</b> is earned from evidence, not from sub-models agreeing. It adds up: the stat's out-of-sample record (the calibrated model's log loss against DraftKings' on walk-forward lines: matching or beating it on 1,000+ lines counts double, coming within 0.004 counts once), the final chance's past calibration in its probability band, the player's games played (20+), and steady minutes. Any injury listing or fewer than 3 games makes it Low. High needs every part, so it is rare${(()=>{const bs=B&&B.probability&&B.probability.byStat;if(!bs)return"";const ok=Object.entries(bs).filter(([,v])=>v&&v.n>=1000&&v.model.logLoss<=v.market.logLoss).map(([k])=>LBL[k]);return ok.length?`; stats that have matched DraftKings out of sample: ${ok.join(", ")}`:": no stat has matched DraftKings out of sample yet (backtest)"})()}. Each card lists what drove its label.</li></ol>`;
  if(B&&B.probability&&B.probability.all){const P=B.probability.all,anyC=Object.values(B.blendNow||{}).some(v=>v.c>0);
    h+=`<h2>The backtest</h2><p class="hint">${esc(B.method)} ${B.lines.toLocaleString()} DraftKings lines, ${B.playerGames.toLocaleString()} player-games, updated ${ago(B.updated)}, model ${esc(B.version)}.</p>
      <div class="ai-head ${anyC?"good":"bad"}"><b>${anyC?"The model adds to DraftKings' price on: "+Object.entries(B.blendNow).filter(([,v])=>v.c>0).map(([k])=>LBL[k]).join(", "):"The model doesn't beat DraftKings' price on any stat yet"}</b>
        <span>Log loss${q("logloss")}: model alone ${P.model.logLoss}, DraftKings ${P.market.logLoss}, final ${P.final.logLoss} (lower is better; a coin flip is 0.693). Model minus market: ${P.modelMinusMarket.mean>=0?"+":""}${P.modelMinusMarket.mean} (95%: ${P.modelMinusMarket.lo} to ${P.modelMinusMarket.hi}). Brier${q("brier")}: model ${P.model.brier}, DraftKings ${P.market.brier}, final ${P.final.brier}.</span></div>
      <h3>Return by EV grade (opening prices, 1 unit each)</h3>${tbl(["Grade","Bets","Record","Win rate","ROI","CLV"],Object.entries(B.bets.byGrade).sort().map(([g,v])=>[g,v.n,`${v.won}-${v.lost}`,rate(v.winRate),ciTxt(v.roi),v.clv.n?ciTxt(v.clv):"–"]))}
      <p class="hint">CLV${q("clv")} is measured only where the closing line equals the opening line.</p>
      ${B.modelCalibration?`<h3>Model calibration (walk-forward, ${esc(B.version)})</h3><p class="hint">The model's own chance is recalibrated per stat on earlier weeks only (Platt scaling). Log loss by week, each week calibrated only from weeks before it:</p>
      ${tbl(["Week from","Lines","Model raw","Model calibrated","DraftKings"],B.modelCalibration.heldOut.map(w=>[(B.weeks.find(x=>x.w===w.w)||{}).from||w.w,w.n,w.raw.logLoss,w.calibrated.logLoss,w.market.logLoss]))}
      ${tbl(["Model said (over)","Raw: lines · won","Calibrated: lines · won"],B.modelCalibration.tables.raw.map((r,i)=>{const c=B.modelCalibration.tables.calibrated[i];return[r.range,r.n?`${r.n} · predicted ${pc(r.predicted)}, won ${pc(r.rate)}`:"–",c.n?`${c.n} · predicted ${pc(c.predicted)}, won ${pc(c.rate)}`:"–"]}))}`:""}
      <h3>Calibration of the final chance (over side)</h3>${tbl(["Said","Lines","Predicted","Won"],B.calibration.final.map(c=>[c.range,c.n,c.predicted==null?"–":pc(c.predicted),c.n?rate({n:c.n,rate:c.rate,lo:c.ciLo,hi:c.ciHi}):"–"]))}
      <h3>The model alone vs DraftKings, by stat (log loss)</h3>${tbl(["Stat","Lines","Model","DraftKings","Final","Model weight"],Object.entries(B.probability.byStat).filter(([,v])=>v).map(([k,v])=>[LBL[k]||k,v.n,v.model.logLoss,v.market.logLoss,v.final.logLoss,String((B.blendNow[k]||{}).c||0)]))}
      <h3>Projection error by model (average miss, bias)</h3>${tbl(["Stat","A history","B matchup","C opportunity","D boosted","Ensemble"],Object.entries(B.projection).map(([k,v])=>[LBL[k]||k,...["A","B","C","D","F"].map(m=>`${v[m].mae} <small>${v[m].bias>0?"+":""}${v[m].bias}</small>`)]))}
      <p class="hint">Ensemble weights are chosen on games Model D never trained on (stacking). Current weights: ${Object.entries(B.ensembleWeights||{}).map(([k,v])=>`${LBL[k]} A ${v.A}, B ${v.B}, C ${v.C}, D ${v.D}`).join("; ")}.</p>
      <h3>Does rank predict results?</h3>${tbl(["List","Picks","ROI","CLV"],[["Board order, top 3",B.rankCheck.calibratedEv.top3.n,ciTxt(B.rankCheck.calibratedEv.top3.roi),ciTxt(B.rankCheck.calibratedEv.top3.clv)],["Board order, 4-10",B.rankCheck.calibratedEv.rest.n,ciTxt(B.rankCheck.calibratedEv.rest.roi),ciTxt(B.rankCheck.calibratedEv.rest.clv)],...(B.rankCheck.calibratedChance?[["Calibrated chance, top 3",B.rankCheck.calibratedChance.top3.n,ciTxt(B.rankCheck.calibratedChance.top3.roi),ciTxt(B.rankCheck.calibratedChance.top3.clv)],["Calibrated chance, 4-10",B.rankCheck.calibratedChance.rest.n,ciTxt(B.rankCheck.calibratedChance.rest.roi),ciTxt(B.rankCheck.calibratedChance.rest.clv)]]:[]),["Model alone, top 3",B.rankCheck.modelOnly.top3.n,ciTxt(B.rankCheck.modelOnly.top3.roi),ciTxt(B.rankCheck.modelOnly.top3.clv)],["Model alone, 4-10",B.rankCheck.modelOnly.rest.n,ciTxt(B.rankCheck.modelOnly.rest.roi),ciTxt(B.rankCheck.modelOnly.rest.clv)]])}
      <p class="hint">${(()=>{const sep=x=>x&&x.top3.roi.n&&x.rest.roi.n&&(x.top3.roi.lo>x.rest.roi.hi||x.top3.roi.hi<x.rest.roi.lo);const C=B.rankCheck.calibratedChance;
        return `${C?`The Pregame Top 10 is ranked by calibrated chance (${C.all.n} walk-forward picks: ROI ${ciTxt(C.all.roi)}). `:""}${[["calibrated chance",C],["Board",B.rankCheck.calibratedEv],["model alone",B.rankCheck.modelOnly]].filter(([,x])=>x).map(([n,x])=>`${n} order ${sep(x)?"does":"does not yet"} separate the top 3 from ranks 4-10 beyond the 95% intervals`).join("; ")}.`})()}</p>`}
  if(A&&A.ledger){const W=A.ledger.windows,SM=A.sample,LB={last10:"Last 10",last25:"Last 25",last50:"Last 50",last100:"Last 100",days7:"Last 7 days",days14:"Last 14 days",days30:"Last 30 days",season:"Season",allTime:"All time"};
    const ci2=c=>c?` <small>(95%: ${c[0]} to ${c[1]})</small>`:"";
    h+=`<h2>Live record</h2><p class="hint">Every prop Sharpline projected before tip, frozen and graded after the game (never edited). Trend: ${esc(A.trend.label)}.</p>
    ${SM&&SM.warning?`<div class="ai-head bad"><b>${esc(SM.warning)}</b></div>`:""}
    ${A.ledger.graded?`<div class="ai-tbl"><table><tr><th>Window</th><th>Slates</th><th>Sides</th><th>Record</th><th>Win rate</th><th>ROI</th><th>Model said</th></tr>${Object.keys(LB).map(k=>{const s=W[k];if(!s||!s.n)return"";
      if(s.sameAs)return`<tr class="dim"><td>${LB[k]}</td><td colspan="6">same ${s.n} picks as ${LB[s.sameAs].toLowerCase()} (no extra data yet)</td></tr>`;
      return`<tr${s.oneSlate?' class="dim"':""}><td>${LB[k]}${s.oneSlate?" <small>(one slate)</small>":""}</td><td>${s.slates}</td><td>${s.n}</td><td>${s.won}-${s.lost}</td><td>${s.winPct??"–"}%${ci2(s.winCi)}</td><td>${s.roi==null?"–":(s.roi>0?"+":"")+s.roi+"%"}${ci2(s.roiCi)}</td><td>${s.predicted??"–"}%</td></tr>`}).join("")}</table></div>
      <p class="hint">Greyed rows add nothing yet: a pick-count window inside a single slate is one night's noise, and a date window with the same picks as a shorter one is repeated.</p>`:`<p class="hint">Records start after the first graded slate.</p>`}`}
  const gm=(G,sp)=>G&&G.markets&&G.points?`<h3>${sp}</h3><p class="hint">${G.tested} games tested walk-forward against the closing line (half-life ${G.hl} games, chosen on the first half only).</p>${tbl(["Market","Games","Model","DraftKings","Final"],Object.entries(G.markets).filter(([,v])=>v.n).map(([k,v])=>[k==="ml"?"Moneyline":k[0].toUpperCase()+k.slice(1),v.n,v.model.logLoss,v.market.logLoss,v.final.logLoss]))}
    <p class="hint">Total points: model average miss ${G.points.totalModel.mae} (bias ${G.points.totalModel.bias}), closing total ${G.points.totalMarket.mae}. Margin: model ${G.points.marginModel.mae}, closing spread ${G.points.marginMarket.mae}.</p>`:"";
  h+=`<h2>Game model</h2><p class="hint">Team offense and defense ratings from scores, adjusted for regulars who are out or doubtful (no rest or lineups). The market is the prior; a card shows a large-disagreement warning instead of chances beyond 8 points on a total, 5 on a spread or 15 points of win chance.</p>${gm(GN,"NBA")}${gm(GF,"NFL")}`;
  h+=nflBacktestHTML(NB);
  if(R){h+=`<h2>Model versions</h2><p class="hint">A change ships only if it improves walk-forward log loss on at least 3 held-out weeks, with the 95% interval below zero. Parameter details are in CHANGELOG.md in the repository.</p>
    ${tbl(["Version","Created","Why"],R.versions.slice().reverse().map(v=>[v.id+(v.id===R.current?" (live)":""),new Date(v.created).toLocaleString([],{month:"short",day:"numeric",hour:"numeric",minute:"2-digit",timeZoneName:"short"}),esc(/^changed /.test(v.reason)?"Parameter update (details in CHANGELOG.md)":v.reason.replace(/\(.*$/,"").replace(/:.*$/,""))+(v.evidence&&v.evidence.note?`<br><small>${esc(v.evidence.note)}</small>`:"")]))}
    ${R.lastRun?`<p class="hint">Last check ${ago(R.lastRun.date)}: ${esc(R.lastRun.result||"")}.</p>`:""}`}
  h+=`<h2>Data sources</h2><ul class="meth-l"><li>ESPN's free feeds: scoreboard, injuries, box scores, game logs, and DraftKings' prices (the only book in the free feed).</li><li>Prices you enter or scan from your own book.</li><li>Nothing is invented: when a number is missing, the app says so.</li></ul>
    <h2>Glossary</h2><ul class="meth-l">${Object.values(window.GLOSS||{}).map(v=>`<li>${esc(v)}</li>`).join("")}</ul></div>`;
  el.innerHTML=h}
/* ---------- NFL props: the walk-forward backtest (scripts/nfl-wf.mjs, data/nfl/backtest-report.json) ---------- */
function nflBacktestHTML(NB){if(!NB||!NB.stats)return"";const L2={pYds:"Passing yards",cmp:"Completions",att:"Pass attempts",pTD:"Passing TDs",int:"Interceptions",pRYds:"Pass + rush yards",car:"Rush attempts",rYds:"Rushing yards",rLng:"Longest rush",rec:"Receptions",recYds:"Receiving yards",recLng:"Longest reception",rRecYds:"Rush + rec yards",kPts:"Kicking points",fgM:"Field goals made",xpM:"Extra points made"};
  const hr=(x,lo,hi)=>x==null?"–":`${pc(x)}${lo!=null?` <small>(${(100*lo).toFixed(0)}-${(100*hi).toFixed(0)})</small>`:""}`;
  const rows=Object.entries(NB.stats).sort((a,b)=>(b[1].trusted?1:0)-(a[1].trusted?1:0)||(b[1].new.dev.hit||0)-(a[1].new.dev.hit||0));
  const tr=rows.filter(([,v])=>v.trusted).map(([k])=>L2[k]||k);
  /* calibration over every stat: predicted vs actual over rate by 5% bucket (walk-forward, before the holdout) */
  const cal={};rows.forEach(([,v])=>(v.calibration||[]).forEach(c=>{const k=c.lo.toFixed(2),o=cal[k]||(cal[k]={lo:c.lo,hi:c.hi,n:0,p:0,a:0});o.n+=c.n;o.p+=c.pred*c.n;o.a+=c.actual*c.n}));
  const C=NB.clv&&NB.clv.strict&&NB.clv.strict.total,G=NB.game;
  return`<h2>NFL props backtest</h2><p class="hint">Weekly walk-forward: each week is predicted with everything fitted on earlier weeks only, scored from week ${NB.startWeek}. Weeks ${NB.holdoutWeeks.join(", ")} are a locked holdout, never used to fit or choose anything, scored once. ESPN's NFL props have no prices, so results are hit rates against DraftKings' line (52.4% breaks even at −110). A stat is trusted only if its hit rate survives a Benjamini-Hochberg correction at 10% across all stats and its hit rate stays at 52.4% or better both on the holdout and with its single best week removed. Every other stat shows No lean. Updated ${ago(NB.updated)}, model version ${NB.version}.</p>
    <div class="ai-head ${tr.length?"good":"bad"}"><b>${tr.length?"Trusted: "+tr.join(", "):"No NFL stat is trusted right now"}</b><span>Brier${q("brier")} lower is better; a coin flip scores ${(1/4).toFixed(3)}. Hit rate is the side the model picked (|chance − 50%| ≥ 3 points), with its 95% interval.</span></div>
    ${tbl(["Stat","Lines scored","Brier","Picked side","Holdout","Trusted"],rows.map(([k,v])=>[L2[k]||k,v.new.dev.n,v.new.dev.brier,v.new.dev.picks?`${hr(v.new.dev.hit,v.new.dev.hitLo,v.new.dev.hitHi)} of ${v.new.dev.picks}`:"no picks",v.new.holdout.picks?`${pc(v.new.holdout.hit)} of ${v.new.holdout.picks}`:"–",v.trusted?"<b class='pos'>yes</b>":esc(v.why)]))}
    <h3>Calibration, all stats (over side)</h3>${tbl(["Model said","Lines","Predicted","Actual"],Object.values(cal).sort((a,b)=>a.lo-b.lo).map(c=>[`${Math.round(c.lo*100)}-${Math.round(c.hi*100)}%`,c.n,pc(c.p/c.n),pc(c.a/c.n)]))}
    ${C&&C.n?`<p class="hint">Line movement: on ${C.n.toLocaleString()} lines that moved between open and kickoff, the model's side at the opening line matched where the line went ${pc(C.balanced)} of the time (balanced over moves up and down; 50% = no information). That is information the closing line already holds, which is why most stats show no edge at the closing line.</p>`:""}
    ${G&&G.candidates?`<h3>NFL game model vs DraftKings' close (log loss, walk-forward ${G.seasons[0]}-${G.seasons.at(-1)})</h3>${tbl(["Model","Spread","Total","Moneyline"],G.candidates.map(c=>[esc(c.name),...["spread","total","ml"].map(k=>{const m=c.markets[k];return`${m.dev.model} <small>vs ${m.dev.market}</small>`})]))}<p class="hint">${esc(G.decision)}.</p>`:""}`}
/* ---------- add a Top 10 pick to the bet slip (Dec 5 2026) ----------
   One button per card; one pick tracks as a straight bet, two or more as a parlay. Odds start at DraftKings' price; edit them
   in the slip to your book's. */
const PICKS={};
function gameOfId(gid){const E=window.ENG&&(ENG.games||[]).find(g=>String(g.id)===String(gid));if(E)return{G:{home:E.home,away:E.away}};
  if(typeof SNAP==="undefined"||!window.LIVE||!LIVE.ev)return null;const gi=Object.keys(LIVE.ev).find(k=>LIVE.ev[k]&&String(LIVE.ev[k].id)===String(gid));return gi!=null?{G:SNAP[+gi],e:LIVE.ev[gi]}:null}
function legProp(x){const g=gameOfId(x.gid),st=LBL[x.st]||x.st,side=x.side==="o"?"Over":"Under",ab=(typeof STAT!=="undefined"&&STAT[st])||st;
  return{key:"xp:"+x.id,name:x.name,pick:`${side} ${x.line} ${ab}`,game:g?`${g.G.away} @ ${g.G.home}`:`${x.team||""} vs ${x.opp||""}`,mkt:st,odds:x.price,p:x.p,ev:x.ev,
    spec:{kind:"prop",player:x.name,stat:st,line:x.line,side:x.side},evid:x.gid,home:g?g.G.home:null,away:g?g.G.away:null,tm:x.team,ath:x.ath,date:(window.ENG&&ENG.date)||null,src:"Prop Top 10"}}
function legGameNfl(c){const e=window.NFL&&NFL.N&&(NFL.N.events||[]).find(x=>String(x.id)===String(c.gid));if(!e)return{};const t=c.side==="home"?e.home:c.side==="away"?e.away:null;
  const spec=c.mkt==="total"?{sport:"nfl",kind:"tot",ev:e.id,line:c.line,side:c.side==="over"?"o":"u"}:{sport:"nfl",kind:c.mkt==="ml"?"ml":"sp",ev:e.id,team:t.id,teamName:t.name,line:c.mkt==="spread"?c.line:null};
  return{key:"xg:"+c.id,sport:"nfl",name:c.mkt==="total"?`${e.away.ab} @ ${e.home.ab}`:t.name,pick:gPick(c).replace(" to win"," ML"),game:`${e.away.ab} @ ${e.home.ab}`,tip:e.date,mkt:GMK[c.mkt],odds:c.price,p:c.p,ev:c.ev,spec,evid:e.id,home:e.home.name,away:e.away.name,
    date:new Date(e.date).toLocaleDateString("en-CA"),src:"NFL Game Top 10"}}
function legGame(c){if((c.sport||GSP)==="nfl")return legGameNfl(c);const g=gameOfId(c.gid);
  const team=!g?null:c.side==="home"?g.G.home:c.side==="away"?g.G.away:null,spec=c.mkt==="ml"?{kind:"ml",team}:c.mkt==="spread"?{kind:"sp",team,line:c.line}:{kind:"tot",line:c.line,side:c.side==="over"?"o":"u"};
  return{key:"xg:"+c.id,name:c.mkt==="total"?`${c.away} @ ${c.home}`:team,pick:gPick(c).replace(" to win"," ML"),game:`${c.away} @ ${c.home}`,mkt:GMK[c.mkt],odds:c.price,p:c.p,ev:c.ev,spec,evid:c.gid,
    home:g?g.G.home:null,away:g?g.G.away:null,date:(window.ENG&&ENG.date)||null,src:"Game Top 10"}}
function slipBtn(kind,id){const k=(kind==="p"?"xp:":"xg:")+id,on=window.TR2&&TR2.hasKey&&TR2.hasKey(k);return`<button class="addbtn leg t10add ${on?"in":""}" data-t10slip="${kind}|${esc(id)}">${on?"✓ In bet slip":"+ Add to bet slip"}</button>`}
document.addEventListener("click",e=>{const b=e.target.closest("[data-t10slip]");if(!b||!window.TR2)return;const v=b.dataset.t10slip,k=v.slice(0,1),x=PICKS[v];if(!x)return;
  const R=k==="p"?legProp(x):legGame(x);if(!R.home&&!R.away){toast("Tonight's games are still loading; try again in a moment");return}const on=TR2.toggleLeg(R);b.classList.toggle("in",on);b.textContent=on?"✓ In bet slip":"+ Add to bet slip"});
/* ---------- Game Top 10 (Dec 5 2026): the game model's favorite sides, frozen and graded like the prop Top 10 ----------
   data/engine/gametop/DATE.json (frozen, permanent), latest.json (today's draft), record.json; results in data/engine/gameresults. */
const GMK={spread:"Spread",total:"Total",ml:"Moneyline"};
const sgn=v=>v>0?"+"+v:String(v);
function gPick(c){const tm=c.side==="home"?c.home:c.away;return c.mkt==="spread"?`${tm} ${sgn(c.line)}`:c.mkt==="ml"?`${tm} to win`:`${c.side==="over"?"Over":"Under"} ${c.line}`}
const uTxt=u=>(u>0?"+":u<0?"−":"")+Math.abs(u).toFixed(2);
const roiTxt=x=>x.roi==null?"–":`${x.roi>=0?"+":""}${(x.roi*100).toFixed(1)}%${x.roiLo!=null?` (95% range ${(x.roiLo*100).toFixed(1)}% to ${x.roiHi>=0?"+":""}${(x.roiHi*100).toFixed(1)}%)`:""}`;
function gCard(c,r,live,sp){const need=decAm(1.02/c.p),dd=c.price>0?1+c.price/100:1+100/Math.abs(c.price),ok=dd>=1.02/c.p,tip=c.tip?new Date(c.tip).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"}):"";
  const res=r?r.res:null;
  return`<div class="top lean gt-card ${res||""}"><div class="rank${c.rank>=10?" r2":""}">${c.rank||""}</div><div class="kind"><span class="lean-tag">${GMK[c.mkt]}</span>${c.big?` <span class="lean-tag gt-big">Big disagreement</span>`:""}${res?` <span class="gt-res ${res}">${res==="W"?"✓ Won":res==="L"?"✕ Lost":"Push"}${r.score?` · ${esc(c.away)} ${r.score[1]}, ${esc(c.home)} ${r.score[0]}`:""}</span>`:""}</div>
    <h3 style="margin:4px 0">${esc(gPick(c))}</h3><div class="hint" style="margin:0">${esc(c.away)} @ ${esc(c.home)}${tip?" · "+tip:""} · model: ${esc(c.away)} ${c.as??"–"}, ${esc(c.home)} ${c.hs??"–"}</div>
    <div class="fairwrap"><div class="fairrow"><div><small>Fair price</small><b>${am(c.fair)}</b></div><div class="bet"><small>Bet at</small><b>${am(need)}</b></div><div><small>${live?"DraftKings now":"DraftKings at save"}</small><b class="${ok?"ok":"no"}">${am(c.price)}</b></div></div>
      <div class="gt-read ${ok?"ok":"no"}">${ok?(Math.abs(dd-1.02/c.p)<1e-9?"DraftKings is right at your bet-at price":"DraftKings was better than your bet-at price"):"Price has moved past bet-at, skip"}</div>
      <div class="fairnote">Model chance ${pc(c.p)}${modelOnly(c.mkt)?` <span class="gt-mo">Model only, not proven vs market${q("gtModelOnly")}</span>`:""}${c.qbOut?`. Includes the backup-QB adjustment for ${esc(c.qbOut.join(", "))}`:""}${c.injOut?`. Adjusted for players out: ${esc(c.injOut.join(", "))}`:""}${c.big?`. The model is far off the market here (${esc(c.big)}); it may be missing injury or lineup news.`:"."}</div>${res?"":(PICKS["g|"+c.id]={...c,sport:sp||GSP},`<div class="t10act">${slipBtn("g",c.id)}</div>`)}</div></div>`}
/* the same honesty rule as the Methodology page: while the game model's walk-forward log loss is worse than the market's
   and no model term passed its test, its chance is labeled as the model alone */
let GMNOW=null;const modelOnly=mkt=>{const m=GMNOW&&GMNOW.markets&&GMNOW.markets[mkt];if(!m)return true;return!m.trusted||!(m.model&&m.market&&m.model.logLoss<=m.market.logLoss)};
/* each render captures its sport and a token; only the latest render for the current sport may write (fast NBA/NFL switches) */
let GSP="nba",GTOK=0;const gDir=sp=>sp==="nfl"?"gametop-nfl":"gametop",rDir=sp=>sp==="nfl"?"gameresults-nfl":"gameresults",dayW=sp=>sp==="nfl"?"game days":"nights";
const gStale=(tok,sp)=>(tok!=null&&tok!==GTOK)||(typeof SPORT!=="undefined"&&SPORT!==sp);
async function renderGameTop(el,sport){const sp=sport==="nfl"?"nfl":"nba",tok=++GTOK;GSP=sp;el.innerHTML=`<div class="hint">Loading…</div>`;const today=new Date().toLocaleDateString("en-CA",{timeZone:"America/New_York"});
  const [F,D,REC,GM]=await Promise.all([J(`data/engine/${gDir(sp)}/${today}.json`),J(`data/engine/${gDir(sp)}/latest.json`),J(`data/engine/${gDir(sp)}/record.json`),get("gm_"+sp,`data/${sp}/gamemodel.json`)]);if(gStale(tok,sp))return;
  const T=F||(D&&D.date===today?D:null),R=F?await J(`data/engine/${rDir(sp)}/${today}.json`)||{}:{},bt=GM&&GM.top10Backtest;if(gStale(tok,sp))return;
  GMNOW=GM;
  const rec=REC&&REC.top10&&REC.top10.n?`<div class="t10p-sum" style="margin-bottom:8px"><div><small>Saved Top 10${q("gtSaved")}</small><b class="tk-n">${REC.top10.W}-${REC.top10.L}${REC.top10.PV?"-"+REC.top10.PV:""}</b></div><div><small>Units</small><b class="tk-n ${REC.top10.units>0?"pos":REC.top10.units<0?"neg":""}">${uTxt(REC.top10.units)}</b></div>${REC.allPredictions&&REC.allPredictions.W!=null?`<div><small>Every game pick${q("gtAll")}</small><b class="tk-n">${REC.allPredictions.W}-${REC.allPredictions.L}</b></div>`:""}</div>`:"";
  const btRow=bt&&bt.top10?`<div class="t10p-sum gt-bt"><div><small>Backtest</small><b class="tk-n">${bt.top10.W}-${bt.top10.L}</b></div><div><small>Units</small><b class="tk-n ${bt.top10.units>0?"pos":bt.top10.units<0?"neg":""}">${uTxt(bt.top10.units)}</b></div><div><small>ROI</small><b class="tk-n">${bt.top10.roi==null?"–":(bt.top10.roi>=0?"+":"")+(bt.top10.roi*100).toFixed(1)+"%"}</b></div></div>`:"";
  el.innerHTML=`<p class="gt-intro">The game model's favorite sides. Not tested bets. <button class="lnk" data-gthow="1">How this works</button></p>${btRow}
    <div class="gt-how" hidden><p class="hint" style="margin:6px 2px 10px">In each game the side of the spread, total and moneyline where the model's chance beats DraftKings' price by the most, from team ratings (no rest or lineups${GSP==="nba"?", adjusted for regulars who are out or doubtful":""}${GSP==="nfl"?", except a backup-QB adjustment when a team's usual starter is out or doubtful":""}). ${bt?`Backtest on ${bt.nights} earlier ${dayW(sp)} (${bt.first} to ${bt.last}, ${bt.prices}): ${bt.top10.W}-${bt.top10.L}, ${uTxt(bt.top10.units)} units, ROI ${roiTxt(bt.top10)}. The range includes losing money.`:""} Bet one only if your book pays the "Bet at" price or better.</p></div>
    ${rec}
    <p class="hint" style="margin:0 2px 10px">${T?(F?`Saved permanently ${ago(F.frozen)}${F.late?" (late: games already started were left out)":""}. Graded the morning after.`:"Today's draft; it's saved at the first run within 6 hours of the first tip."):(GSP==="nfl"?"No NFL games today; picks appear on game days once DraftKings posts lines.":"No game picks yet today; they appear once DraftKings posts lines.")}</p>
    ${T&&T.list.length?T.list.map(c=>gCard(c,R[c.id],!F,sp)).join(""):""}
    <div id="gtPast"></div>`;
  gPast(today,sp,tok)}
document.addEventListener("click",e=>{const b=e.target.closest("[data-gthow]");if(!b)return;const d=b.closest("p").parentElement.querySelector(".gt-how");if(d){d.hidden=!d.hidden;b.textContent=d.hidden?"How this works":"Hide"}});
let GPAST=null;
async function gFind(from,dir,sp){for(let i=1;i<=21;i++){const d=dShift(from,dir*i);const T=await J(`data/engine/${gDir(sp)}/${d}.json`);if(T&&T.list&&T.list.length)return{d,T}}return null}
async function gPast(today,sp,tok){const el=document.getElementById("gtPast");if(!el)return;const n=await gFind(today,-1,sp);if(gStale(tok,sp))return;GPAST={today,sp};
  if(!n){el.innerHTML=`<div class="eyebrow tk-h" style="margin:24px 4px 6px">Past ${dayW(sp)}</div><p class="hint">No earlier saved game picks yet. Results start with the first saved ${sp==="nfl"?"game day":"night"}.</p>`;return}gNight(n.d,n.T,sp,tok)}
async function gNight(d,T,sp,tok){sp=sp||(GPAST&&GPAST.sp)||GSP;const el=document.getElementById("gtPast");if(!el)return;const R=await J(`data/engine/${rDir(sp)}/${d}.json`)||{};if(gStale(tok,sp))return;
  const rs=T.list.map(c=>R[c.id]||null),g=rs.filter(r=>r&&(r.res==="W"||r.res==="L")),W=g.filter(r=>r.res==="W").length,u=rs.reduce((a,r)=>a+(r&&r.pl||0),0),pend=rs.filter(r=>!r).length;
  const older=await gFind(d,-1,sp),nw0=dShift(d,1)<GPAST.today?await gFind(d,1,sp):null,nw=nw0&&nw0.d<GPAST.today?nw0:null;
  el.innerHTML=`<div class="t10p-h"><div class="eyebrow tk-h" style="margin:0">Past ${dayW(sp)}</div><div class="t10p-nav"><button data-gtd="${older?older.d:""}" ${older?"":"disabled"} aria-label="Earlier night">‹</button><b>${dNice(d)}</b><button data-gtd="${nw?nw.d:""}" ${nw?"":"disabled"} aria-label="Later night">›</button></div></div>
    <div class="t10p-sum"><div><small>Record</small><b class="tk-n">${W}-${g.length-W}</b></div><div><small>Units</small><b class="tk-n ${u>0?"pos":u<0?"neg":""}">${uTxt(u)}</b></div><div><small>Picks</small><b class="tk-n">${T.list.length}</b></div></div>
    <p class="hint" style="margin:6px 2px 10px">1 unit flat at the listed price.${pend?` ${pend} not graded yet.`:""}</p>
    <div class="t10p-list">${T.list.map((c,i)=>{const r=rs[i],res=r?r.res:null;return`<div class="t10p-row ${res||"pend"}"><span class="t10p-rk">${c.rank||""}</span><span class="t10p-pk"><b>${esc(gPick(c))}</b> ${esc(c.away)} @ ${esc(c.home)} <span class="t10p-pr">${am(c.price)}</span></span><span class="t10p-act">${r&&r.score?r.score[1]+"-"+r.score[0]:"–"}</span><span class="t10p-res">${res==="W"?"✓":res==="L"?"✕":res==="P"?"Push":"…"}</span></div>`}).join("")}</div>`}
document.addEventListener("click",async e=>{const b=e.target.closest("[data-gtd]");if(!b||!b.dataset.gtd||!GPAST)return;const d=b.dataset.gtd,sp=GPAST.sp,T=await J(`data/engine/${gDir(sp)}/${d}.json`);if(T)gNight(d,T,sp)});
window.AIL={legProp,renderModelOnly,renderGameTop,renderMethodology,explorerHTML,profileBlock,engLines}})();
