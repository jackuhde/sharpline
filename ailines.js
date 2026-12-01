/* Sharpline AI Lines (NBA): Sharpline's own lines, the audited Pregame Top 10 and the model performance dashboard.
   Reads files the scheduled jobs publish: data/engine/lines/latest.json (independent lines + separate market check),
   top10/DATE.json (frozen list), results/DATE.json, reports/DATE.json, audit.json, backtest.json, models/registry.json.
   Nothing here is computed from a sportsbook price except the clearly labelled "Market check" boxes. */
(function(){"use strict";
const E=window.SLEngine,esc=s=>String(s==null?"":s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const st={tab:"lines",game:"all",stat:"pts",q:"",open:null,ex:{},D:null,T:null,A:null,B:null,R:null,rep:null,res:null,loading:false,err:null,t:0};
const STATS=["pts","reb","ast","tpm","pra","pr","pa","ra","stl","blk"],SHORT={pts:"PTS",reb:"REB",ast:"AST",tpm:"3PM",stl:"STL",blk:"BLK",pra:"PRA",pr:"P+R",pa:"P+A",ra:"R+A",sb:"S+B"};
const pc=v=>v==null?"–":(100*v).toFixed(v>=.995||v<=.005?1:0)+"%",am=v=>v==null?"–":v>0?"+"+v:String(v),sg=v=>v==null?"–":(v>=0?"+":"")+(100*v).toFixed(1)+"%";
const ago=t=>{if(!t)return"never";const m=Math.round((Date.now()-Date.parse(t))/6e4);return m<1?"just now":m<60?m+" min ago":m<1440?Math.round(m/60)+" h ago":Math.round(m/1440)+" days ago"};
const J=(p)=>fetch(p+(p.includes("?")?"&":"?")+"t="+Math.floor(Date.now()/3e5),{cache:"no-store"}).then(r=>r.ok?r.json():null).catch(()=>null);
const box=()=>document.getElementById("aiBody");
async function load(force){if(st.loading||(!force&&st.D&&Date.now()-st.t<5*6e4))return;st.loading=true;st.err=null;
  const [D,A,B,R]=await Promise.all([J("data/engine/lines/latest.json"),J("data/engine/audit.json"),J("data/engine/backtest.json"),J("data/engine/models/registry.json")]);
  st.D=D;st.A=A;st.B=B;st.R=R;st.t=Date.now();if(!D&&!B)st.err="Sharpline's line files couldn't be loaded. Check your connection and refresh.";
  if(D){const [T,res]=await Promise.all([J(`data/engine/top10/${D.date}.json`),J(`data/engine/results/${D.date}.json`)]);st.T=T;st.res=res}
  /* most recent postgame report: walk back up to 6 days */
  st.rep=null;for(let i=0;i<7&&!st.rep;i++){const d=new Date(Date.now()-i*864e5).toLocaleDateString("en-CA",{timeZone:"America/New_York"});st.rep=await J(`data/engine/reports/${d}.json`)}
  st.loading=false;render();if(typeof PF!=="undefined"&&PF.open&&typeof renderProfile==="function")renderProfile(true)}
function show(){const el=box();if(!el)return;if(typeof SPORT!=="undefined"&&SPORT==="nfl"){el.innerHTML=`<div class="hint" style="margin:14px 2px"><b style="color:var(--ink)">AI Lines are NBA only for now.</b> The independent engine is built on NBA box scores. Switch to NBA at the top to see them.</div>`;return}
  load();render()}
function tabs(){return`<div class="chips ai-tabs">${[["lines","AI Lines"],["top","Top 10"],["model","Model"]].map(([k,l])=>`<button class="chip ${st.tab===k?"on":""}" data-aitab="${k}">${l}</button>`).join("")}</div>`}
function render(){const el=box();if(!el)return;if(st.loading&&!st.D&&!st.B){el.innerHTML=tabs()+`<div class="hint" style="margin:14px 2px">Loading Sharpline's lines…</div>`;return}
  if(st.err){el.innerHTML=tabs()+`<div class="hint" style="margin:14px 2px">${esc(st.err)}</div>`;return}
  el.innerHTML=tabs()+(st.tab==="lines"?linesView():st.tab==="top"?topView():modelView())}

/* ---------- AI Lines ---------- */
function freshness(D){const stale=Date.now()-Date.parse(D.generated)>18*36e5,d=D.data||{};
  return`<div class="ai-fresh ${stale?"old":""}"><b>${stale?"Stale: ":""}Lines generated ${ago(D.generated)}</b> · model ${esc(D.version)} · box scores through ${esc(d.boxScoresThrough||"?")} · ${d.injuries==null?`<span class="ai-warn">injury report unavailable (confidence lowered)</span>`:`${d.injuries} on the injury report`} · DraftKings lines for ${d.linesSnapshot||0} games${d.complete===false?` · <span class="ai-warn">${d.missingYesterday} of last night's games not in the box scores yet: picks are not frozen until they are</span>`:""}</div>`}
function linesView(){const D=st.D;if(!D)return`<div class="hint" style="margin:14px 2px">No slate published yet. The engine runs before every NBA slate (noon to 9 PM Eastern).</div>`;
  const games=D.games||[];const gch=`<div class="chips">${[["all","All games"]].concat(games.map(g=>[g.id,`${g.awayAb||abOf(g.away)} @ ${g.homeAb||abOf(g.home)}`])).map(([k,l])=>`<button class="chip ${st.game===k?"on":""}" data-aigame="${k}">${esc(l)}</button>`).join("")}</div>`;
  const sch=`<div class="chips">${STATS.map(s=>`<button class="chip ${st.stat===s?"on":""}" data-aistat="${s}">${E.LABEL[s]}</button>`).join("")}</div>`;
  const q=st.q.trim().toLowerCase();const rows=[];games.filter(g=>st.game==="all"||g.id===st.game).forEach(g=>g.players.forEach(p=>{if(q&&!p.name.toLowerCase().includes(q))return;rows.push({g,p})}));
  rows.sort((a,b)=>(b.p.lines?b.p.lines[st.stat].mean:-1)-(a.p.lines?a.p.lines[st.stat].mean:-1));
  return`${freshness(D)}<p class="hint" style="margin:6px 2px 10px">Sharpline's own projection and fair line for every player, built only from box scores, minutes, matchups and team strength. No sportsbook number goes into them. The DraftKings box beside each line is a separate check.</p>
    ${gch}${sch}<input class="ai-search" data-aiq="1" placeholder="Search a player" value="${esc(st.q)}">
    <div class="ai-list">${rows.map(({g,p})=>playerRow(g,p)).join("")||`<div class="hint">No players match.</div>`}</div>`}
const abOf=n=>{const t=String(n||"").split(" ");return t.length>1?t[t.length-1].slice(0,3).toUpperCase():String(n||"").slice(0,3).toUpperCase()};
function playerRow(g,p){const k=p.ath+"|"+st.stat;if(p.out)return`<div class="ai-row out"><div class="ai-nm"><b>${esc(p.name)}</b><span>${esc(p.out)}</span></div><div class="ai-l">Out</div></div>`;
  const L=p.lines[st.stat],m=p.market&&p.market[st.stat],open=st.open===k;
  return`<div class="ai-row ${open?"on":""}" data-aiopen="${esc(k)}"><div class="ai-nm"><b>${esc(p.name)}</b><span>${p.home?"vs":"@"} ${p.home?(g.awayAb||abOf(g.away)):(g.homeAb||abOf(g.home))} · ${p.min} min proj${p.injury?` · <i class="ai-warn">${esc(p.injury)}</i>`:""}</span></div>
    <div class="ai-l"><small>AI line</small><b>${L.fair}</b></div><div class="ai-l"><small>Proj</small><b>${(+L.mean).toFixed(1)}</b></div>
    <div class="ai-l mk">${m?`<small>DK</small><b>${m.l}</b>`:`<small>DK</small><b>–</b>`}</div></div>${open?detail(g,p,st.stat):""}`}
function bars(pmf,line){const n=pmf.length,mx=Math.max(...pmf),w=300/n;return`<svg class="ai-pmf" viewBox="0 0 300 70" preserveAspectRatio="none">${pmf.map((v,i)=>`<rect x="${(i*w).toFixed(1)}" y="${(66-60*v/mx).toFixed(1)}" width="${Math.max(1,w-1).toFixed(1)}" height="${(60*v/mx).toFixed(1)}" class="${i>line?"o":"u"}"/>`).join("")}<line x1="${((line+.5)*w).toFixed(1)}" x2="${((line+.5)*w).toFixed(1)}" y1="0" y2="70"/></svg>`}
function exHTML(L,line){const x=E.probAt(L.pmf,line),n=x.over+x.under||1,fo=E.fairOdds(L.pmf,line);
  return`<div class="ai-exo"><div><small>Over ${line}</small><b>${pc(x.over)}</b><span>fair ${am(fo.over)}</span></div><div><small>Under ${line}</small><b>${pc(x.under)}</b><span>fair ${am(fo.under)}</span></div>${x.push>.0005?`<div><small>Push</small><b>${pc(x.push)}</b><span>on ${line}</span></div>`:""}</div>${bars(L.pmf,line)}`}
function detail(g,p,s){const L=p.lines[s],m=p.market&&p.market[s],key=p.ath+"|"+s,ex=st.ex[key]??L.fair,hi=Math.max(L.p90+3,L.fair+4);
  const cell=(k,v)=>`<div class="st"><div class="k">${k}</div><div class="v">${v}</div></div>`;
  return`<div class="ai-det"><div class="eyebrow">Sharpline's line · independent</div>
    <div class="stats">${cell("Projection",(+L.mean).toFixed(1))}${cell("Median",L.median)}${cell("Fair line",L.fair)}</div>
    <div class="stats">${cell("80% range",`${L.p10} to ${L.p90}`)}${cell(`Over ${L.fair}`,`${pc(L.pOver)} · ${am(L.odds.over)}`)}${cell("Confidence",L.conf.lv)}</div>
    <div class="ai-exw"><label>Try any line: <b data-aiexv="${esc(key)}">${ex}</b></label><input type="range" min="0.5" max="${hi+.5}" step="0.5" value="${ex}" data-aiex="${esc(key)}">
      <div data-aiexo="${esc(key)}">${exHTML(L,ex)}</div></div>
    <details class="tdet"><summary>How the models see it</summary><ul>
      <li><b>A, history:</b> ${L.models.A} · <b>B, matchup:</b> ${L.models.B} · <b>C, opportunity:</b> ${L.models.C} · <b>D, boosted:</b> ${L.models.D} · <b>Ensemble:</b> ${L.models.F}</li>
      <li><b>Minutes:</b> ${p.min} projected (opportunity model ${p.minC}), typical swing ±${p.sdMin}. ${p.games} games this season.</li>
      <li><b>Spread:</b> standard deviation ${L.sd}. ${L.conf.why.length?"Confidence lowered: "+esc(L.conf.why.join("; "))+".":"No data gaps found."}</li>
      ${L.conf.disagree>.07?`<li><b>Model disagreement:</b> the four models differ by ${(100*L.conf.disagree).toFixed(0)}% on the log scale, so confidence is lower.</li>`:""}</ul></details>
    ${m?marketBox(m,s):`<div class="ai-mk"><div class="eyebrow">Market check</div><p class="hint">No DraftKings line for this stat yet.</p></div>`}</div>`}
function marketBox(m,s){const g=m.grade;
  return`<div class="ai-mk"><div class="eyebrow">Market check · DraftKings</div>
    <div class="stats"><div class="st"><div class="k">Line</div><div class="v">${m.l} · O ${am(m.o)} / U ${am(m.u)}</div></div><div class="st"><div class="k">Book's no-vig over</div><div class="v">${pc(m.pMkt)}</div></div><div class="st"><div class="k">Sharpline over at ${m.l}</div><div class="v">${pc(m.pAi)}</div></div></div>
    <p class="hint" style="margin:8px 0 0">Sharpline's fair line is ${m.fairVsBook===0?"the same as":Math.abs(m.fairVsBook)+(m.fairVsBook>0?" above":" below")} the book's. If Sharpline's own chance were right, ${m.ai.side==="o"?"Over":"Under"} ${m.l} at ${am(m.ai.price)} would return ${sg(m.ai.ev)}.
    ${m.k>0?`Blended with the market at the weight earned in testing (${m.k}), the best side returns ${sg(m.ev)}.`:`<b style="color:var(--ink)">Out-of-sample testing hasn't shown Sharpline beating the book on ${esc(E.LABEL[s])}</b>, so the market check trusts the book's price: expected return at the book's own chance is ${sg(m.ev)}.`}</p>
    <div style="margin-top:8px">${g?`<span class="grade g-${g}">${g}</span> `:""}<span class="hint">${esc((m.why||[]).join("; ")||`expected return ${sg(m.ev)} at the book's price`)}</span></div></div>`}

/* ---------- Top 10 ---------- */
function topView(){const D=st.D,T=st.T,A=st.A,R=st.res||{},list=T?T.list:(D&&D.top10)||[],frozen=!!T;
  const row=x=>{const r=R["top:"+x.id];return`<div class="top ai-top"><div class="rank">${x.rank}</div><div>
    <h3 style="margin:0">${esc(x.name)} ${x.side==="o"?"Over":"Under"} ${x.line} ${esc(E.LABEL[x.st])} <span class="hint">${am(x.price)}</span></h3>
    <div class="hint">Sharpline ${pc(x.p)} vs book ${pc(x.pMkt)} · projection ${x.proj} · fair line ${x.fair} · ${esc(x.conf)} confidence · ${x.grade?`grade <span class="grade g-${x.grade}">${x.grade}</span>`:"no grade"} ${x.bet?"· <b style='color:var(--over)'>bet</b>":"· watch only"}</div>
    ${r?`<div class="ai-res ${r.res}">${{W:"Won",L:"Lost",P:"Push",V:"Void"}[r.res]} · finished ${r.act??"–"} · ${esc(r.why)}${r.clv!=null?` · CLV ${sg(r.clv)}`:""}</div>`:`<div class="ai-res">Pending</div>`}</div></div>`};
  const rep=st.rep,W=A&&A.top10&&A.top10.windows;
  return`<p class="hint" style="margin:10px 2px">The Pregame Top 10 is Sharpline's ten strongest opinions of the day: biggest gap between its own chance and the price, one per player, only sides close to 50/50 (40% to 60%, about -150 to +150). It's saved permanently ${frozen?"(this list was frozen "+ago(T.frozen)+")":"3 hours before the first tip (this is today's draft)"}. A pick only counts as a bet if it also passes the market check (grade B or better); everything is graded either way.</p>
    ${list.length?list.map(row).join(""):`<div class="hint">No Top 10 yet for ${esc(D?D.date:"today")}.</div>`}
    ${T&&T.revisions&&T.revisions.length?`<p class="hint">${T.revisions.length} later revision${T.revisions.length>1?"s":""} recorded separately; the original above never changes.</p>`:""}
    ${rep?reportHTML(rep):""}
    ${W?`<div class="eyebrow tk-h">Top 10 record</div>${winTable(W,["days7","days14","days30","last50slates","season","allTime"],{days7:"Last 7 days",days14:"Last 14 days",days30:"Last 30 days",last50slates:"Last 50 slates",season:"Season",allTime:"All time"})}
      <div class="eyebrow tk-h">Is the ranking working?</div>${cmpTable([["Rank 1",A.top10.rank1],["Ranks 2-10",A.top10.ranks2to10],["Top 3",A.top10.top3],["Ranks 4-10",A.top10.bottom7],["Top 5",A.top10.top5],["Ranks 6-10",A.top10.bottom5],["Passed market check",A.top10.bets],["Watch only",A.top10.notBets],["High confidence",A.top10.highConf],["Other confidence",A.top10.otherConf]])}
      <div class="eyebrow tk-h">By rank</div>${cmpTable(Object.entries(A.top10.byRank||{}).sort((a,b)=>+a[0]-+b[0]).map(([k,v])=>["#"+k,v]))}
      ${diagList(A.top10.diagnostics)}`:""}
    ${st.B&&st.B.top10?`<div class="eyebrow tk-h">Backtest replay (not live picks)</div><p class="hint">The same Top 10 rule replayed walk-forward on ${st.B.top10.days} past slates at DraftKings' opening prices: ${rec(st.B.top10.all)}. Top 3: ${rec(st.B.top10.top3)}. Ranks 4-10: ${rec(st.B.top10.bottom7)}. A replay is evidence, not a track record.</p>`:""}`}
const rec=s=>s&&s.n?`${s.won}-${s.lost}${s.push?"-"+s.push:""}, ${s.roi>0?"+":""}${s.roi}% ROI${s.clv!=null?`, CLV ${s.clv>0?"+":""}${s.clv}%`:""} (n ${s.n})`:"no graded picks yet";
function reportHTML(r){return`<div class="eyebrow tk-h">Postgame report · ${esc(r.date)}</div><div class="ai-rep">
  <p><b>${rec(r.summary)}</b>. Predicted win rate ${r.predictedWin??"–"}%, actual ${r.summary.winPct??"–"}%. Average projection error ${r.summary.mae??"–"}.</p>
  <ul>${r.lessons.map(l=>`<li>${esc(l)}</li>`).join("")}</ul>
  ${r.bestCalls.length?`<p class="hint"><b>Best calls:</b> ${r.bestCalls.map(x=>`${esc(x.name)} ${x.side==="o"?"o":"u"}${x.line} ${esc(x.st)} (${x.act}): ${esc(x.why)}`).join(" · ")}</p>`:""}
  ${r.worstMisses.length?`<p class="hint"><b>Misses:</b> ${r.worstMisses.map(x=>`${esc(x.name)} ${x.side==="o"?"o":"u"}${x.line} ${esc(x.st)} (${x.act}): ${esc(x.why)} [${esc(x.cat)}]`).join(" · ")}</p>`:""}</div>`}
function winTable(W,keys,lab){return`<div class="ai-tbl"><table><tr><th></th><th>Record</th><th>ROI</th><th>Pred / won</th><th>CLV</th><th>n</th></tr>${keys.filter(k=>W[k]).map(k=>{const s=W[k];return`<tr><td>${lab[k]||k}</td><td>${s.n?`${s.won}-${s.lost}`:"–"}</td><td>${s.roi==null?"–":(s.roi>0?"+":"")+s.roi+"%"}</td><td>${s.predicted??"–"}% / ${s.winPct??"–"}%</td><td>${s.clv==null?"–":(s.clv>0?"+":"")+s.clv+"%"}</td><td>${s.n}</td></tr>`}).join("")}</table></div>`}
function cmpTable(rows){return`<div class="ai-tbl"><table><tr><th></th><th>Record</th><th>ROI</th><th>Win %</th><th>Proj. error</th><th>n</th></tr>${rows.filter(r=>r[1]).map(([l,s])=>`<tr><td>${esc(l)}</td><td>${s.n?`${s.won}-${s.lost}`:"–"}</td><td>${s.roi==null?"–":(s.roi>0?"+":"")+s.roi+"%"}</td><td>${s.winPct??"–"}</td><td>${s.mae??"–"}</td><td>${s.n}</td></tr>`).join("")}</table></div>`}
function diagList(F){if(!F||!F.length)return`<p class="hint">No statistically supported weakness flagged yet.</p>`;return`<div class="eyebrow tk-h">Flagged by the auditor</div><ul class="ai-diag">${F.map(f=>`<li><b>${esc(f.area)}:</b> ${esc(f.finding)}${f.likelyCause?` <i>Likely cause: ${esc(f.likelyCause)}.</i>`:""} <span class="hint">(n ${f.n})</span></li>`).join("")}</ul>`}

/* ---------- Model performance ---------- */
function modelView(){const A=st.A,B=st.B,R=st.R;let h="";
  if(B){const c=B.probability.close,o=B.probability.open,beats=c.logLossAI<c.logLossMarket,sc=B.selfCheck||{};
    h+=`<div class="ai-head ${beats?"good":"bad"}"><b>${beats?"Sharpline's lines scored better than DraftKings' closing prices":"Sharpline's independent lines are not yet as accurate as DraftKings'"}</b>
      <span>Log loss ${c.logLossAI} vs the book's ${c.logLossMarket} on ${c.n.toLocaleString()} past lines (lower is better; a coin flip is 0.693). Points projection error ${sc.pointsMaeAI} vs ${sc.pointsMaeDKline} for the book's line.</span></div>
      <p class="hint">Because of this, the market check gives every stat a weight of ${Object.values(B.weeks.at(-1).k).every(v=>!v)?"zero":"near zero"}, so almost nothing earns a bet grade. Sharpline won't force picks to fill the list.</p>
      <div class="eyebrow tk-h">Projection accuracy (walk-forward, ${B.playerGames.toLocaleString()} player-games)</div>
      <div class="ai-tbl"><table><tr><th>Stat</th>${["A","B","C","D","F"].map(m=>`<th>${m==="F"?"Ensemble":"Model "+m}</th>`).join("")}</tr>${Object.entries(B.projection).map(([s,v])=>`<tr><td>${E.LABEL[s]}</td>${["A","B","C","D","F"].map(m=>`<td>${v[m].mae}<small> ${v[m].bias>0?"+":""}${v[m].bias}</small></td>`).join("")}</tr>`).join("")}</table></div>
      <p class="hint">Average miss (and bias) per player-game. A history · B matchup · C opportunity · D boosted · Ensemble weights fitted on earlier weeks only.</p>
      <div class="eyebrow tk-h">Calibration at the book's lines</div><div class="ai-tbl"><table><tr><th>Sharpline said</th><th>Over won</th><th>n</th></tr>${B.calibration.map(r=>`<tr><td>${r.range} (avg ${r.predicted??"–"}%)</td><td>${r.won??"–"}%</td><td>${r.n}</td></tr>`).join("")}</table></div>
      <p class="hint">Where Sharpline disagrees strongly with the book, the book has usually been closer, so its extreme chances are overconfident at those lines. On its own terms the distribution is wide enough: ${sc.in10to90}% of results landed inside its 10th-90th range (80% expected), ${sc.overFairLine}% went over its fair line.</p>
      <div class="eyebrow tk-h">By stat vs the book (closing lines)</div><div class="ai-tbl"><table><tr><th>Stat</th><th>Sharpline</th><th>Book</th><th>n</th></tr>${Object.entries(B.probability.byStat).filter(([,v])=>v).map(([s,v])=>`<tr><td>${E.LABEL[s]}</td><td>${v.logLossAI}</td><td>${v.logLossMarket}</td><td>${v.n}</td></tr>`).join("")}</table></div>`}
  if(A){const W=A.ledger.windows,tr=A.trend;
    h+=`<div class="eyebrow tk-h">Live record · every graded Sharpline side</div>${A.ledger.graded===0?`<p class="hint">No graded props yet. The first slate is graded the morning after its games.</p>`:A.sampleWarning?`<p class="hint ai-warn">${esc(A.sampleWarning)}</p>`:""}
      <p class="hint">Trend: <b style="color:var(--ink)">${esc(tr.label)}</b> (last 14 days vs before, log loss against the book's own chance on the same lines).</p>
      ${winTable(W,["last10","last25","last50","last100","days7","days14","days30","season","allTime"],{last10:"Last 10",last25:"Last 25",last50:"Last 50",last100:"Last 100",days7:"Last 7 days",days14:"Last 14 days",days30:"Last 30 days",season:"Season",allTime:"All time"})}
      <div class="ai-tbl"><table><tr><th></th><th>Brier</th><th>Log loss</th><th>Book log loss</th><th>Proj. error</th></tr><tr><td>All time</td><td>${W.allTime.brierAI??"–"}</td><td>${W.allTime.logLossAI??"–"}</td><td>${W.allTime.logLossMarket??"–"}</td><td>${W.allTime.mae??"–"} (RMSE ${W.allTime.rmse??"–"})</td></tr></table></div>
      <div class="eyebrow tk-h">Calibration (live)</div><div class="ai-tbl"><table><tr><th>Predicted</th><th>Won</th><th>n</th></tr>${A.ledger.calibration.map(r=>`<tr><td>${r.range}</td><td>${r.won??"–"}%</td><td>${r.n}</td></tr>`).join("")}</table></div>
      ${["stat","side","grade","confidence","evBand","discrepancy","homeAway","minutes"].map(k=>`<details class="tdet"><summary>By ${{stat:"stat",side:"over vs under",grade:"grade",confidence:"confidence",evBand:"Sharpline-only edge",discrepancy:"gap from the book's line",homeAway:"home vs away",minutes:"projected minutes"}[k]}</summary>${cmpTable(Object.entries(A.ledger.breakdown[k]||{}))}</details>`).join("")}
      <details class="tdet"><summary>By model (live projection error)</summary><div class="ai-tbl"><table><tr><th>Model</th><th>Avg miss</th><th>Bias</th><th>n</th></tr>${Object.entries(A.ledger.models).map(([m,v])=>`<tr><td>${m==="F"?"Ensemble":"Model "+m}</td><td>${v.mae??"–"}</td><td>${v.bias??"–"}</td><td>${v.n}</td></tr>`).join("")}</table></div></details>
      ${diagList(A.ledger.diagnostics)}`}
  else h+=`<p class="hint">The live record starts with the first slate the engine grades.</p>`;
  if(R){const cur=R.versions.find(v=>v.id===R.current),vc=A&&A.versionCompare;
    h+=`<div class="eyebrow tk-h">Model versions · current ${esc(R.current)}</div>${vc&&vc.n?`<p class="hint">Current vs ${esc(vc.against)} on ${vc.n} live graded lines: ${vc.mean<0?"current better":"parent better"} (z ${vc.z}). ${Math.abs(vc.z)<2?"Not significant yet.":""}</p>`:""}
      <div class="ai-vers">${R.versions.slice().reverse().map(v=>`<div class="${v.id===R.current?"on":""}"><b>${esc(v.id)}</b> · ${new Date(v.created).toLocaleDateString()} ${v.id===R.current?"· live":""}<br><span class="hint">${esc(v.reason)}</span>${v.evidence&&v.evidence.validation?`<br><span class="hint">Validation log loss ${v.evidence.validation.before} → ${v.evidence.validation.after} (${v.evidence.validation.lines} lines, z ${v.evidence.validation.paired.z}); untouched test week ${v.evidence.test.before} → ${v.evidence.test.after} (z ${v.evidence.test.paired.z}).</span>`:""}</div>`).join("")}</div>
      ${R.lastRun?`<p class="hint">Last self-improvement check ${ago(R.lastRun.date)}: ${R.lastRun.promoted?"promoted "+esc(R.lastRun.promoted):R.lastRun.reverted?"reverted to "+esc(R.lastRun.reverted):"no change passed validation"}. Changes are tested weekly; one good or bad day never changes the model.</p>`:""}`}
  return h}

/* ---------- player profile block ---------- */
function find(ath){const D=st.D;if(!D)return null;for(const g of D.games)for(const p of g.players)if(p.ath===String(ath))return{g,p};return null}
function profileBlock(ath,dkStat){if(!ath)return"";if(!st.D){load();return""}const f=find(ath);if(!f||f.p.out)return"";const s=E.DK[dkStat]||"pts",L=f.p.lines[s];if(!L)return"";
  return`<div class="pf-card ai-pf"><div class="eyebrow">Sharpline's own line · ${esc(E.LABEL[s])}</div>${detail(f.g,f.p,s)}</div>`}
/* ---------- events ---------- */
document.addEventListener("click",e=>{const t=e.target.closest("[data-aitab],[data-aigame],[data-aistat],[data-aiopen]");if(!t)return;
  if(t.dataset.aitab){st.tab=t.dataset.aitab;render();return}if(t.dataset.aigame){st.game=t.dataset.aigame;render();return}if(t.dataset.aistat){st.stat=t.dataset.aistat;st.open=null;render();return}
  if(t.dataset.aiopen){if(e.target.closest(".ai-det"))return;st.open=st.open===t.dataset.aiopen?null:t.dataset.aiopen;render()}});
document.addEventListener("input",e=>{const t=e.target;if(t.dataset&&t.dataset.aiq){st.q=t.value;const pos=t.selectionStart;render();const n=document.querySelector("[data-aiq]");if(n){n.focus();n.setSelectionRange(pos,pos)}return}
  if(t.dataset&&t.dataset.aiex){const key=t.dataset.aiex,[ath,s]=key.split("|"),f=find(ath);if(!f)return;const v=+t.value;st.ex[key]=v;
    document.querySelectorAll(`[data-aiexv="${CSS.escape(key)}"]`).forEach(x=>x.textContent=v);document.querySelectorAll(`[data-aiexo="${CSS.escape(key)}"]`).forEach(x=>x.innerHTML=exHTML(f.p.lines[s],v))}});
window.AIL={show,load,render,profileBlock,_st:st}})();
