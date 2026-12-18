/* Sharpline NFL. Same app, same tracker and parlay slip; NFL-specific data, model and views.
   Data, all free and read live from ESPN on the phone (no key):
   - scoreboard by week: schedule, real game status, scores, records, DraftKings moneyline/spread/total, live situation
   - propBets (DraftKings): player prop LINES and team/period lines. ESPN's NFL feed carries no prop PRICES, so a prop
     only gets an expected value once you enter your book's price or scan a screenshot.
   - injuries: the league injury report with dates
   - summary: box scores (live and final) for Live, grading and live chances
   Season history, opponent splits and the backtest come from data/nfl/*.json, rebuilt every 3 hours in GitHub Actions. */
(function(){
const SB="https://site.api.espn.com/apis/site/v2/sports/football/nfl",CORE="https://sports.core.api.espn.com/v2/sports/football/leagues/nfl";
const M=window.SLNFLModel,RK=window.SLRank;
const h=v=>String(v==null?"":v).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const LSg=(k,d)=>{try{const v=JSON.parse(localStorage.getItem(k));return v==null?d:v}catch(e){return d}},LSs=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}};
const am=a=>a==null||isNaN(a)?"–":(a>0?"+":"")+Math.round(a),pc=p=>p==null?"–":Math.round(p*100)+"%",pc1=p=>p==null?"–":(p*100).toFixed(1)+"%";
const evs=v=>v==null?"–":(v>=0?"+":"−")+Math.abs(v*100).toFixed(1)+"%",r1=v=>v==null?"–":(Math.round(v*10)/10).toString();
const num=v=>{if(v==null||v==="")return null;const n=parseFloat(String(v).replace(/^[ou]/i,""));return isNaN(n)?null:n};
const ago=t=>{if(!t)return"never";const s=(Date.now()-t)/1e3;return s<60?"just now":s<3600?Math.round(s/60)+"m ago":Math.round(s/3600)+"h ago"};
async function getJSON(u,ms){const c=new AbortController(),t=setTimeout(()=>c.abort(),ms||12000);try{const r=await fetch(u,{signal:c.signal,cache:"no-store"});if(r.status===404)return null;if(!r.ok)throw new Error("HTTP "+r.status);return await r.json()}finally{clearTimeout(t)}}
const STAT_ORDER=["pYds","pTD","cmp","att","int","pRYds","pLng","rYds","car","rLng","rRecYds","recYds","rec","recLng","td","kPts","fgM","xpM","tkl","ast","tklAst","sacks"];
const LBL=Object.assign({pLng:"Longest completion",tkl:"Tackles",ast:"Tackle assists",tklAst:"Tackles + assists",sacks:"Sacks",td1:"First touchdown",td2:"2+ touchdowns"},Object.fromEntries(Object.entries(M.STATS).map(([k,v])=>[k,v.lbl])));
const SHORT={pYds:"Pass Yds",pTD:"Pass TD",cmp:"Comp",att:"Pass Att",int:"INT",pRYds:"Pass+Rush Yds",pLng:"Long Comp",rYds:"Rush Yds",car:"Rush Att",rLng:"Long Rush",rRecYds:"Rush+Rec Yds",recYds:"Rec Yds",rec:"Rec",recLng:"Long Rec",td:"Anytime TD",kPts:"Kick Pts",fgM:"FG Made",xpM:"XP Made",tkl:"Tackles",ast:"Ast",tklAst:"Tkl+Ast",sacks:"Sacks"};
const PROP={8:"pYds",9:"cmp",10:"pTD",11:"car",12:"rYds",13:"recYds",14:"rec",15:"int",16:"att",17:"pLng",18:"pRYds",19:"recLng",20:"rRecYds",21:"rLng",22:"kPts",23:"xpM",24:"fgM",25:"ast",26:"tkl",27:"tklAst",28:"sacks"};
const YN={31:"td",29:"td1",32:"td2"};
const TEAMMK={72:["1H","Total"],73:["1H","Moneyline"],74:["1H","Spread"],75:["Q1","Total"],76:["Q1","Moneyline"],77:["Q1","Spread"],78:["Q2","Total"],80:["Q2","Spread"],81:["Q3","Total"],83:["Q3","Spread"],84:["Q4","Total"],86:["Q4","Spread"],98:["Game","Team total"],99:["1H","Team total"],104:["Game","Team TDs"]};

const N={on:false,view:"top",stats:null,I:null,DEF:null,model:null,season:null,stype:2,week:null,curWeek:null,cal:[],events:[],sbTs:0,props:{},inj:{},injTs:0,
  px:LSg("sl_nfl_px",{}),f:Object.assign({g:"all",pos:"all",st:"all",q:"",sort:"gap",side:"all"},LSg("sl_nfl_f",{})),open:{},box:{},loading:{},err:null};
const savePx=()=>LSs("sl_nfl_px",N.px),saveF=()=>LSs("sl_nfl_f",N.f);
const T=id=>(N.stats&&N.stats.teams[id])||[String(id),String(id),"#444","#888",String(id)];
const ath=id=>(N.stats&&N.stats.ath[id])||null;
const posOf=id=>{const a=ath(id);return a?M.grp(a[1]):"X"};
const posLbl=id=>{const a=ath(id);return a?a[1]:""};
function jersey(id,cls){const a=ath(id),t=a?T(a[2]):T(""),n=a&&a[3]?a[3]:"";return`<span class="nf-av ${cls||""}" style="--c1:${t[2]};--c2:${t[3]}"><b>${h(n)||"–"}</b><i>${h(t[0])}</i></span>`}
const logo=tid=>{const t=T(tid);return`<span class="nf-logo" style="--c1:${t[2]};--c2:${t[3]}">${h(t[0])}</span>`};

/* ---------- static history and backtest ---------- */
async function loadStatic(){if(N.stats)return;const hr=Math.floor(Date.now()/36e5);
  const [s,m,pr]=await Promise.all([getJSON("data/nfl/stats.json?t="+hr,20000).catch(()=>null),getJSON("data/nfl/model.json?t="+hr,15000).catch(()=>null),getJSON("data/nfl/priors.json?t="+hr,15000).catch(()=>null)]);
  if(!s){N.err="NFL history file didn't load";return}N.stats=s;N.model=m;N.I=M.index(s);N.I.priors=pr&&pr.p||null;N.DEF=M.defense(N.I,null);N.season=s.season;N.stype=s.stype;if(N.week==null){N.week=s.week;N.curWeek=s.week}}
const kOf=st=>N.model&&N.model.k&&N.model.k[st]!=null?N.model.k[st]:.3;
/* a trusted stat's market-anchored calibration, when the walk-forward test chose it over the plain shrink k */
const calOf=st=>N.model&&N.model.calib&&N.model.calib[st]||null;
/* a stat earns a Top List place only if its out-of-sample hit rate cleared 54% on 100+ picks */
/* ---------- NFL grades (Nov 22 2026): the same scale and gates as NBA (rank.js gradeBet) ----------
   Every modeled prop gets a grade. The price is your book's when you entered one; otherwise DraftKings' main over/under line
   is graded at an assumed -115 on both sides (DraftKings hangs its main prop line near 50/50 with about that much juice).
   An assumed price is never enough for B or better: B, A and S need a real price. Uncertainty u = half the model's move from
   50% (the line's own baseline; the NFL backtest has no historical prices, so the move is unproven) + 1.28 standard errors of
   the stat's backtest + 2 points for using an unpriced baseline. Anytime-TD props without a price cannot be assumed (prices run
   from about -200 to +600), so they show "Needs a price" with the reason. */
const NFL_STANDIN=-115;
function gradeNfl(x){if(!x)return{g:null,why:"no prop"};
  if(x.p==null)return{g:null,why:x.why==="notModeled"?"stat not modeled":x.why==="noPlayer"?"player not matched":x.why==="noHist"?"not enough games for an estimate":"no estimate"};
  const assumed=x.price==null;if(assumed&&x.yn)return{g:null,why:"needs a price (touchdown odds vary too much to assume one)"};
  const o=assumed?NFL_STANDIN:x.price,b=N.model&&N.model.byStat&&N.model.byStat[x.st]||{},n=b.n||0;
  const u=.5*Math.abs(x.p-.5)+1.28*Math.sqrt(.25/Math.max(25,n))+.02;
  const lv=!trusted(x.st)||(x.P&&x.P.n||0)<4||x.far?"Low":b.hit>=.58&&(x.P&&x.P.n||0)>=6?"High":"Medium";
  const started=x.e&&x.e.state!=="pre",age=x.upd?Date.now()-Date.parse(x.upd):0;
  const gb=RK.gradeBet({p:x.p,o,u,conf:lv,fresh:started?"started":age>6*3600e3?"aging":"live",inj:!!(x.inj&&x.inj.lv!=="out"),validated:!!(trusted(x.st)&&n>=1000)});
  if(x.inj&&x.inj.lv==="out")gb.g="F",gb.why.push("ruled out");
  if(assumed&&["S","A","B"].includes(gb.g)){gb.g="C";gb.why.push(`graded at an assumed ${NFL_STANDIN}; enter your odds for a real grade`)}
  return{...gb,assumed,o}}
/* slate grades: every modeled prop in games not started, ranked by EV at your price (else the assumed -115), graded by
   position: S top 3%, A next 9%, B next 18%, C next 30%, D next 25%, F the rest. Relative ("best options this week"), shown
   with a dashed outline; the value grade above stays on each card. */
let NREL={},NREL_N=0,NREL_EVS=[];
function computeRelNfl(){NREL={};const L=allProps().filter(x=>x.p!=null&&x.e&&x.e.state==="pre"&&!(x.yn&&x.price==null)).map(x=>{const GN=gradeNfl(x);return{key:x.key,ev:GN.ev??-9,mv:Math.abs(x.p-.5),near:RK.near50(x.p,x.price,band())}}).filter(r=>r.ev>-9);
  L.sort((a,b)=>(b.near?1:0)-(a.near?1:0)||b.ev-a.ev||b.mv-a.mv);NREL_N=L.length;NREL_EVS=L.map(r=>r.ev);L.forEach((r,j)=>{const q=(j+.5)/L.length;let g=q<.03?"S":q<.12?"A":q<.30?"B":q<.60?"C":q<.85?"D":"F";if(!r.near&&"SAB".includes(g))g="C";NREL[r.key]={g,rank:j+1}})}
const band=()=>(typeof SET!=="undefined"&&SET.band!=null)?SET.band:.10,near=x=>RK.near50(x.p,x.price,band());
/* trusted: decided by the walk-forward backtest (passes the multiple-testing correction and the holdout check,
   data/nfl/backtest-report.json). Older model files without that flag fall back to the old rule. */
const trusted=st=>{const b=N.model&&N.model.byStat&&N.model.byStat[st];if(!b)return false;if(b.trusted!=null)return!!b.trusted;return!!(b.picks>=100&&b.hit>=.54)};
function btNote(st){const b=N.model&&N.model.byStat&&N.model.byStat[st];if(!b)return"Not backtested";if(!b.picks||b.hit==null)return`Backtest: no edge found (${b.n} lines)`;
  return`Backtest: right side ${pc1(b.hit)} of ${b.picks} picks${trusted(st)?"":" · not enough to trust"}`}

/* ---------- schedule ---------- */
function parseEvent(e){const c=e.competitions[0],st=c.status.type,cs=c.competitors,H=cs.find(x=>x.homeAway==="home"),A=cs.find(x=>x.homeAway==="away"),o=(c.odds||[])[0];
  const tm=x=>({id:x.team.id,ab:x.team.abbreviation,name:x.team.displayName,short:x.team.shortDisplayName,score:+x.score||0,rec:(x.records||[])[0]&&x.records[0].summary,color:"#"+(x.team.color||"444"),alt:"#"+(x.team.alternateColor||"888")});
  let odds=null;if(o){const ao=o.awayTeamOdds||{},ho=o.homeTeamOdds||{},m=String(o.details||"").match(/^([A-Z]{2,4})\s+([+-]?\d+(\.\d)?)$/);
    const hsp=m?(m[1]===H.team.abbreviation?+m[2]:-m[2]):/^(EVEN|PK)/i.test(o.details||"")?0:null;
    /* the scoreboard keeps prices under moneyline/pointSpread/total with open and close; the core odds feed uses team objects */
    const cl=x=>(x&&(x.close||x.current))||{},op=x=>(x&&x.open)||{},ml=o.moneyline||{},ps=o.pointSpread||{},tt=o.total||{};
    odds={book:(o.provider&&(o.provider.displayName||o.provider.name))||"DraftKings",spread:hsp??num(cl(ps.home).line),total:num(o.overUnder)??num(cl(tt.over).line),
      mlH:num(cl(ml.home).odds)??num(ho.moneyLine),mlA:num(cl(ml.away).odds)??num(ao.moneyLine),spH:num(cl(ps.home).odds)??num(ho.spreadOdds),spA:num(cl(ps.away).odds)??num(ao.spreadOdds),
      ov:num(cl(tt.over).odds)??num(o.overOdds),un:num(cl(tt.under).odds)??num(o.underOdds),
      openSpread:num(op(ps.home).line),openTotal:num(op(tt.over).line),openMlH:num(op(ml.home).odds),openMlA:num(op(ml.away).odds)}}
  const sit=c.situation||null;
  return{id:e.id,date:e.date,state:st.state,completed:!!st.completed,detail:st.shortDetail||st.detail||"",name:st.name,period:+(c.status.period||0),clock:c.status.displayClock||"",clockSec:num(c.status.clock),
    home:tm(H),away:tm(A),odds,sit:sit&&{poss:sit.possession,dd:sit.downDistanceText||sit.shortDownDistanceText||"",yl:sit.possessionText||"",rz:!!sit.isRedZone,last:sit.lastPlay&&sit.lastPlay.text,homeTO:sit.homeTimeouts!=null?+sit.homeTimeouts:null,awayTO:sit.awayTimeouts!=null?+sit.awayTimeouts:null},
    venue:c.venue&&c.venue.fullName,bcast:(c.broadcasts||[]).flatMap(b=>b.names||[]).join(", ")}}
async function loadWeek(force){if(!force&&N.events.length&&N.evWeek===N.week+"|"+N.stype&&Date.now()-N.sbTs<60000)return;
  const j=await getJSON(`${SB}/scoreboard?seasontype=${N.stype}&week=${N.week}&dates=${N.season||""}`);if(!j)return;
  N.events=(j.events||[]).map(parseEvent).sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0);N.evWeek=N.week+"|"+N.stype;N.sbTs=Date.now();
  N.bye=((j.week&&j.week.teamsOnBye)||[]).map(t=>t.abbreviation);N.cal=((j.leagues||[])[0]||{}).calendar||N.cal;
  if(!N.season&&j.season)N.season=j.season.year}
/* ---------- injuries ---------- */
async function loadInj(){if(Date.now()-N.injTs<15*60000)return;const j=await getJSON(SB+"/injuries").catch(()=>null);if(!j)return;const out={};
  (j.injuries||[]).forEach(t=>(t.injuries||[]).forEach(i=>{const href=((i.athlete||{}).links||[]).map(l=>l.href).find(x=>/\/id\/\d+/.test(x||""))||"";const m=href.match(/\/id\/(\d+)/);if(!m)return;
    if(/^active$/i.test(i.status||""))return;out[m[1]]={st:i.status,date:i.date,txt:i.shortComment||"",lv:/^out|injured reserve|^ir|suspend|physically unable|non-football/i.test(i.status)?"out":/doubt/i.test(i.status)?"doubt":/quest/i.test(i.status)?"quest":"note"}}));
  N.inj=out;N.injTs=Date.now()}
/* ---------- props (DraftKings lines, no prices) ---------- */
async function loadProps(eid,force){const P=N.props[eid];if(!force&&P&&Date.now()-P.ts<5*60000)return P;if(N.loading[eid])return N.loading[eid];
  N.loading[eid]=(async()=>{let items=[];for(let p=1;p<=3;p++){const j=await getJSON(`${CORE}/events/${eid}/competitions/${eid}/odds/100/propBets?lang=en&region=us&limit=1000&page=${p}`,15000).catch(()=>null);if(!j)break;items=items.concat(j.items||[]);if(p>=(j.pageCount||1))break}
    const out={ts:Date.now(),raw:items.length,lines:{},yn:{},team:[]};const seen={};
    items.forEach(x=>{const tid=x.type&&String(x.type.id),cur=x.current&&x.current.target,opn=x.open&&x.open.target;
      if(PROP[tid]&&x.athlete){const m=String(x.athlete.$ref||"").match(/athletes\/(\d+)/);if(!m||!cur)return;const k=m[1]+"|"+PROP[tid];out.lines[k]={ath:m[1],st:PROP[tid],l:+cur.value,lo:opn?+opn.value:null,upd:x.lastUpdated}}
      else if(YN[tid]&&x.athlete){const m=String(x.athlete.$ref||"").match(/athletes\/(\d+)/);if(m)(out.yn[YN[tid]]=out.yn[YN[tid]]||new Set()).add(m[1])}
      else if(TEAMMK[tid]){const t=x.team&&String(x.team.$ref||"").match(/teams\/(\d+)/);const k=tid+"|"+(t?t[1]:"")+"|"+(cur?cur.value:"");if(seen[k])return;seen[k]=1;out.team.push({type:tid,per:TEAMMK[tid][0],mk:TEAMMK[tid][1],team:t?t[1]:null,l:cur?+cur.value:null,lo:opn?+opn.value:null,upd:x.lastUpdated})}});
    N.props[eid]=out;delete N.loading[eid];return out})();return N.loading[eid]}
async function loadAllProps(){const pre=N.events.filter(e=>e.state==="pre");let i=0;await Promise.all([0,1,2].map(async()=>{while(i<pre.length){const e=pre[i++];try{await loadProps(e.id)}catch(err){}}}))}

/* ---------- the model on one prop ---------- */
const gameOf=eid=>N.events.find(e=>e.id===eid);
/* a tracked bet's game may be in a different week than the one on screen (the history file's week lags the schedule early in
   the week, and the NFL tab can be on any week): look the game up on its own instead of giving up */
N.xEv={};
N.xFail={};
async function extraEv(eid){if(N.xEv[eid]!==undefined||Date.now()-(N.xFail[eid]||0)<30000)return;N.xEv[eid]=null;const j=await getJSON(`${SB}/summary?event=${eid}`).catch(()=>null);
  if(!j||!j.header||!(j.header.competitions||[])[0]){delete N.xEv[eid];N.xFail[eid]=Date.now();return}const c={...j.header.competitions[0]};if(!(c.odds||[]).length&&(j.pickcenter||[])[0])c.odds=[j.pickcenter[0]];
  try{N.xEv[eid]=parseEvent({id:j.header.id||eid,date:c.date,competitions:[c]})}catch(e){delete N.xEv[eid];N.xFail[eid]=Date.now();return}window.LiveUI&&LiveUI.paintTracker()}
const evAny=eid=>gameOf(eid)||(N.liveEv&&N.liveEv[eid])||N.xEv[eid]||(extraEv(eid),null);
function teamSide(e,tid){return e.home.id===tid?"home":e.away.id===tid?"away":null}
function ctxFor(e,id){const a=ath(id);if(!a||!e)return null;const side=teamSide(e,a[2]);if(!side)return null;const opp=side==="home"?e.away.id:e.home.id;
  const sp=e.odds&&e.odds.spread!=null?(side==="home"?e.odds.spread:-e.odds.spread):null;return{opp,spread:sp,total:e.odds?e.odds.total:null,home:side==="home"?1:0,side}}
function priceOf(key){return N.px[key]||null}
const pxKey=(eid,id,st,l)=>[eid,id,st,l].join("|");
/* one priced or unpriced prop with the model's chance, fair price, and EV when a price exists */
function evalProp(e,L){const st=L.st,id=L.ath,c=ctxFor(e,id);const inj=N.inj[id];
  const base={e,id,st,l:L.l,lo:L.lo,upd:L.upd,name:(ath(id)||[])[0]||"Player "+id,pos:posOf(id),posL:posLbl(id),tid:(ath(id)||[])[2],inj,key:pxKey(e.id,id,st,L.l)};
  if(!M.STATS[st]||M.STATS[st].yn)return{...base,why:"notModeled"};if(!c)return{...base,why:"noPlayer"};
  /* your book may hang a different number: the model prices YOUR line; DraftKings' line still anchors the projection */
  const px0=priceOf(base.key),myL=px0&&px0.L!=null&&px0.L!==L.l?px0.L:null;
  const P=M.project(N.I,id,st,{use:N.model&&N.model.use,opp:c.opp,line:L.l,evalLine:myL,spread:c.spread,total:c.total,k:kOf(st),cal:calOf(st),wx:N.stats.next&&N.stats.next[e.id]&&N.stats.next[e.id].wx},N.DEF);
  if(!P||P.p==null)return{...base,c,why:"noHist",P};
  if(myL!=null){base.dkL=L.l;base.l=myL;base.alt=1;const sd=Math.max(.5,(P.cv||.4)*P.m);base.far=Math.abs(myL-L.l)>(M.STATS[st].d==="pois"?1:.6*sd)}
  const side=P.p>=.5?"o":"u",p=side==="o"?P.p:1-P.p,px=priceOf(base.key);const price=px?(side==="o"?px.o:px.u):null;
  /* if a price was entered for the other side only, use that side */
  let s2=side,p2=p,pr2=price;if(px&&price==null){const os=side==="o"?"u":"o",op=os==="o"?px.o:px.u;if(op!=null){s2=os;p2=1-p;pr2=op}}
  return{...base,c,P,side:s2,p:p2,fair:RK.fairAm(p2),price:pr2,bk:px&&px.bk,ev:pr2!=null?RK.ev(p2,pr2):null,why:null,nolean:Math.abs(p2-.5)<.005}}
function evalTD(e,id,kind){const c=ctxFor(e,id);if(!c)return null;const P=M.project(N.I,id,"td",{use:N.model&&N.model.use,opp:c.opp,spread:c.spread,total:c.total},N.DEF);if(!P||P.n<2)return null;
  let p=P.pOver;if(kind==="td2"){const l=-Math.log(1-p);p=1-Math.exp(-l)*(1+l)}if(kind==="td1")return null;
  const key=pxKey(e.id,id,kind,0),px=priceOf(key),price=px?px.o:null;
  return{e,id,st:kind==="td2"?"td2":"td",l:kind==="td2"?1.5:.5,name:(ath(id)||[])[0],pos:posOf(id),posL:posLbl(id),tid:(ath(id)||[])[2],inj:N.inj[id],c,P,side:"o",p,fair:RK.fairAm(p),price,bk:px&&px.bk,ev:price!=null?RK.ev(p,price):null,key,yn:1}}
function allProps(){const out=[];N.events.forEach(e=>{const P=N.props[e.id];if(!P)return;Object.values(P.lines).forEach(L=>out.push(evalProp(e,L)));
  ["td","td2"].forEach(k=>(P.yn[k]||new Set()).forEach(id=>{const r=evalTD(e,id,k);if(r)out.push(r)}))});return out}

/* ---------- game lines ---------- */
function gameMarkets(e){const o=e.odds;if(!o)return[];const out=[];const dv=(a,b)=>a!=null&&b!=null?RK.devig(a,b):null;
  const ml=dv(o.mlA,o.mlH);out.push({k:"ml",lbl:"Moneyline",a:{t:e.away,line:null,price:o.mlA,fair:ml&&ml[0],open:o.openMlA},b:{t:e.home,line:null,price:o.mlH,fair:ml&&ml[1],open:o.openMlH}});
  const sp=dv(o.spA,o.spH);if(o.spread!=null)out.push({k:"sp",lbl:"Spread",a:{t:e.away,line:-o.spread,price:o.spA,fair:sp&&sp[0],open:o.openSpread!=null?-o.openSpread:null},b:{t:e.home,line:o.spread,price:o.spH,fair:sp&&sp[1],open:o.openSpread}});
  const tt=dv(o.ov,o.un);if(o.total!=null)out.push({k:"tot",lbl:"Total",a:{t:null,side:"o",line:o.total,price:o.ov,fair:tt&&tt[0],open:o.openTotal},b:{t:null,side:"u",line:o.total,price:o.un,fair:tt&&tt[1],open:o.openTotal}});
  return out}

/* ---------- tracking and parlays (shared tracker) ---------- */
function betFromProp(x){if(!x||!x.e)return null;const e=x.e,lbl=x.yn?(x.st==="td2"?"2+ touchdowns":"Anytime TD"):`${x.side==="o"?"Over":"Under"} ${x.l} ${SHORT[x.st]||x.st}`;
  return{id:Date.now(),type:"straight",sport:"nfl",date:localDate(e.date),key:"n:"+x.key,name:x.name,game:`${e.away.ab} @ ${e.home.ab}`,tip:e.date,mkt:SHORT[x.st]||x.st,book:x.bk||(typeof BOOK!=='undefined'&&BOOK)||"Book",stake:(typeof UNIT!=='undefined'&&UNIT)||10,res:null,
    pick:lbl,odds:x.price??null,p:x.p,push:0,ev:x.ev,grade:null,conf:null,src:x.price!=null?"your odds":"NFL board",
    spec:{sport:"nfl",kind:"prop",ev:e.id,ath:x.id,stat:x.st,line:x.l,side:x.side,player:x.name,pos:x.pos},home:e.home.name,away:e.away.name,evid:e.id,tm:x.tid,ath:x.id}}
function betFromLine(e,mk,s){const m=gameMarkets(e).find(z=>z.k===mk);if(!m)return null;const S=s==="a"?m.a:m.b;const p=S.fair;
  const team=S.t,pick=mk==="ml"?`${team.short} ML`:mk==="sp"?`${team.short} ${S.line>0?"+":""}${S.line}`:`${S.side==="o"?"Over":"Under"} ${S.line}`;
  return{id:Date.now(),type:"straight",sport:"nfl",date:localDate(e.date),key:`nl:${e.id}|${mk}|${s}`,name:`${e.away.ab} @ ${e.home.ab}`,game:`${e.away.ab} @ ${e.home.ab}`,tip:e.date,mkt:m.lbl,book:"DraftKings",stake:(typeof UNIT!=='undefined'&&UNIT)||10,res:null,
    pick,odds:S.price,p,push:0,ev:p!=null&&S.price!=null?RK.ev(p,S.price):null,grade:null,conf:null,src:"DraftKings",
    spec:{sport:"nfl",kind:mk,ev:e.id,team:team?team.id:null,teamName:team?team.name:null,line:S.line,side:S.side||null},home:e.home.name,away:e.away.name,evid:e.id}}
function localDate(iso){const d=new Date(iso);return`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`}
function track(b){if(!b)return;if(b.odds==null){toast("Enter your book's price first, so the result is graded at the odds you got");return}BETS.unshift(b);saveBets();if(window.renderTrack)renderTrack();toast("Tracked");paint()}
function parlay(b){if(!b)return;if(window.TR2&&TR2.addLegObj)TR2.addLegObj(b)}

/* ---------- grading NFL bets from box scores ---------- */
async function summary(eid,maxAge){const B=N.box[eid];if(B&&Date.now()-B.ts<(maxAge||30000))return B;const j=await getJSON(`${SB}/summary?event=${eid}`).catch(()=>null);if(!j)return B||null;
  const players={};((j.boxscore||{}).players||[]).forEach(t=>(t.statistics||[]).forEach(cat=>{const keys=cat.keys||[];(cat.athletes||[]).forEach(a=>{const id=a.athlete&&a.athlete.id;if(!id)return;
    const v=players[id]||(players[id]={t:t.team.id,n:a.athlete.displayName,v:Object.fromEntries(N.stats.cols.map(c=>[c,0])),tkl:0,ast:0,sacks:0});const s=a.stats||[],at=k=>{const r=String(s[keys.indexOf(k)]??"0").trim();
      /* "2/3" and "1-7" carry two numbers (made/attempts, sacks-yards): take the first. A plain value keeps its minus sign:
         a runner with -6 yards has -6, not 0 */
      const f=/\//.test(k)?r.split("/")[0]:/-/.test(k)?r.replace(/^(-?[\d.]+)-.*$/,"$1"):r;return parseFloat(f)||0};
    if(cat.name==="passing"){const ca=String(s[keys.indexOf("completions/passingAttempts")]||"0/0").split("/");v.v.cmp=+ca[0]||0;v.v.att=+ca[1]||0;v.v.pYds=at("passingYards");v.v.pTD=at("passingTouchdowns");v.v.int=at("interceptions")}
    if(cat.name==="rushing"){v.v.car=at("rushingAttempts");v.v.rYds=at("rushingYards");v.v.rTD=at("rushingTouchdowns");v.v.rLng=at("longRushing")}
    if(cat.name==="receiving"){v.v.rec=at("receptions");v.v.recYds=at("receivingYards");v.v.recTD=at("receivingTouchdowns");v.v.recLng=at("longReception");v.v.tgt=at("receivingTargets")}
    if(cat.name==="kicking"){const two=k=>String(s[keys.indexOf(k)]??"0/0").split("/").map(x=>parseFloat(x)||0);v.v.fgA=two("fieldGoalsMade/fieldGoalAttempts")[1];v.v.xpA=two("extraPointsMade/extraPointAttempts")[1];v.v.fgLng=parseFloat(s[keys.indexOf("longFieldGoalMade")])||0;v.v.kick=1;v.v.fgM=at("fieldGoalsMade/fieldGoalAttempts");v.v.xpM=at("extraPointsMade/extraPointAttempts");v.v.kPts=at("totalKickingPoints")}
    if(cat.name==="defensive"){v.tkl=at("soloTackles");v.ast=Math.max(0,at("totalTackles")-at("soloTackles"));v.sacks=at("sacks")}})}));
  const teams=((j.boxscore||{}).teams||[]).map(t=>({id:t.team.id,ab:t.team.abbreviation,s:Object.fromEntries((t.statistics||[]).map(x=>[x.name,x.displayValue])),l:Object.fromEntries((t.statistics||[]).map(x=>[x.name,x.label]))}));
  const hc=(j.header&&j.header.competitions&&j.header.competitions[0])||{};const st=(hc.status||{}).type||{};
  const hs=hc.status||{},dc=String(hs.displayClock||""),dcm=dc.match(/^(\d+):(\d{2})/),dcs=dcm?(+dcm[1])*60+(+dcm[2]):null;
  /* ESPN's summary sometimes leaves the numeric clock at 0; the display clock ("5:45") is the reliable one */
  const out={ts:Date.now(),players,teams,state:st.state,completed:!!st.completed,period:+(hs.period||0),clockSec:dcs!=null?dcs:num(hs.clock),detail:st.shortDetail||st.detail||"",half:/half/i.test(st.shortDetail||st.detail||""),
    comp:(hc.competitors||[]).map(c=>({id:c.id||c.team&&c.team.id,home:c.homeAway==="home",score:+c.score||0,ls:(c.linescores||[]).map(x=>x.displayValue??x.value)})),drives:j.drives&&j.drives.current,sit:j.situation,
    /* the last 25 plays, newest first, in ESPN's shape with each drive's team (for play replays, replay.js) */
    plays:(()=>{const D=j.drives||{},L=[];(D.previous||[]).forEach(d=>(d.plays||[]).forEach(p=>L.push([p,d.team&&d.team.id])));if(D.current)(D.current.plays||[]).forEach(p=>L.push([p,D.current.team&&D.current.team.id]));
      const pick=o=>o?{yardLine:o.yardLine,down:o.down,distance:o.distance,downDistanceText:o.downDistanceText,possessionText:o.possessionText,team:o.team&&{id:String(o.team.id)}}:{};
      return L.slice(-25).reverse().map(([p,dt])=>({id:String(p.id),type:{text:(p.type||{}).text||""},text:p.text||"",start:pick(p.start),end:pick(p.end),statYardage:p.statYardage,scoringPlay:!!p.scoringPlay,
        period:{number:(p.period||{}).number||0},clock:{displayValue:(p.clock||{}).displayValue||""},homeScore:p.homeScore,awayScore:p.awayScore,driveTeam:dt!=null?String(dt):null}))})()};
  N.box[eid]=out;return out}
function statVal(row,st){if(!row)return 0;const v=row.v;if(st==="tkl")return row.tkl;if(st==="ast")return row.ast;if(st==="tklAst")return row.tkl+row.ast;if(st==="sacks")return row.sacks;if(st==="pLng")return null;if(st==="td2")return v.rTD+v.recTD;
  const S=M.STATS[st];return S?S.f(v):null}
function gradeSpec(sp,B){if(!B||!B.completed)return null;const H=B.comp.find(c=>c.home),A=B.comp.find(c=>!c.home);if(!H||!A)return null;
  const cmp=(x,l,s)=>x===l?"P":(x>l)===(s==="o")?"W":"L";
  if(sp.kind==="prop"){const row=B.players[sp.ath];if(!row)return{res:"V",detail:`${sp.player} did not record a stat (check if he played; void if he didn't)`};const x=statVal(row,sp.stat);if(x==null)return null;
    return{res:cmp(x,sp.line,sp.side),detail:`${sp.player} ${x} ${SHORT[sp.stat]||sp.stat} vs ${sp.line}`}}
  const mine=sp.team===H.id?H.score:A.score,opp=sp.team===H.id?A.score:H.score;
  if(sp.kind==="ml")return{res:mine>opp?"W":mine<opp?"L":"P",detail:`Final ${A.score}-${H.score}`};
  if(sp.kind==="sp"){const m=mine-opp+sp.line;return{res:m>0?"W":m<0?"L":"P",detail:`Final ${A.score}-${H.score}, covered by ${r1(m)}`}}
  if(sp.kind==="tot"){const t=H.score+A.score;return{res:cmp(t,sp.line,sp.side),detail:`Final total ${t} vs ${sp.line}`}}return null}
async function gradeAll(){if(!N.stats)await loadStatic();if(!N.stats)return 0;let n=0;const touched=new Set();
  const one=async(x)=>{const sp=x.spec;if(!sp||sp.sport!=="nfl"||x.res)return;const B=await summary(sp.ev,60000);const r=gradeSpec(sp,B);if(r){x.res=r.res;x.gnote=r.detail;x.auto=1;x.gat=Date.now();n++}};
  for(const b of BETS.filter(b=>!b.res&&!b.noAuto)){if(b.type==="parlay"){for(const l of b.legs.filter(l=>!l.res&&l.spec&&l.spec.sport==="nfl")){await one(l);touched.add(b)}}else await one(b)}
  touched.forEach(b=>{const s=window.TR2&&TR2._settle(b);if(s){Object.assign(b,s,{auto:1,gat:Date.now()});n++}});if(n){saveBets();if(window.renderTrack)renderTrack()}return n}


/* Live chance for an NFL prop starts from the SAME pregame chance the Top List shows (model shrunk toward DraftKings' line
   by the backtested trust factor), then updates with the box score and clock:
   - totals (yards, catches, attempts, points): the full-game mean that matches the pregame chance, scaled to the time left
     and nudged toward his pace in this game;
   - longest rush / reception / completion: a per-attempt chance of one big play, taken from the pregame chance and his
     expected attempts, applied to the attempts he has left (a max doesn't add up over a game, so it can't be pro-rated);
   - touchdowns: a scoring rate from the pregame chance, applied to the time left. */
const live={
  ATT:{rLng:"car",recLng:"rec",pLng:"cmp"},
  base(g,c){return{use:N.model&&N.model.use,opp:c.opp,spread:c.spread,total:c.total,wx:N.stats.next&&N.stats.next[g.id]&&N.stats.next[g.id].wx}},
  preChance(sp,g,c){const st=sp.stat==="td2"?"td":sp.stat,PL=N.props[g.id],dk=PL&&PL.lines[sp.ath+"|"+st];
    const b=live.base(g,c),P=M.project(N.I,sp.ath,st,{...b,line:dk?dk.l:sp.line,evalLine:sp.line,k:kOf(st),cal:calOf(st)},N.DEF);if(!P||P.m==null)return null;
    let pO=M.STATS[st].yn?P.pOver:P.p;if(pO==null)return null;if(sp.stat==="td2"){const l=-Math.log(1-Math.min(.99,pO));pO=1-Math.exp(-l)*(1+l)}
    return{pO,P,st,b}},
  update(sp,L,cur,row,fl){const{pO,P,st,b}=L,Ms=M.STATS[st],line=sp.line,played=Math.max(0,1-fl),side=v=>sp.side==="u"?1-v:v;
    if(fl<=0)return{p:side(cur>line?1:0),proj:cur};
    if(live.ATT[st]){/* longest play */const at=live.ATT[st],PA=M.project(N.I,sp.ath,at,{...b,line:null,k:1},N.DEF);
      const Nn=Math.max(1,PA&&PA.m?PA.m:8),q=1-Math.pow(1-Math.min(.995,Math.max(.005,pO)),1/Nn),done=row?statVal(row,at)||0:0;
      const nPre=Nn*fl,nPace=played>.05?done/played*fl:nPre,w=played/(played+1),nR=Math.max(0,(1-w)*nPre+w*nPace);
      return{p:side(cur>line?1:1-Math.pow(1-q,nR)),proj:null}}
    if(Ms.yn||st==="td"){const lam=-Math.log(1-Math.min(.99,pO)),rem=lam*fl,need=Math.ceil(line-cur);if(need<=0)return{p:side(1),proj:cur};return{p:side(1-M.poisCdf(need-1,rem)),proj:null}}
    /* additive stats: full-game mean consistent with the pregame chance, then time left and in-game pace */
    const cv=P.cv||.5,pois=Ms.d==="pois",pOver=(mu,nd,sdv)=>nd<0?1:mu<=0?0:pois?1-M.poisCdf(Math.floor(nd),mu):1-M.Phi((nd-mu)/sdv);
    let lo=.01,hi=Math.max(4*(P.m||1),line*3+5);for(let i=0;i<50;i++){const md=(lo+hi)/2;pOver(md,line,Math.max(.5,cv*md))<pO?lo=md:hi=md}const mu=(lo+hi)/2;
    /* in-game pace counts for little early (a quiet first quarter is common) and not at all for low counts like TDs */
    const rem0=mu*fl,pace=played>.05?cur/played*fl:rem0,w=pois&&mu<6?0:played/(played+1),rem=(1-w)*rem0+w*pace;
    return{p:side(pOver(rem,line-cur,Math.max(.5,cv*mu*Math.sqrt(fl)))),proj:cur+rem}}};
/* ---------- live chance for tracked NFL bets (used by the tracker's live panel) ---------- */
function fracLeft(B){if(!B||!B.period)return 1;if(B.period>4)return Math.max(0,(B.clockSec||0)/600)*.15;return Math.max(0,((4-B.period)*900+(B.clockSec||0))/3600)}
betChance.busy={};betChance.fail={};function betChance(sp){if(!sp||sp.sport!=="nfl")return null;if(!N.stats){loadStatic().then(()=>window.LiveUI&&LiveUI.paintTracker());return null}const e=evAny(sp.ev);const B=N.box[sp.ev];
  if(!B){if(!betChance.busy[sp.ev]&&Date.now()-(betChance.fail[sp.ev]||0)>20000){betChance.busy[sp.ev]=1;summary(sp.ev,20000).then(r=>{delete betChance.busy[sp.ev];if(r)window.LiveUI&&LiveUI.paintTracker();else betChance.fail[sp.ev]=Date.now()})}return e&&e.state==="pre"?{st:"pre"}:null}
  /* keep the box score fresh: refetch in the background when it's over 20 seconds old */
  if(Date.now()-(B.ts||0)>20000&&!betChance.busy[sp.ev]){betChance.busy[sp.ev]=1;Promise.all([summary(sp.ev,20000),Date.now()-(N.sbTs||0)>20000?loadWeek(true):null]).catch(()=>{}).finally(()=>{delete betChance.busy[sp.ev];window.LiveUI&&LiveUI.paintTracker()})}
  if(B.state==="pre")return{st:"pre"};if(B.completed)return{st:"post"};const H=B.comp.find(c=>c.home),A=B.comp.find(c=>!c.home);
  /* the scoreboard carries the true game clock; prefer it over the box score's when the game is live there */
  if(e&&e.state==="in"&&e.period){const ec=String(e.clock||"").match(/^(\d+):(\d{2})/);B.period=e.period;if(ec)B.clockSec=(+ec[1])*60+(+ec[2]);else if(e.clockSec!=null)B.clockSec=e.clockSec;if(e.detail)B.detail=e.detail}
  const fl=fracLeft(B),clock=B.detail&&!/^final/i.test(B.detail)?B.detail:B.period>4?"OT":`Q${B.period} ${Math.floor((B.clockSec||0)/60)}:${String(Math.round((B.clockSec||0)%60)).padStart(2,"0")}`,score=e?`${e.away.ab} ${A.score}, ${e.home.ab} ${H.score}`:`${A.score}-${H.score}`;
  if(sp.kind==="prop"){const row=B.players[sp.ath],cur=row?statVal(row,sp.stat):0;const g=e||{};const c=ctxFor(g,sp.ath)||{};
    if(cur==null){/* no live box stat for this market (longest completion): keep the pregame chance, labeled */const L0=M.STATS[sp.stat]?live.preChance(sp,g,c):null;
      return L0?{st:"live",p:sp.side==="u"?1-L0.pO:L0.pO,src:"rough",clock,score,now:"no live stat for this market, pregame chance"}:{st:"na",why:"No live box stat for this market",clock,score}}
    if(cur>sp.line&&sp.side==="o")return{st:"done",p:1,clock,score,now:`${cur} already over ${sp.line}`};if(cur>sp.line&&sp.side==="u")return{st:"done",p:0,clock,score,now:`${cur}, past ${sp.line}`};
    const st0=sp.stat==="td2"?"td":sp.stat,Ms=M.STATS[st0];
    const L=Ms?live.preChance(sp,g,c):null;if(L==null)return roughNfl(sp,cur,fl,clock,score);
    const p=live.update(sp,L,cur,row,fl);return{st:"live",p:p.p,src:"model",clock,score,now:`${cur} now${p.proj!=null?`, about ${r1(p.proj)} projected`:""}`}}
  const diff=(sp.team===H.id?H.score-A.score:A.score-H.score);const pre=e&&e.odds;const exp=pre&&pre.spread!=null?(sp.team===e.home.id?-pre.spread:pre.spread):0;const sd=13.5*Math.sqrt(Math.max(.01,fl));
  if(sp.kind==="ml"){const mu=diff+exp*fl;return{st:"live",p:RK.Phi(mu/sd),src:"model",clock,score,now:`${diff>=0?"up":"down"} ${Math.abs(diff)}`}}
  if(sp.kind==="sp"){const mu=diff+exp*fl+sp.line;return{st:"live",p:RK.Phi(mu/sd),src:"model",clock,score,now:`${diff>=0?"up":"down"} ${Math.abs(diff)} with ${sp.line>0?"+":""}${sp.line}`}}
  if(sp.kind==="tot"){const t=H.score+A.score,rem=(pre&&pre.total||44)*fl,s2=10*Math.sqrt(Math.max(.01,fl)),po=1-RK.Phi((sp.line-t-rem)/s2);return{st:"live",p:sp.side==="o"?po:1-po,src:"model",clock,score,now:`${t} points so far`}}
  return null}

/* the tracker's live bar for an NFL leg, in the same shape as the NBA one (livegame.js sweat): current value, pace, score, clock */
function sweat(sp){if(!sp||sp.sport!=="nfl"||!N.stats)return null;const e=evAny(sp.ev);if(!e)return null;
  const o={st:e.state==="post"||e.completed?"post":e.state,tip:e.date,evid:e.id,kind:sp.kind,line:sp.line,side:sp.side,warn:[],ab:`${e.away.ab} @ ${e.home.ab}`};
  const inj=sp.ath&&N.inj[sp.ath];if(inj&&inj.lv==="out"&&o.st!=="post")o.warn.push("ruled out");
  if(o.st==="pre"){o.score=o.ab;if(sp.kind==="prop"){const L=M.STATS[sp.stat==="td2"?"td":sp.stat]?live.preChance(sp,e,ctxFor(e,sp.ath)||{}):null;if(L&&L.P&&L.P.m!=null)o.proj=L.P.m}
    else if(sp.kind==="tot"&&e.odds&&e.odds.total!=null)o.proj=e.odds.total;return o}
  const B=N.box[sp.ev];o.period=e.period;o.q=e.period>4?"OT":(["1st","2nd","3rd","4th"][e.period-1]||"")+" Q";o.clock=e.clock||"";
  o.score=`${e.away.ab} ${e.away.score}, ${e.home.ab} ${e.home.score}`;if(!B)return o;
  const fl=o.st==="in"?fracLeft(B):0,H=B.comp.find(c=>c.home),A=B.comp.find(c=>!c.home);
  if(sp.kind==="prop"){const row=B.players[sp.ath],cur=row?statVal(row,sp.stat):0;if(cur==null)return o;o.cur=cur;o.has=!!row;
    if(o.st==="in"){const st0=sp.stat==="td2"?"td":sp.stat,L=M.STATS[st0]?live.preChance(sp,e,ctxFor(e,sp.ath)||{}):null;let pr=null;
      if(L){try{pr=live.update(sp,L,cur,row,fl).proj}catch(err){pr=null}}
      if(pr==null&&!M.STATS[st0]?.yn&&st0!=="td"){const mu0=Math.max(.5,sp.line),played=1-fl,rem0=mu0*fl,pace=played>.05?cur/played*fl:rem0,w=mu0<6?played/(played+3):played/(played+1);pr=cur+Math.max(0,(1-w)*rem0+w*pace)}
      if(pr!=null)o.pace=pr}
    return o}
  if(!H||!A)return o;const my=sp.team===H.id?H.score-A.score:A.score-H.score;
  if(sp.kind==="tot"){o.cur=H.score+A.score;if(o.st==="in")o.pace=o.cur+(e.odds&&e.odds.total||44)*fl}else{o.margin=my;o.cover=sp.kind==="sp"?my+sp.line:my}
  return o}
/* when the model has no history for this player or stat: start from the line itself (a book's line sits near the middle of
   the outcomes), scale it to the time left and blend in his pace. Labeled as a rough estimate. */
function roughNfl(sp,cur,fl,clock,score){const mu0=Math.max(.5,sp.line),played=1-fl,rem0=mu0*fl,pace=played>.05?cur/played*fl:rem0,w=mu0<6?played/(played+3):played/(played+1),rem=Math.max(0,(1-w)*rem0+w*pace);
  const need=sp.line-cur;let pO;if(need<0)pO=1;else if(mu0<6){pO=1-M.poisCdf(Math.floor(need),rem)}else pO=1-M.Phi((need-rem)/Math.max(.5,.5*mu0*Math.sqrt(Math.max(.01,fl))));
  return{st:"live",p:sp.side==="u"?1-pO:pO,src:"rough",clock,score,now:`${cur} now, about ${r1(cur+rem)} projected (from the line and his pace)`}}
/* pregame chance for a bet with none (added by hand): the prop model at your line, or DraftKings' game line */
function preBet(sp){if(!sp||sp.sport!=="nfl")return null;if(!N.stats){loadStatic().then(()=>window.LiveUI&&LiveUI.paintTracker());return null}const e=evAny(sp.ev);if(!e)return null;
  if(sp.kind==="prop"){const st0=sp.stat==="td2"?"td":sp.stat;const c=ctxFor(e,sp.ath)||{};const L=M.STATS[st0]?live.preChance(sp,e,c):null;
    if(!L){/* no history: start from the line itself, near the middle of the outcomes */const r=roughNfl(sp,0,1,"","");return{p:r.p,src:"the line itself (no player data)"}}
    return{p:sp.side==="u"?1-L.pO:L.pO,src:"Sharpline's pregame model"}}
  const o=e.odds||{};if(sp.kind==="tot"){if(o.total==null)return null;const pO=1-RK.Phi((sp.line-o.total)/10);return{p:sp.side==="u"?1-pO:pO,src:"DraftKings' game total"}}
  if(o.spread==null)return null;const exp=sp.team===e.home.id?-o.spread:o.spread;return{p:sp.kind==="ml"?RK.Phi(exp/13.5):RK.Phi((exp+sp.line)/13.5),src:"DraftKings' spread"}}
/* ---------- prices you enter ---------- */
let SHEET=null;
function sheetPreview(){const x=SHEET,el=document.getElementById("nfLive");if(!x||!el||x.yn){if(el)el.textContent="";return}
  const Lv=parseFloat(((document.getElementById("nfL")||{}).value||"").replace(",","."));const dk=x.dkL??x.l,L=isNaN(Lv)?dk:Lv;
  const c=x.c,P=M.project(N.I,x.id,x.st,{use:N.model&&N.model.use,opp:c.opp,line:dk,evalLine:L,spread:c.spread,total:c.total,k:kOf(x.st),cal:calOf(x.st)},N.DEF);if(!P||P.p==null){el.textContent="";return}
  const o=parseAm((document.getElementById("nfO")||{}).value),u=parseAm((document.getElementById("nfU")||{}).value);
  const bits=[`At ${L}: Over ${pc1(P.p)} (fair ${am(RK.fairAm(P.p))}) · Under ${pc1(1-P.p)} (fair ${am(RK.fairAm(1-P.p))})`];
  if(o!=null)bits.push(`Over EV ${evs(RK.ev(P.p,o))}`);if(u!=null)bits.push(`Under EV ${evs(RK.ev(1-P.p,u))}`);
  const sd=Math.max(.5,(P.cv||.4)*P.m);if(L!==dk&&Math.abs(L-dk)>(M.STATS[x.st].d==="pois"?1:.6*sd))bits.push("far from DraftKings' line, so this is rougher");
  el.textContent=bits.join(" · ")}
function oddsSheet(x){SHEET=x;let el=document.getElementById("nfOdds");if(!el){el=document.createElement("div");el.id="nfOdds";el.className="sheet";document.body.appendChild(el)}
  const px=priceOf(x.key)||{};const yn=x.yn;
  el.innerHTML=`<div class="sheet-bg" data-nfclose="1"></div><div class="sheet-in"><div class="sheet-h"><div><div class="eyebrow">Your book's price</div><h2>${h(x.name)} · ${h(yn?(x.st==="td2"?"2+ TDs":"Anytime TD"):SHORT[x.st]+" "+x.l)}</h2></div><button class="x" data-nfclose="1">×</button></div>
    <p class="sheet-p">DraftKings' NFL prop prices aren't in the free feed, so EV needs your book's numbers. If your book hangs a different number, type it in the line box and Sharpline prices that number instead.</p>
    ${yn?"":`<div class="f one"><div><label>Your book's line (DraftKings: ${x.dkL??x.l})</label><input id="nfL" inputmode="decimal" placeholder="${x.dkL??x.l}" value="${px.L!=null?px.L:""}"></div></div>`}
    <div class="f two"><div><label>${yn?"Yes":"Over"}</label><input id="nfO" inputmode="text" placeholder="-115" value="${px.o!=null?am(px.o):""}"></div>${yn?"":`<div><label>Under</label><input id="nfU" inputmode="text" placeholder="-105" value="${px.u!=null?am(px.u):""}"></div>`}</div>
    <p class="hint" id="nfLive"></p>
    <div class="slip-b"><button class="ghost" data-nfclear="${h(x.key)}">Clear</button><button class="go2" data-nfsave="${h(x.key)}">Save price</button></div></div>`;el.classList.add("on");sheetPreview();setTimeout(()=>{const i=document.getElementById("nfO");i&&i.focus()},50)}
const parseAm=v=>{const n=parseFloat(String(v||"").replace(/[^\d.+-]/g,""));if(isNaN(n))return null;if(Math.abs(n)<100&&n>1&&n<30)return Math.round(n>=2?(n-1)*100:-100/(n-1));return Math.abs(n)>=100?n:null};

/* ---------- views ---------- */
const VIEWS={top:"nflTop",props:"nflProps",lines:"nflLines",live:"nflLive"};
function weekNav(){const cal=(N.cal||[]).find(c=>+c.value===N.stype)||(N.cal||[]).find(c=>/regular/i.test(c.label));const ents=(cal&&cal.entries)||[];const cur=ents.find(x=>+x.value===N.week);
  const lbl=cur?`${cur.label}${cur.startDate?` · ${new Date(cur.startDate).toLocaleDateString([],{month:"short",day:"numeric"})} to ${new Date(cur.endDate).toLocaleDateString([],{month:"short",day:"numeric"})}`:""}`:`Week ${N.week}`;
  return`<div class="nf-week"><button data-nfwk="-1" aria-label="Previous week" ${N.week<=1&&N.stype===2?"disabled":""}>‹</button><div><b>${h(lbl)}</b><small>${N.week===N.curWeek?"This week":N.week<N.curWeek?"Past week":"Upcoming"}${N.bye&&N.bye.length?` · Bye: ${N.bye.join(", ")}`:""}</small></div><button data-nfwk="1" aria-label="Next week">›</button></div>`}
function gameChip(e,on){const s=e.state==="in"?`<em class="nf-lv">${h(e.detail)}</em>`:e.state==="post"?`<em>Final ${e.away.score}-${e.home.score}</em>`:`<em>${new Date(e.date).toLocaleString([],{weekday:"short",hour:"numeric",minute:"2-digit"})}</em>`;
  return`<button class="chip ${on?"on":""}" data-nfg="${e.id}">${h(e.away.ab)} @ ${h(e.home.ab)} ${s}</button>`}
const fresh=t=>`<span class="nf-fr ${t&&Date.now()-t<10*60000?"ok":"old"}">${ago(t)}</span>`;
const evc=v=>v==null?"ev-na":v>=((typeof SET!=='undefined'&&SET.minEdge)||.02)?"ev-pos":v>-.01?"ev-mid":"ev-neg";

/* the saved NFL Prop Top 10: record by week (data/engine/nfltop, written by scripts/engine/nfltop.mjs) */
let T10REC=null,T10LAST=null,T10RT=0;
async function loadT10Rec(){if(Date.now()-T10RT<5*60000)return;T10RT=Date.now();const R=await getJSON("data/engine/nfltop/record.json").catch(()=>null);T10REC=R;
  const d=R&&R.weeks&&R.weeks.flatMap(w=>w.days).filter(x=>x.graded).map(x=>x.date).sort().pop();
  if(d){const [T,X]=await Promise.all([getJSON(`data/engine/nfltop/${d}.json`).catch(()=>null),getJSON(`data/engine/nfltop/results/${d}.json`).catch(()=>null)]);T10LAST=T?{d,T,X:X||{}}:null}
  const el=document.getElementById("nfT10Rec");if(el)el.innerHTML=t10RecHTML()}
function t10RecHTML(){if(!T10REC){loadT10Rec();return`<div class="hint" style="margin:20px 2px">Loading the record…</div>`}
  const u=v=>(v>0?"+":v<0?"−":"")+Math.abs(v).toFixed(2),R=T10REC,t=R.total,dn=d=>new Date(d+"T12:00:00Z").toLocaleDateString([],{weekday:"short",month:"short",day:"numeric",timeZone:"UTC"});
  if(!R.weeks||!R.weeks.length)return`<div class="eyebrow tk-h" style="margin:24px 4px 6px">Record by week</div><p class="hint">No saved game days yet. The first list is saved about 6 hours before the next kickoff.</p>`;
  return`<div class="eyebrow tk-h" style="margin:24px 4px 8px">Record by week</div>
    <div class="t10p-sum"><div><small>Season</small><b class="tk-n">${t.W}-${t.L}${t.PV?"-"+t.PV:""}</b></div><div><small>Units</small><b class="tk-n ${t.units>0?"pos":t.units<0?"neg":""}">${u(t.units)}</b></div><div><small>Picks graded</small><b class="tk-n">${t.graded}</b></div></div>
    <p class="hint" style="margin:6px 2px 10px">1 unit flat at -115 per pick. Graded every morning after games.</p>
    <div class="t10p-list">${R.weeks.map(w=>`<div class="t10p-row nf-wk ${w.units>0?"W":w.units<0?"L":"pend"}"><span class="t10p-rk">W${w.week}</span><span class="t10p-pk"><b>Week ${w.week}</b> ${w.days.map(d=>`${dn(d.date).split(",")[0]} ${d.W}-${d.L}${d.graded<d.picks?" (…)":""}`).join(" · ")}</span><span class="t10p-act">${w.W}-${w.L}</span><span class="t10p-res">${u(w.units)}</span></div>`).join("")}</div>
    ${T10LAST?`<div class="eyebrow tk-h" style="margin:22px 4px 8px">Last graded day · ${dn(T10LAST.d)}</div><div class="t10p-list">${T10LAST.T.list.map(x=>{const r=T10LAST.X[x.id],res=r?r.res:null;return`<div class="t10p-row ${res||"pend"}"><span class="t10p-rk">${x.rank}</span><span class="t10p-pk"><b>${h(x.name)}</b> ${x.side==="o"?"O":"U"} ${x.line} ${h(x.stat)} <span class="t10p-pr">${h(x.game)}</span></span><span class="t10p-act">${r&&r.detail?h((r.detail.match(/ (\d+(?:\.\d+)?) /)||[])[1]||"–"):"–"}</span><span class="t10p-res">${res==="W"?"✓":res==="L"?"✕":res==="P"?"Push":res==="V"?"Void":"…"}</span></div>`}).join("")}</div>`:""}`}
/* the NFL Prop Top 10 rule, shared by the Board and the daily tracker (scripts/engine/nfltop.mjs): sides near 50/50 on stats
   that beat 54% out of sample, one per player, best EV first (at your price, or the stand-in until you enter one) */
function t10Cand(){return allProps().filter(x=>x.p!=null&&!x.why&&x.e.state==="pre"&&!(x.inj&&(x.inj.lv==="out"||x.inj.lv==="doubt")))}
function t10List(cand){cand=cand||t10Cand();const seen=new Set(),t10=[];cand.filter(x=>trusted(x.st)&&near(x)&&!x.yn).map(x=>({x,ev:gradeNfl(x).ev})).filter(o=>o.ev!=null).sort((a,b)=>b.ev-a.ev).forEach(o=>{if(t10.length>=10||seen.has(o.x.id))return;seen.add(o.x.id);t10.push(o.x)});return t10}
function topHTML(){computeRelNfl();const L=allProps();const pre=N.events.filter(e=>e.state==="pre"),loaded=pre.filter(e=>N.props[e.id]).length;
  const cand=L.filter(x=>x.p!=null&&!x.why&&x.e.state==="pre"&&!(x.inj&&(x.inj.lv==="out"||x.inj.lv==="doubt")));
  const priced=cand.filter(x=>x.price!=null&&x.ev!=null),minE=(typeof SET!=='undefined'&&SET.minEdge)||.02;
  const qual=priced.filter(x=>x.ev>=minE&&near(x)&&(trusted(x.st)||x.yn)&&["B","A","S"].includes(gradeNfl(x).g)).sort((a,b)=>(gradeNfl(b).evLo??b.ev)-(gradeNfl(a).evLo??a.ev));
  const sel=RK.selectTop(qual.map(x=>({...x,base:x.key,ath:x.id,gi:x.e.id,conf:"Medium"})),{max:10,perPlayer:(typeof SET!=='undefined'&&SET.perPlayer)||"1",perGame:(typeof SET!=='undefined'&&SET.perGame)||"3",minEdge:minE}).out;
  const watch=[];const seenP=new Set();cand.filter(x=>trusted(x.st)&&x.price==null&&near(x)).sort((a,b)=>(b.ev??-9)-(a.ev??-9)||Math.abs(a.p-.5)-Math.abs(b.p-.5)).forEach(x=>{if(seenP.has(x.id)||watch.length>=12)return;seenP.add(x.id);watch.push(x)});
  /* next kickoff: games starting within 30 hours get their own section so tonight never hides behind Sunday */
  const soonE=pre.filter(e=>Date.parse(e.date)-Date.now()<30*3600e3);const soonIds=new Set(soonE.map(e=>e.id));
  const soon=[];const perP={};cand.filter(x=>soonIds.has(x.e.id)&&trusted(x.st)&&near(x)).sort((a,b)=>(b.ev??-9)-(a.ev??-9)||b.p-a.p).forEach(x=>{if(soon.length>=8||(perP[x.id]||0)>=2)return;perP[x.id]=(perP[x.id]||0)+1;soon.push(x)});
  const soonT=soonE.map(e=>`${e.away.ab} @ ${e.home.ab} ${new Date(e.date).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"})}`).join(" · ");
  const soonDay=soonE.length&&new Date(soonE[0].date).toDateString()===new Date().toDateString()?"Tonight":"Next up";
  /* coverage: every line accounted for */
  const all=L.length,mod=L.filter(x=>!x.why).length,why={};L.forEach(x=>{const k=x.why||(!x.e||x.e.state!=="pre"?"started":x.inj&&(x.inj.lv==="out"||x.inj.lv==="doubt")?"inj":!trusted(x.st)&&!x.yn?"untrusted":x.price==null?"noPrice":x.ev<minE?"belowMin":"qualified");why[k]=(why[k]||0)+1});
  const W={notModeled:"Not modeled (defense, longest completion, first TD)",noPlayer:"Player not on this game's rosters",noHist:"Fewer than 2 games this season",started:"Game started or final",inj:"Out or doubtful",untrusted:"Stat had no backtested edge",noPrice:"Trusted stat, waiting for a price",belowMin:"Priced, below your minimum",qualified:"Priced and qualified"};
  const cov=`<details class="gcard cov"><summary><span class="eyebrow">How this week's NFL slate was evaluated</span><b>${pre.length} games to play · ${loaded} with DraftKings lines loaded · ${all} player lines · ${mod} modeled · ${priced.length} priced · ${qual.length} qualified</b>
    <div class="verdict v-${priced.length?"ok":"warn"}"><b>${priced.length?"Priced.":"No prices yet."}</b> ${priced.length?`${priced.length===1?"1 line has":priced.length+" lines have"} a price you entered or scanned.`:"ESPN's free NFL feed has DraftKings' prop lines but not their prices. Enter your book's odds or scan a screenshot and the Top List ranks by EV."}</div></summary>
    <div class="cv-t"><div class="cv-r cv-hd"><span>Where every line ended up</span><span>Lines</span></div>${Object.entries(why).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`<div class="cv-r"><span>${h(W[k]||k)}</span><span>${v}</span></div>`).join("")}</div>
    <div class="cv-t"><div class="cv-r cv-hd"><span>Backtest by stat (out of sample, ${N.model?N.model.lines:0} lines)</span><span>Right side</span></div>${N.model?Object.entries(N.model.byStat).sort((a,b)=>(b[1].hit||0)-(a[1].hit||0)).map(([k,b])=>`<div class="cv-r"><span>${h(LBL[k]||k)} ${trusted(k)?"<b class='pos'>trusted</b>":""}</span><span>${b.hit!=null?pc1(b.hit)+" of "+b.picks:"no edge"}</span></div>`).join(""):""}</div>
    <p class="hint">At standard −110 a side has to win 52.4% to break even. Only trusted stats can reach the Top List: the hit rate has to survive a multiple-testing correction on a weekly walk-forward and hold at 52.4% or better on the last 3 weeks (held out) and without its best week. Every factor is switched on only for stats where it lowered out-of-sample error. Details are on the Methodology page.</p></details>`;
  /* ---------- NBA-style pieces: the same tiles, cards, grades and buttons as the NBA Top List ---------- */
  const minPct=Math.round(minE*100),bets=(typeof BETS!=="undefined"?BETS:[]).filter(b=>b.sport==="nfl"||(b.spec&&b.spec.sport==="nfl")||(b.legs&&b.legs.length&&b.legs.every(l=>l.sport==="nfl"||(l.spec&&l.spec.sport==="nfl"))));
  const S=typeof trackStats==="function"?trackStats(bets):{n:0},open=bets.filter(b=>!b.res).length,first=pre.slice().sort((a,b)=>Date.parse(a.date)-Date.parse(b.date))[0];
  /* injuries only for teams playing in the week on screen */
  const wkTeams=new Set(N.events.flatMap(e=>[String(e.home.id),String(e.away.id)])),injN=Object.keys(N.inj||{}).filter(id=>{const a=ath(id);return a&&wkTeams.has(String(a[2]))}).length,best=sel[0]||null;
  const kick=e=>new Date(e.date).toLocaleString([],{weekday:"short",hour:"numeric",minute:"2-digit",timeZoneName:"short"});
  const tile=(k,v,sub,act)=>`<div class="dt"${act?` data-v="${act}"`:""}><div class="k">${k}</div><div class="v">${v}</div><div class="s">${sub}</div></div>`;
  const dash=`<div class="dash">
    ${tile(soonE.length?soonDay:"This week",soonE.length?soonE.map(e=>`${e.away.ab} @ ${e.home.ab}`).join(", "):`${pre.length} game${pre.length===1?"":"s"}`,soonE.length?`Kickoff ${kick(soonE[0])} · ${pre.length} games left this week`:first?`Next kickoff ${kick(first)}`:"No games left this week")}
    ${tile("Best priced edge",best?`<span style="color:var(--over)">${evs(best.ev)}</span>`:"None yet",best?h(best.name+" "+(best.side==="o"?"Over":"Under")+" "+best.l):priced.length?`Below your ${minPct}% minimum`:"Enter a price to see EV")}
    ${tile("Your NFL record",S.n?`${S.W}-${S.L}${S.P?"-"+S.P:""}`:"No bets yet",S.n?`ROI ${(S.roi>=0?"+":"")+(S.roi*100).toFixed(1)}% · ${open} open`:open?`${open} open`:"Track bets to see results","track")}
    ${tile("Injury report",!N.events.length?"–":injN?`${injN} listed`:"None listed",N.events.length?"ESPN, teams playing this week":"No games this week")}</div>`;
  const grade=ev=>ev==null?null:ev>=.08?"S":ev>=.04?"A":ev>=.02?"B":ev>=-.015?"C":ev>=-.05?"D":"F";/* old EV scale, kept only for game lines */
  const conf=x=>{const b=N.model&&N.model.byStat[x.st];const n=x.P&&x.P.n||0;const lv=!trusted(x.st)||n<4||x.far?"Low":b&&b.hit>=.58&&n>=6?"High":"Medium";return{lv}};
  /* -110 is only a fair stand-in when the side is near a coin flip; lopsided props (70%+) are priced far past -110, so they get no stand-in grade */
  const card=(x,i,w)=>{const GN=gradeNfl(x),g=GN.g,gEv=GN.ev??null,assumed=!!GN.assumed&&g!=null,cf=conf(x),op=x.c?T(x.c.opp)[0]:"",tm=T(x.tid)[0],sd=x.side==="o"?"Over":"Under";
    const head=x.yn?`${x.name} ${x.st==="td2"?"2+ TDs":"Anytime TD"}`:`${x.name} ${sd} ${x.l} ${SHORT[x.st]||LBL[x.st]}`;
    const cell=(k,v,c)=>`<div class="st"><div class="k">${k}</div><div class="v"${c?` style="color:${c}"`:""}>${v}</div></div>`;
    const bk=typeof BOOK!=="undefined"?BOOK:"your book";const need=x.p!=null?RK.fairAm(x.p/(1+minE)):null;
    const call=x.price!=null?(x.ev>=minE?`Best price: ${h(x.bk||bk)} ${am(x.price)}`:`${h(x.bk||bk)} ${am(x.price)} · needs ${am(need)} or better to qualify`):`No price yet · bet it at ${am(x.fair)} or better · ${am(need)} to clear your ${minPct}%`;
    const last=x.P&&x.P.last&&x.P.last.length?x.P.last.join(", "):null,mv=x.lo!=null&&x.lo!==x.l&&!x.alt?`DraftKings opened ${x.lo}, now ${x.l}.`:"";
    const det=`<details class="tdet"><summary>Why Sharpline rates it</summary><ul>
      <li><b>Projection:</b> ${x.yn?"touchdown rate this season":r1(x.P&&x.P.m)+" against a line of "+x.l}. ${h(((x.P&&x.P.parts)||[]).join("; "))}</li>
      <li><b>Backtest:</b> ${h(btNote(x.st))}.</li>
      ${last?`<li><b>Recent games:</b> ${h(last)}${x.P.hits!=null&&x.P.n?` · ${x.P.hits} of ${x.P.n} over ${x.alt?x.dkL:x.l}`:""}.</li>`:""}
      ${x.price!=null?`<li><b>Price:</b> ${h(x.bk||bk)} ${am(x.price)} implies ${pc1(RK.imp(x.price))}; Sharpline has ${pc1(x.p)}.</li>`:`<li><b>Price:</b> ESPN's free feed has DraftKings' line but not its price, so EV needs your book's odds.</li>`}
      ${mv?`<li><b>Line move:</b> ${mv}</li>`:""}${x.alt?`<li><b>Your line:</b> priced at ${x.l}; DraftKings is at ${x.dkL}${x.far?", far enough that the estimate is rough":""}.</li>`:""}
      ${x.inj?`<li><b>Injury:</b> ${h(x.inj.st)}${x.inj.txt?" · "+h(x.inj.txt):""}.</li>`:""}
      ${x.price!=null&&x.ev!=null?`<li><b>Grade ${window.SLProps?SLProps.gradeFromEv(x.ev):""}:</b> ${evs(x.ev)} expected value at ${am(x.price)}.</li>`:`<li><b>No grade:</b> it needs a real price; ${evs(gEv)} would be the EV at an assumed ${NFL_STANDIN}.</li>`}
      <li><b>Freshness:</b> DraftKings line updated ${ago(Date.parse(x.upd))}.</li></ul></details>`;
    return`<div class="top${w?" lean":""}" data-nfrow="${h(x.key)}"><div class="rank${!w&&i>=9?" r2":""}">${w?"":i+1}</div>
      <div class="kind">${(()=>{/* Dec 1 review: one grade, from EV at a real price (Settings cut points); no slate-grade letter; near misses get no badge */
        const gF=x.price!=null&&x.ev!=null&&window.SLProps?SLProps.gradeFromEv(x.ev):null,R=NREL[x.key];
        return (w?"":gF?`<span class="grade g-${gF} md" title="Grade from EV at your price">${gF}</span>`:"")+(R&&!w?`<span class="mine">ranked ${R.rank} of ${NREL_N} this week</span>`:"")+(!gF&&!w?`<span class="mine">no price yet</span>`:"")})()}${w?'<span class="lean-tag">'+(x.price!=null?"Not an edge yet":"Needs a price")+'</span>':`<span class="conf c-${cf.lv}">${cf.lv} confidence</span>`} ${x.yn?"Touchdown":sd+" · "+h(LBL[x.st])} ${x.price!=null?'<span class="mine">Your odds</span>':""}${x.inj?` <span class="inj inj-${x.inj.lv==="quest"?"quest":"doubt"}">${h(x.inj.st)}</span>`:""}</div>
      <div class="face" data-nfprof="${x.id}">${nflAvatar(x.id)}<div><h3 style="margin:0">${h(head)}</h3><div style="font:700 12px Archivo;color:var(--mute);margin-top:3px">${h(tm)} ${x.c&&x.c.side==="home"?"vs":"@"} ${h(op)} · ${h(LBL[x.st]||"")} · ${h(kick(x.e))}</div></div></div>
      <div class="fairwrap"><div class="fairrow"><div><small>Fair price</small><b>${am(x.fair)}</b></div><div class="bet"><small>Bet at</small><b>${need!=null?am(need):"–"}</b></div><div><small>${x.price!=null?h(x.bk||bk):"Your book"}</small><b class="${x.price!=null&&x.ev>=minE?"ok":"no"}">${x.price!=null?am(x.price):"–"}</b></div></div>
      <div class="fairnote">${x.price!=null?(x.ev>=minE?`${h(x.bk||bk)}'s price is good enough to bet.`:`Only bet it if your book pays ${am(need)} or better.`):`DraftKings' free NFL feed has no prices. Bet it only at ${am(need)} or better.`}</div>
      <div class="t10act nf-act2"><button class="addbtn leg t10add${window.TR2&&TR2.hasKey&&TR2.hasKey("n:"+x.key)?" in":""}" data-nfslip="${h(x.key)}">${window.TR2&&TR2.hasKey&&TR2.hasKey("n:"+x.key)?"✓ In bet slip":"+ Add to bet slip"}</button><button class="addbtn mine-btn${x.price!=null?" in":""}" data-nfpx="${h(x.key)}">${x.price!=null?"✎ Edit odds":"✎ Enter "+h(bk)+"'s odds"}</button></div>
      <details class="more"><summary>More numbers</summary>
      <div class="stats">${cell("Sharpline",pc(x.p))}${cell("Price implies",x.price!=null?pc(RK.imp(x.price)):gEv!=null?pc(RK.imp(NFL_STANDIN))+" at "+NFL_STANDIN:"needs a price")}${cell(x.ev!=null?"Expected value":"EV at "+NFL_STANDIN,gEv!=null?evs(gEv):"–",gEv==null?null:gEv>=0?"var(--over)":"var(--under)")}</div>
      <div class="stats s2">${cell("Projection",x.yn?"–":r1(x.P&&x.P.m))}${cell("Fair price",am(x.fair))}${cell("Confidence",cf.lv)}</div>
      ${det}<p class="hint" style="margin:8px 0 0">${call}</p></details></div></div>`};
  const seg=`<div class="seg bview" style="margin:12px 0 4px"><button data-nfbview="bets" class="${N.bview!=="t10"?"on":""}">Bets</button><button data-nfbview="t10" class="${N.bview==="t10"?"on":""}">Prop Top 10</button></div>`;
  if(N.bview==="t10"){/* the same rule as the NBA Prop Top 10: sides near 50/50, one per player, best EV first (at your price, or at -110 until you enter one); trusted stats only */
    const t10=t10List(cand);
    return`${weekNav()}${dash}${seg}<p class="hint" style="margin:6px 2px 10px"><b style="color:var(--ink)">The model's ten best sides this week, not bets by default.</b> One per player, near 50/50, on stats that beat 54% out of sample, ranked by EV at your price or at ${NFL_STANDIN} until you enter one. Bet one only if your book pays the "Bet at" price or better. Each game day's list is saved about 6 hours before the first kickoff and graded the morning after; the record is below, week by week.</p>
      ${t10.length?`<div class="nf-tops">${t10.map((x,i)=>card(x,i)).join("")}</div>`:`<div class="hint" style="margin:14px 2px">No qualifying sides yet this week; they appear once DraftKings posts player lines.</div>`}
      <div id="nfT10Rec">${t10RecHTML()}</div>`}
  return`${weekNav()}${dash}${seg}
    <div class="scanline" style="margin:12px 2px;font:700 12.5px Archivo">Scanned ${all} DraftKings props from ${new Set(L.map(x=>x.id)).size} players in ${loaded} games. ${mod} priced by the model.</div>${cov}
    ${soon.length?`<div class="eyebrow tk-h">${soonDay} · ${h(soonT)}</div><p class="hint">Strongest sides on backtested stats for the next game. A side is a bet only if your book's price beats "Fair".</p><div class="nf-tops">${soon.map((x,i)=>card(x,i,!(x.price!=null&&x.ev>=minE))).join("")}</div>`:""}
    ${sel.length?`<div class="eyebrow tk-h">Top NFL bets · priced, positive EV</div><div class="nf-tops">${sel.map((x,i)=>card(L.find(y=>y.key===x.key)||x,i)).join("")}</div>`:`<div class="hint" style="margin:14px 2px"><b style="color:var(--ink)">No bet qualifies right now.</b> ${priced.length?"None of the prices you entered clear your minimum EV on a trusted stat.":watch.length?"Sharpline won't fill the list without prices. Closest to qualifying, one per player (not recommendations):":"Sharpline won't fill the list without prices."}</div>`}
    ${watch.length?`${sel.length?`<div class="eyebrow tk-h">Worth price-checking</div>`:""}<div class="nf-tops">${watch.map((x,i)=>card(x,i,1)).join("")}</div>`:""}`}

/* the NBA jersey avatar, in NFL team colors */
let nfUid=0;function nflAvatar(id){const a=ath(id),t=a?T(a[2]):T(""),c1=t[2]||"#333",c2=t[3]||"#999",num=a&&a[3]?String(a[3]):((a&&a[0]||"?").split(" ").map(w=>w[0]).join("").slice(0,2)),fs=num.length>2?24:num.length>1?30:34,k="nfj"+(nfUid++);
  const inj=N.inj[id],ring=inj&&inj.lv==="out"?"st-out":inj?"st-q":"";
  return`<span class="jav ${ring}"><svg viewBox="0 0 100 100" aria-label="${h(a?a[0]:"")}, ${h(t[0])}${a&&a[3]?" number "+h(a[3]):""}"><defs><clipPath id="${k}"><rect width="100" height="100" rx="24"/></clipPath></defs><g clip-path="url(#${k})">
  <rect width="100" height="100" fill="${c1}"/><g transform="translate(50 106) scale(1.32) translate(-50 -104)"><g class="jsy"><path d="M23 106V64c0-11 6-17 13-19l3-15h8c1 9 1 13 3 13s2-4 3-13h8l3 15c7 2 13 8 13 19v42z" fill="#f4f1ea"/>
  <path d="M39 30c1 10 5 16 11 16s10-6 11-16" fill="none" stroke="${c2}" stroke-width="3.2" stroke-linecap="round"/><path d="M36 45c-4 2-8 7-9 14M64 45c4 2 8 7 9 14" fill="none" stroke="${c2}" stroke-width="3" stroke-linecap="round" opacity=".9"/>
  <text x="50" y="80" text-anchor="middle" font-family="Archivo" font-weight="900" font-size="${fs}" fill="${c1}" stroke="${c2}" stroke-width="1.2" paint-order="stroke">${h(num)}</text></g></g></g></svg></span>`}

function propsHTML(){computeRelNfl();const L=allProps().filter(x=>N.f.g==="all"||x.e.id===N.f.g);const f=N.f;
  let rows=L.filter(x=>(f.pos==="all"||x.pos===f.pos)&&(f.st==="all"||x.st===f.st)&&(!f.q||(x.name+" "+T(x.tid)[0]+" "+T(x.tid)[1]).toLowerCase().normalize("NFD").replace(/[^a-z0-9 ]/g,"").includes(String(f.q).toLowerCase().normalize("NFD").replace(/[^a-z0-9 ]/g,"").trim()))&&(f.side==="all"||x.side===f.side||f.side==="priced"&&x.price!=null));
  const so={gap:(a,b)=>(trusted(b.st)?1:0)-(trusted(a.st)?1:0)||(b.p??-1)-(a.p??-1),ev:(a,b)=>(b.ev??-9)-(a.ev??-9),line:(a,b)=>b.l-a.l,name:(a,b)=>a.name.localeCompare(b.name),stat:(a,b)=>STAT_ORDER.indexOf(a.st)-STAT_ORDER.indexOf(b.st)||(b.p??0)-(a.p??0)}[f.sort]||(()=>0);rows.sort(so);
  const stats=STAT_ORDER.filter(s=>L.some(x=>x.st===s)),games=N.events;
  const ld=N.events.filter(e=>e.state==="pre"&&!N.props[e.id]).length;
  const row=x=>{const isY=x.yn;return`<div class="nf-tr" data-nfrow="${h(x.key)}"><div class="c-pl">${jersey(x.id,"sm")}<div><span class="nf-name" data-nfprof="${x.id}">${h(x.name)}</span>${x.inj?` <span class="inj inj-${x.inj.lv==="out"?"out":x.inj.lv==="doubt"?"doubt":"quest"}">${h(x.inj.st)}</span>`:""}<small>${h(x.posL)} · ${h(T(x.tid)[0])}${x.c?` ${x.c.side==="home"?"vs":"@"} ${h(T(x.c.opp)[0])}`:""}</small></div></div>
    <div class="c-st">${h(SHORT[x.st]||x.st)}</div><div class="c-ln"><b>${isY?"Yes":x.l}</b>${x.alt?`<small class="nf-alt">yours · DK ${x.dkL}</small>`:x.lo!=null&&x.lo!==x.l?`<small>opened ${x.lo}</small>`:""}</div>
    <div class="c-pj">${x.P&&x.P.m!=null&&!isY?`<b>${r1(x.P.m)}</b>${bar(x)}`:x.why==="noHist"?"<small>under 2 games</small>":x.why?"<small>not modeled</small>":"–"}</div>
    <div class="c-ch">${(()=>{const gF=x.price!=null&&x.ev!=null&&window.SLProps?SLProps.gradeFromEv(x.ev):null;return gF?`<span class="grade g-${gF}" title="Grade from EV at your price">${gF}</span> `:""})()}${x.nolean?`<b class="ev-na">No lean</b><small>backtest found no edge</small>`:x.p!=null?`<b class="pick ${x.side}">${isY?"Yes":x.side==="o"?"Over":"Under"} ${pc(x.p)}</b><small>fair ${am(x.fair)}</small>`:`<small>${h(gradeNfl(x).why)}</small>`}</div>
    <div class="c-ev">${x.price!=null?`<b class="${evc(x.ev)}">${evs(x.ev)}</b><small>${am(x.price)} ${h(x.bk||"")}</small>`:x.p!=null?`<button class="lnk" data-nfpx="${h(x.key)}">Enter price</button>`:""}</div>
    <div class="c-bt" title="${h(btNote(x.st))}">${trusted(x.st)?"<b class='pos'>✓</b>":"<small>–</small>"}</div></div>`};
  return`${weekNav()}<div class="nf-filters">
    <div class="chiprow"><button class="chip ${f.g==="all"?"on":""}" data-nfg="all">All games</button>${games.map(e=>gameChip(e,f.g===e.id)).join("")}</div>
    <div class="chiprow">${["all","QB","RB","WR","TE","K"].map(p=>`<button class="chip s ${f.pos===p?"on":""}" data-nfpos="${p}">${p==="all"?"All positions":p}</button>`).join("")}</div>
    <div class="nf-ctl"><input type="search" id="nfq" placeholder="Search player or team" value="${h(f.q)}"><select id="nfst"><option value="all">All stats</option>${stats.map(s=>`<option value="${s}" ${f.st===s?"selected":""}>${h(LBL[s]||s)}</option>`).join("")}</select>
      <select id="nfsort">${[["gap","Strongest side, backtested stats first"],["ev","Highest EV (priced)"],["stat","By stat"],["line","Line, high to low"],["name","Player name"]].map(([v,l])=>`<option value="${v}" ${f.sort===v?"selected":""}>${l}</option>`).join("")}</select>
      <span class="seg sm">${[["all","Both"],["o","Overs"],["u","Unders"],["priced","Priced"]].map(([v,l])=>`<button class="${f.side===v?"on":""}" data-nfside="${v}">${l}</button>`).join("")}</span></div></div>
    ${(()=>{const nz=v=>String(v||"").toLowerCase().normalize("NFD").replace(/[^a-z0-9 ]/g,""),q=nz(f.q).trim();if(q.length<2||!N.stats)return"";const hits=Object.entries(N.stats.ath).filter(([,a])=>nz(a[0]).includes(q)&&a[5]!=="practiceSquad").sort((a,b)=>(/^(QB|RB|WR|TE)$/.test(b[1][1])?1:0)-(/^(QB|RB|WR|TE)$/.test(a[1][1])?1:0)).slice(0,8);
      return hits.length?`<div class="nf-plist">${hits.map(([id,a])=>`<button data-nfprof="${h(id)}">${h(a[0])}<small>${h(a[1])} · ${h(T(a[2])[0])}</small></button>`).join("")}</div>`:""})()}
    <p class="hint">${rows.length} of ${L.length} lines. DraftKings lines via ESPN; no prices in the free feed, so EV appears once you enter or scan a price. ✓ = stat with a backtested edge.${ld?` Loading ${ld} more game${ld===1?"":"s"}…`:""}</p>
    <div class="nf-table"><div class="nf-tr nf-th"><div>Player</div><div>Stat</div><div>Line</div><div>Projection</div><div>Sharpline</div><div>EV</div><div>BT</div></div>${rows.slice(0,400).map(row).join("")||`<div class="empty"><b>No lines match</b>Try another filter or week.</div>`}</div>
    ${rows.length>400?`<p class="hint">Showing 400 of ${rows.length}. Narrow by game, position or stat.</p>`:""}`}
function bar(x){if(!x.P||x.P.m==null)return"";const mx=Math.max(x.l,x.P.m)*1.25||1,lp=Math.min(100,x.l/mx*100),pp=Math.min(100,x.P.m/mx*100);return`<span class="nf-bar"><i style="width:${pp}%" class="${x.P.m>x.l?"o":"u"}"></i><em style="left:${lp}%"></em></span>`}

function linesHTML(){const evs2=N.events;
  const card=e=>{const mk=gameMarkets(e),P=N.props[e.id];const tl=P?P.team:[];const st=e.state==="in"?`<em class="nf-lv">${h(e.detail)}</em>`:e.state==="post"?`<em>Final</em>`:`<em>${new Date(e.date).toLocaleString([],{weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})}</em>`;
    const side=(m,S,s)=>`<div class="nf-ms"><span>${S.t?h(S.t.ab)+" ":""}${m.k==="tot"?(S.side==="o"?"Over ":"Under "):""}${S.line!=null?`<b>${S.line>0&&m.k==="sp"?"+":""}${S.line}</b>`:""}</span><b class="nf-price">${am(S.price)}</b><small>${S.open!=null?`opened ${S.open>0&&m.k!=="tot"?"+":""}${S.open} · `:""}fair ${pc1(S.fair)}${S.price!=null&&S.fair!=null?` · EV ${evs(RK.ev(S.fair,S.price))}`:""}</small>${e.state==="pre"&&S.price!=null?`<span class="nf-ba"><button class="lnk" data-nflt="${e.id}|${m.k}|${s}">Track</button><button class="lnk" data-nflp="${e.id}|${m.k}|${s}">+ Parlay</button></span>`:""}</div>`;
    const tg={};tl.forEach(x=>{const k=x.per+" "+x.mk;(tg[k]=tg[k]||[]).push(x)});
    const nx=N.stats&&N.stats.next&&N.stats.next[e.id];const wxs=nx?(nx.ven&&nx.ven.in?"Indoors":nx.wx?`${nx.wx.temp}°F, wind ${nx.wx.wind} mph${nx.wx.rain>=1?", rain":""} (forecast)`:""):"";
    return`<div class="nf-game"><div class="nf-gh">${logo(e.away.id)}<div><b>${h(e.away.short)}</b><small>${h(e.away.rec||"")}</small></div><span class="nf-at">${e.state==="pre"?"@":`${e.away.score}–${e.home.score}`}</span><div><b>${h(e.home.short)}</b><small>${h(e.home.rec||"")}</small></div>${logo(e.home.id)}${st}</div>
      ${mk.length?`<div class="nf-mk">${mk.map(m=>`<div class="nf-mr"><div class="nf-ml">${m.lbl}</div>${side(m,m.a,"a")}${side(m,m.b,"b")}</div>`).join("")}</div>${wxs?`<div class="nf-wx">${h(nx.ven&&nx.ven.n||"")} · ${h(wxs)}</div>`:""}<div class="nf-src">${h(e.odds.book)} via ESPN ${fresh(N.sbTs)} · fair = DraftKings' price with the vig removed, so EV at DraftKings is the vig. </div>${window.GameModel?(()=>{const sp=mk.find(z=>z.k==="sp"),tt=mk.find(z=>z.k==="tot");const btn=(k,side)=>{if(e.state!=="pre")return"";const m=mk.find(z=>z.k===k);if(!m)return"";const sd=k==="tot"?(side==="over"?(m.a.side==="o"?"a":"b"):(m.a.side==="u"?"a":"b")):((m.b.t&&m.b.t.id===e.home.id)===(side==="home")?"b":"a");
      return(sd==="a"?m.a:m.b).price!=null?` <button class="lnk gm-pl" data-nflp="${e.id}|${k}|${sd}">+ Parlay</button>`:""};
    return GameModel.html("nfl",e.home.ab,e.away.ab,sp&&sp.b?sp.b.line:null,tt&&tt.a?tt.a.line:null,btn)})():""}`:`<div class="hint">No DraftKings game line posted.</div>`}
      ${Object.keys(tg).length?`<details class="nf-more"><summary>Team totals, halves and quarters · lines only</summary><div class="nf-tl">${Object.entries(tg).map(([k,xs])=>`<div><b>${h(k)}</b> ${xs.slice(0,6).map(x=>`<span>${x.team?h(T(x.team)[0])+" ":""}${x.l!=null?(x.mk==="Spread"&&x.l>0?"+":"")+x.l:"listed"}</span>`).join(" ")}</div>`).join("")}</div><p class="hint">ESPN lists these DraftKings lines without prices.</p></details>`:""}</div>`};
  return`${weekNav()}<div class="nf-games">${evs2.map(card).join("")||`<div class="empty"><b>No games this week</b></div>`}</div>
    <details class="gcard xp" style="padding:14px"><summary class="eyebrow">Expert check · no influence</summary><p class="hint">Same rule as NBA: outside picks only count with a record graded at the posted price, 200+ picks, positive closing-line value. No free NFL source meets it, so every expert gets 0% and nothing here is opinion.</p></details>`}

async function liveHTML(){const live=N.events.filter(e=>e.state==="in");if(!live.length){const nx=N.events.find(e=>e.state==="pre");return`${weekNav()}<div class="empty"><b>No NFL game in progress</b>${nx?`Next kickoff: ${h(nx.away.ab)} @ ${h(nx.home.ab)}, ${new Date(nx.date).toLocaleString([],{weekday:"short",hour:"numeric",minute:"2-digit"})}. Games turn live from ESPN's official status, not the clock.`:""}</div>`}
  await Promise.all(live.map(e=>summary(e.id,20000)));
  return`${weekNav()}${live.map(e=>{const B=N.box[e.id]||{};const sbs=window.Scorebug?Scorebug.fromEvent("nfl",e):null;
    return`<div class="nf-game live">${sbs?`<canvas class="sb-c" data-sb="${h(JSON.stringify({...sbs,detail:e.detail||""}))}" aria-label="${h(`${e.away.ab} ${e.away.score}, ${e.home.ab} ${e.home.score}, ${e.detail}`)}"></canvas>`:`<div class="nf-gh">${logo(e.away.id)}<div><b>${h(e.away.short)}</b><small>${h(e.away.rec||"")}</small></div><span class="nf-at big">${e.away.score}–${e.home.score}</span><div><b>${h(e.home.short)}</b><small>${h(e.home.rec||"")}</small></div>${logo(e.home.id)}<em class="nf-lv">${h(e.detail)}</em></div>`}
      ${window.Replay&&(B.plays||[]).length?`<div class="nf-rp" data-rpg="${h(e.id)}"></div>`:""}${nfBox(e,B)}</div>`}).join("")}`}

/* ---------- box score: line score, team toggle, players by unit (same layout as the NBA box score) ---------- */
const tTag=t=>`<span class="lv-tm" style="--c1:${h(t.color)};--c2:${h(t.alt)}">${h(t.ab)}</span>`;
function nfLines(e,B){const C=B.comp||[],A=C.find(c=>!c.home),H=C.find(c=>c.home),a=(A&&A.ls)||[],hh=(H&&H.ls)||[],n=Math.max(4,a.length,hh.length);if(!a.length&&!hh.length)return"";
  const per=i=>i<4?String(i+1):(i===4?"OT":"OT"+(i-3)),cur=e.state==="in"?e.period-1:-1;
  const row=(t,ls,win)=>`<tr><th>${tTag(t)}<span class="bx-nm">${h(t.short||"")}</span></th>${Array.from({length:n},(_,i)=>`<td class="${i===cur?"cur":""}">${ls[i]??(i<4?"–":"")}</td>`).join("")}<td class="t${win?" win":""}">${t.score}</td></tr>`;
  return`<div class="bx-ls"><table><thead><tr><th></th>${Array.from({length:n},(_,i)=>`<th class="${i===cur?"cur":""}">${per(i)}</th>`).join("")}<th class="t">T</th></tr></thead><tbody>${row(e.away,a,e.away.score>e.home.score)}${row(e.home,hh,e.home.score>e.away.score)}</tbody></table></div>`}
const NFTS=[["firstDowns","1st downs"],["totalYards","Total yards"],["netPassingYards","Passing"],["completionAttempts","Comp/Att"],["yardsPerPass","Yards per pass"],["rushingYards","Rushing"],["rushingAttempts","Rush attempts"],["yardsPerRushAttempt","Yards per rush"],["thirdDownEff","3rd down"],["fourthDownEff","4th down"],["redZoneAttempts","Red zone"],["totalPenaltiesYards","Penalties"],["turnovers","Turnovers"],["sacksYardsLost","Sacks"],["possessionTime","Possession"]];
const NFLOW=new Set(["totalPenaltiesYards","turnovers","sacksYardsLost"]);
function nfTeam(e,B){const T=B.teams||[],tA=T.find(t=>String(t.id)===String(e.away.id)),tH=T.find(t=>String(t.id)===String(e.home.id));if(!tA||!tH)return`<div class="hint">Team stats aren't posted yet.</div>`;
  const lum=c=>{const m=String(c||"").replace("#","").match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);if(!m)return 1;const[r,g,b]=m.slice(1).map(x=>parseInt(x,16)/255);return .2126*r+.7152*g+.0722*b};
  const vis=t=>lum(t.color)<.2?(lum(t.alt)>=.2?t.alt:"#9aa0a8"):t.color;
  const num=(k,v)=>{const x=String(v??"");let m;if(k==="possessionTime"&&(m=x.match(/^(\d+):(\d{2})$/)))return(+m[1])*60+(+m[2]);if(/Eff|redZone/.test(k)&&(m=x.match(/^(\d+)-(\d+)$/)))return+m[2]?m[1]/m[2]:0;m=x.match(/-?\d+(\.\d+)?/);return m?+m[0]:null};
  return`<div class="bx-tc" style="--ca:${vis(e.away)};--ch:${vis(e.home)}"><div class="bx-tch">${tTag(e.away)}<span></span>${tTag(e.home)}</div>${NFTS.filter(([k])=>tA.s[k]!=null&&tH.s[k]!=null).map(([k,l])=>{
    const a=num(k,tA.s[k]),hv=num(k,tH.s[k]),lo=NFLOW.has(k),sum=Math.abs(a||0)+Math.abs(hv||0),wa=sum?Math.round(Math.abs(a||0)/sum*100):50;
    const ba=a!=null&&hv!=null&&(lo?a<hv:a>hv),bh=a!=null&&hv!=null&&(lo?hv<a:hv>a);
    return`<div class="bx-tr"><b class="${ba?"w":""}">${h(tA.s[k])}</b><span>${h(l)}</span><b class="${bh?"w":""}">${h(tH.s[k])}</b><div class="bx-bar"><i style="width:${wa}%"></i></div></div>`}).join("")}</div>`}
/* each unit: its own columns; the leader in the unit's main stat is highlighted */
const NFU=[["Passing",v=>v.att>0,v=>v.pYds,[["C/ATT",v=>`${v.cmp}/${v.att}`],["YDS",v=>v.pYds,1],["AVG",v=>v.att?r1(v.pYds/v.att):"–"],["TD",v=>v.pTD],["INT",v=>v.int]]],
  ["Rushing",v=>v.car>0,v=>v.rYds,[["CAR",v=>v.car],["YDS",v=>v.rYds,1],["AVG",v=>v.car?r1(v.rYds/v.car):"–"],["TD",v=>v.rTD],["LNG",v=>v.rLng||0]]],
  ["Receiving",v=>v.rec>0||v.tgt>0,v=>v.recYds,[["REC",v=>v.rec],["TGT",v=>v.tgt],["YDS",v=>v.recYds,1],["AVG",v=>v.rec?r1(v.recYds/v.rec):"–"],["TD",v=>v.recTD],["LNG",v=>v.recLng||0]]],
  ["Kicking",v=>v.kick,v=>v.kPts,[["FG",v=>`${v.fgM}/${v.fgA||0}`],["XP",v=>`${v.xpM}/${v.xpA||0}`],["PTS",v=>v.kPts,1],["LNG",v=>v.fgLng||"–"]]],
  ["Defense",(v,r)=>r.tkl+r.ast+r.sacks>0,(v,r)=>r.tkl+r.ast,[["TKL",(v,r)=>r.tkl+r.ast,1],["SOLO",(v,r)=>r.tkl],["AST",(v,r)=>r.ast],["SACK",(v,r)=>r.sacks]]]];
function nfPlayers(e,B,tid){const rows=Object.entries(B.players||{}).filter(([,r])=>String(r.t)===String(tid));if(!rows.length)return`<div class="hint">Player stats aren't posted yet.</div>`;
  const W=Math.max(...NFU.map(u=>u[3].length));
  const nm=(id,r)=>{const a=ath(id),p=String(r.n||"").split(" "),sh=p.length>1?p[0][0]+". "+p.slice(1).join(" "):r.n;return`<span class="pfn" data-nfprof="${h(id)}"><b>${h(sh)}</b>${a&&a[1]?`<em>, ${h(a[1])}</em>`:""}</span>`};
  return`<div class="bx-tw"><table class="bx">${NFU.map(([lbl,has,key,cols])=>{const xs=rows.filter(([,r])=>has(r.v,r)).sort((a,b)=>key(b[1].v,b[1])-key(a[1].v,a[1]));if(!xs.length)return"";
    const lead=key(xs[0][1].v,xs[0][1]),pad=n=>"<td></td>".repeat(Math.max(0,W-n));
    return`<tr class="bx-sec"><th>${lbl}</th>${cols.map(c=>`<th>${c[0]}</th>`).join("")}${"<th></th>".repeat(W-cols.length)}</tr>${xs.map(([id,r])=>`<tr><td>${nm(id,r)}</td>${cols.map(([,f,m])=>`<td class="${m&&lead>0&&key(r.v,r)===lead?"ld":""}">${h(f(r.v,r))}</td>`).join("")}${pad(cols.length)}</tr>`).join("")}`}).join("")}</table></div>`}
function nfBox(e,B){const side=(N.bxSide||{})[e.id]||"a";
  return`${nfLines(e,B)}<div class="seg wide bx-seg">${[["a",e.away.ab],["t","Team"],["h",e.home.ab]].map(([v,l])=>`<button class="${side===v?"on":""}" data-nfbs="${h(e.id)}|${v}">${h(l)}</button>`).join("")}</div>
    ${side==="t"?nfTeam(e,B):nfPlayers(e,B,side==="h"?e.home.id:e.away.id)}`}

/* ---------- player profile ---------- */
function profileHTML(id){const a=ath(id);if(!a)return`<div class="empty"><b>Player not found</b></div>`;const pos=M.grp(a[1]),games=(N.I.P[id]||[]),tm=T(a[2]);
  const e=N.events.find(x=>x.home.id===a[2]||x.away.id===a[2]);const c=e?ctxFor(e,id):null;const inj=N.inj[id];
  const cols=pos==="QB"?[["cmp","Cmp"],["att","Att"],["pYds","Yds"],["pTD","TD"],["int","INT"],["car","Car"],["rYds","Rush"]]:pos==="RB"?[["car","Car"],["rYds","Rush yds"],["rTD","Rush TD"],["tgt","Tgt"],["rec","Rec"],["recYds","Rec yds"],["recTD","Rec TD"]]:pos==="K"?[["fgM","FG"],["fgA","FGA"],["xpM","XP"],["kPts","Pts"]]:[["tgt","Tgt"],["rec","Rec"],["recYds","Yds"],["recLng","Long"],["recTD","TD"],["car","Car"],["rYds","Rush"]];
  const avg=k=>games.length?r1(games.reduce((s,g)=>s+(g.v[k]||0),0)/games.length):"–";
  const myProps=e&&N.props[e.id]?Object.values(N.props[e.id].lines).filter(L=>L.ath===id).map(L=>evalProp(e,L)):[];
  const oppRows=c?[["pass","Passing yds",v=>v.pYds],["rush","Rushing yds",v=>v.rYds],["rec","Receiving yds",v=>v.recYds],["recs","Receptions",v=>v.rec],["td","TDs",v=>v.rTD+v.recTD]].map(([f,l])=>{const D=N.DEF(c.opp,pos,f);return D.n?`<div class="cv-r"><span>${l} allowed to ${pos}s</span><span>${D.ra!=null?Math.round(D.ra*100)+"% of avg":"–"}</span><span>${D.n} gm</span></div>`:""}).join(""):"";
  return`<div class="nf-ph">${jersey(id,"lg")}<div><h2>${h(a[0])}</h2><div class="nf-pmeta">${h(a[1])} · ${h(tm[1])} · #${h(a[3]||"–")}</div>
      ${inj?`<div class="inj-line"><span class="inj inj-${inj.lv==="out"?"out":inj.lv==="doubt"?"doubt":"quest"}">${h(inj.st)}</span> ${h(inj.txt)} <small>ESPN injury report, ${new Date(inj.date).toLocaleDateString([],{month:"short",day:"numeric"})}</small></div>`:`<div class="nf-pmeta"><small>No injury designation on ESPN's report${N.injTs?` (checked ${ago(N.injTs)})`:""}</small></div>`}
      ${e&&c?`<div class="nf-pmeta">${c.side==="home"?"vs":"@"} ${h(T(c.opp)[1])} · ${new Date(e.date).toLocaleString([],{weekday:"short",hour:"numeric",minute:"2-digit"})}${c.spread!=null?` · ${h(tm[0])} ${c.spread>0?"+":""}${c.spread}, total ${c.total}`:""}</div>`:""}</div></div>
    <section class="pf-card"><div class="eyebrow">Season · ${games.length} games</div><div class="nf-stats">${cols.map(([k,l])=>`<div><b>${avg(k)}</b><i>${l}/g</i></div>`).join("")}</div>
      ${(()=>{const xs=games.map(g=>g.x||{});const av=f=>{const v=xs.map(f).filter(x=>x!=null);return v.length?v.reduce((a,b)=>a+b,0)/v.length:null};const sn=av(x=>x.snap),ts=av(x=>x.ts),as=av(x=>x.as);
        const ay=games.reduce((a,g)=>a+((g.x||{}).ay||0),0),tg=games.reduce((a,g)=>a+(g.v.tgt||0),0),prs=av(x=>x.prs);const last2=xs.slice(-2).map(x=>x.snap).filter(v=>v!=null);
        const cells=[sn!=null&&["Snap share",pc(sn)+(last2.length===2?` <small>last 2: ${pc((last2[0]+last2[1])/2)}</small>`:"")],ts!=null&&pos!=="QB"&&["Target share",pc(ts)],as!=null&&pos!=="QB"&&["Air-yard share",pc(as)],tg>=5&&pos!=="QB"&&["Depth per target",r1(ay/tg)+" yds"],prs!=null&&["Pressured",pc(prs)+" of dropbacks"]].filter(Boolean);
        return cells.length?`<div class="nf-stats nf-adv">${cells.map(([l,v])=>`<div><b>${v}</b><i>${l}</i></div>`).join("")}</div><p class="hint">Snap counts, targets, air yards and pressure: nflverse (free open data), updated nightly.</p>`:""})()}</section>
    ${myProps.length?`<section class="pf-card"><div class="eyebrow">This week's DraftKings lines</div>${myProps.map(x=>{const hits=x.P&&x.P.hits!=null?`${x.P.hits} of ${x.P.n} games over ${x.l}`:"";const lastN=x.P&&x.P.last?x.P.last.length:0;return`<div class="nf-pp"><div><b>${h(LBL[x.st]||x.st)} ${x.l}</b><small>${hits}${x.P&&x.P.last?` · last ${lastN}: ${x.P.last.join(", ")}`:""}</small><small>${h(btNote(x.st))}</small></div><div>${x.nolean?`<b class="ev-na">No lean</b><small>proj ${r1(x.P.m)} · backtest found no edge</small>`:x.p!=null?`<b class="pick ${x.side}">${x.side==="o"?"Over":"Under"} ${pc(x.p)}</b><small>proj ${r1(x.P.m)} · fair ${am(x.fair)}</small>`:"<small>not modeled</small>"}</div><button class="addbtn" data-nfpx="${h(x.key)}">Price</button></div>`}).join("")}${myProps[0]&&myProps[0].P?`<p class="hint">How the projection was built: ${h((myProps.find(x=>x.P&&x.P.parts)||{P:{parts:[]}}).P.parts.join("; "))}.</p>`:""}</section>`:""}
    ${oppRows?`<section class="pf-card"><div class="eyebrow">${h(T(c.opp)[1])} defense vs ${pos}s this season</div><div class="cv-t">${oppRows}</div><p class="hint">Relative to the league average per game. Under about 8 games this is mostly noise.</p></section>`:""}
    <section class="pf-card"><div class="eyebrow">Game log</div><div class="nf-gl"><div class="nf-glr th"><span>Wk</span><span>Opp</span>${cols.map(([,l])=>`<span>${l}</span>`).join("")}</div>${games.slice().reverse().map(g=>`<div class="nf-glr"><span>${g.w}</span><span>${g.home?"":"@"}${h(T(g.opp)[0])}</span>${cols.map(([k])=>`<span>${g.v[k]??0}</span>`).join("")}</div>`).join("")||`<div class="hint">No games recorded this season.</div>`}</div></section>`}
function openProfile(id,key){if(window.NFLProfile)return NFLProfile.open(id,key);let el=document.getElementById("nfProf");if(!el){el=document.createElement("div");el.id="nfProf";el.className="prof";document.body.appendChild(el)}
  el.innerHTML=`<div class="pf-in"><div class="pf-bar"><button class="pf-back" data-nfprofclose="1"><svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>Back</button></div>${profileHTML(id)}</div>`;el.classList.add("on");el.scrollTop=0;document.body.classList.add("pf-lock")}
function closeProfile(){if(window.NFLProfile)return NFLProfile.close();const el=document.getElementById("nfProf");if(!el)return;el.classList.add("out");document.body.classList.remove("pf-lock");setTimeout(()=>el.classList.remove("on","out"),260)}

/* ---------- scanner: NFL names, teams and stat words ---------- */
const OCR_STATS=[[/pass(ing)?\s*\+\s*rush(ing)?\s*y/i,"pRYds"],[/rush(ing)?\s*\+\s*rec(eiving)?\s*y/i,"rRecYds"],[/pass(ing)?\s*y(ar)?ds?|pass yds/i,"pYds"],[/pass(ing)?\s*(td|touchdown)/i,"pTD"],[/completions?|\bcmp\b/i,"cmp"],[/pass(ing)?\s*att/i,"att"],[/interception|\bints?\b/i,"int"],
  [/rush(ing)?\s*y(ar)?ds?/i,"rYds"],[/rush(ing)?\s*att|carries/i,"car"],[/longest\s*rush/i,"rLng"],[/longest\s*rec|longest\s*catch/i,"recLng"],[/rec(eiving)?\s*y(ar)?ds?/i,"recYds"],[/receptions?|\bcatches\b|\brec\b/i,"rec"],[/kicking\s*p|kick(er)?\s*pts/i,"kPts"],[/field\s*goals?/i,"fgM"],[/extra\s*points?/i,"xpM"],[/anytime\s*(td|touchdown)/i,"td"]];
function ocrCtx(){const names=[],seen=new Set();N.events.forEach(e=>{const P=N.props[e.id];if(!P)return;Object.values(P.lines).forEach(L=>{const a=ath(L.ath);if(!a||seen.has(L.ath))return;seen.add(L.ath);names.push({p:a[0],ab:T(a[2])[0],id:L.ath,eid:e.id})})});
  const teams=[];N.events.forEach(e=>[e.home,e.away].forEach(t=>teams.push({full:t.name,ab:t.ab,nick:t.name.toLowerCase().split(" ").pop(),id:t.id,eid:e.id})));return{names,teams,statRe:OCR_STATS}}
/* scanned rows: props become entered prices on the matching DraftKings line (exact line only); game lines are checked against DraftKings */
function applyScan(rows){const C=ocrCtx();let n=0;const miss=[];
  rows.forEach(r=>{if(r.k==="P"){const nm=C.names.find(x=>x.p===r.player)||C.names.find(x=>x.p.toLowerCase()===String(r.player||"").toLowerCase());if(!nm){miss.push(`${r.player}: not on this week's NFL board`);return}
      const P=N.props[nm.eid],L=P&&P.lines[nm.id+"|"+r.stat];if(!L){miss.push(`${r.player} ${SHORT[r.stat]||r.stat}: DraftKings has no line for this`);return}
      N.px[pxKey(nm.eid,nm.id,r.stat,L.l)]={o:r.over,u:r.under,L:r.line!==L.l?r.line:undefined,bk:r.book||"Scanned",ts:Date.now()};n++;if(r.line!==L.l)miss.push(`${r.player} ${SHORT[r.stat]}: your book ${r.line}, DraftKings ${L.l}. Priced at your ${r.line}.`)}
    else{const e=N.events.find(x=>x.home.ab===r.ab||x.away.ab===r.ab);if(!e||r.odds==null){miss.push(`${r.ab} ${r.mk}: no game this week to compare with`);return}
      const m=gameMarkets(e).find(z=>z.k===(r.mk==="moneyline"?"ml":r.mk==="spread"?"sp":"tot"));if(!m){miss.push(`${r.ab} ${r.mk}: DraftKings has no line`);return}
      const S=r.mk==="total"?(r.side==="under"?m.b:m.a):(e.home.ab===r.ab?m.b:m.a);
      if(r.mk!=="moneyline"&&r.line!==S.line){miss.push(`${r.ab} ${r.mk} ${r.line}: DraftKings is at ${S.line}, so the no-vig chance doesn't apply to this number`);return}
      miss.push(`${r.ab} ${r.mk}${r.line!=null?" "+r.line:""} at ${am(r.odds)}: DraftKings no-vig chance ${pc1(S.fair)}, EV ${evs(RK.ev(S.fair,r.odds))} (${RK.ev(S.fair,r.odds)>0?"better than the market's fair price":"no edge"})`)}});savePx();paint();return{n,miss}}


/* ---------- universal scanner: verify one selection and price it at the SUBMITTED line and odds ----------
   Nothing here saves a price. DraftKings' current line is reported next to the submitted one, never in its place. */
const SKILL=/^(QB|RB|WR|TE|FB|K|PK)$/;
function scanNames(){if(!N.stats)return[];return Object.entries(N.stats.ath).filter(([,a])=>SKILL.test(a[1])).map(([id,a])=>({p:a[0],ab:T(a[2])[0],sport:"nfl",id,pos:a[1]}))}
function scanTeams(){if(!N.stats)return[];return Object.entries(N.stats.teams).map(([id,t])=>({full:t[1],ab:t[0],nick:String(t[4]||"").toLowerCase().replace(/[^a-z]/g,"")||t[0].toLowerCase(),sport:"nfl",id}))}
function invPhi(p){let lo=-8,hi=8;for(let i=0;i<60;i++){const m=(lo+hi)/2;M.Phi(m)<p?lo=m:hi=m}return(lo+hi)/2}
const gameState=e=>e.state==="pre"?{ok:true,t:`Scheduled ${new Date(e.date).toLocaleString([],{weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})}`}:e.state==="in"?{ok:null,t:`Underway: ${e.detail||"in progress"}. Pregame numbers no longer apply`}:{ok:false,t:`Final${e.detail?": "+e.detail:""}. This bet is already decided`};
function eventOfTeam(tid){const all=N.events.filter(x=>x.home.id===tid||x.away.id===tid);return all.find(x=>x.state!=="post")||null}
/* bets tracked while the app was on the previous week were tied to that week's (finished) game. A bet can't be on a game that
   ended before it was tracked, so those legs are moved to the team's game this week and their graded result, if the old
   game set one, is cleared. */
function repairBets(){if(typeof BETS==="undefined"||!N.events.length)return;let ch=0;
  const fix=(o,sp,made)=>{if(!sp||sp.sport!=="nfl"||!sp.ev||!made)return;const old=N.events.find(e=>e.id===sp.ev);if(old)return;
    const tip=Date.parse(o.tip||"")||(o.date?Date.parse(o.date+"T23:59:00")+6*3600e3:0);if(!(tip&&made>tip+4*3600e3))return;
    const tid=sp.kind==="prop"?(ath(sp.ath)||[])[2]:sp.team||(N.events.find(e=>e.home.name===o.home||e.away.name===o.away)||{home:{}}).home.id;const e=tid&&eventOfTeam(tid);if(!e)return;
    sp.ev=e.id;o.evid=e.id;o.tip=e.date;o.date=localDate(e.date);o.game=`${e.away.ab} @ ${e.home.ab}`;o.home=e.home.name;o.away=e.away.name;if(o.res&&o.auto){o.res=null;o.gnote=null;o.auto=0}ch=1;b0.fixed=1};
  let b0;BETS.forEach(b=>{if(b.res&&!b.auto)return;b0=b;const made=b.scanTs||(b.id>1e12?b.id:0);if(b.spec)fix(b,b.spec,made);(b.legs||[]).forEach(l=>fix(l,l.spec,made));
    if(b.fixed){delete b.fixed;if(b.res&&b.auto){b.res=null;b.auto=0;b.gnote=null}if(b.legs){const d=b.legs.map(l=>l.tip).filter(Boolean).sort()[0];if(d){b.tip=b.tip&&b.spec?b.tip:d;b.date=localDate(d)}}}});
  if(ch){saveBets();if(window.renderTrack)renderTrack();if(window.LiveUI)LiveUI.paintTracker()}}
function scanProp(leg){const A={sport:"nfl",checks:[],market:{rows:[]},an:null};const SBp=window.SharpBets;
  if(!leg.player&&!leg.athId){A.cands=(leg.cands||[]).filter(c=>c.sport==="nfl");A.checks.push({ok:false,t:A.cands.length>1?`${A.cands.length} NFL players match. Pick one in review`:"No player name in the submission"});return A}
  let id=leg.athId;if(!id){const m=SBp.matchName(leg.player||"",scanNames());if(!m||!m.x){A.cands=m?m.cands:[];A.checks.push({ok:false,t:A.cands.length>1?`${A.cands.length} NFL players match "${leg.player||leg.ambName}". Pick one`:`No NFL player called "${leg.player}" on ESPN's rosters`});return A}id=m.x.id}
  const a=ath(id);if(!a){A.checks.push({ok:false,t:"Player not found"});return A}
  A.athId=id;A.player=a[0];A.pos=a[1];A.tid=a[2];A.checks.push({ok:true,t:`${a[0]} · ${a[1]} · ${T(a[2])[1]}`});
  if(leg.team&&leg.team.ab&&leg.team.ab!==T(a[2])[0])A.checks.push({ok:false,t:`Submitted with ${leg.team.ab}, but ESPN has him on ${T(a[2])[0]}`});
  const e=eventOfTeam(a[2]);if(!e){A.checks.push({ok:false,t:`${T(a[2])[0]} has no game in week ${N.week} (bye week)`});return A}
  A.e=e;A.eid=e.id;A.game=`${e.away.ab} @ ${e.home.ab}`;A.checks.push(gameState(e));
  const inj=N.inj[id];if(inj)A.checks.push({ok:inj.lv==="out"?false:null,t:`Injury report: ${inj.st}${inj.txt?" · "+inj.txt:""}`});
  const st=leg.stat;if(!st){A.checks.push({ok:false,t:"Market not read"});return A}
  const yn=st==="td"||st==="td2"||st==="td1";const PL=N.props[e.id];const L=PL&&!yn?PL.lines[id+"|"+st]:null;const hasYN=yn&&PL&&PL.yn[st]&&PL.yn[st].has(id);
  if(L){A.checks.push({ok:true,t:`DraftKings has this market: ${LBL[st]||st} ${L.l}`});A.market={rows:[{book:"DraftKings",line:L.l,over:null,under:null,note:"price not in ESPN's free feed"}],open:L.lo,upd:L.upd?Date.parse(L.upd)||L.upd:null,dkL:L.l}}
  else if(hasYN){A.checks.push({ok:true,t:`DraftKings has ${LBL[st]||st} for him`});A.market={rows:[{book:"DraftKings",line:null,note:"price not in ESPN's free feed"}]}}
  else A.checks.push({ok:null,t:PL?`DraftKings has no ${LBL[st]||st} line for him this week`:"DraftKings props for this game haven't loaded"});
  if(st==="td1"||!M.STATS[st]&&!yn){A.an={none:`${LBL[st]||st} isn't something Sharpline models, so there's no probability for it`};return A}
  const c=ctxFor(e,id);if(!c){A.an={none:"Couldn't place him in this game"};return A}
  const base={use:N.model&&N.model.use,opp:c.opp,spread:c.spread,total:c.total,wx:N.stats.next&&N.stats.next[e.id]&&N.stats.next[e.id].wx};
  if(yn){const P=M.project(N.I,id,"td",base,N.DEF);if(!P||P.n<2){A.an={none:"Fewer than 2 games of history"};return A}let p=P.pOver;if(st==="td2"){const l=-Math.log(1-p);p=1-Math.exp(-l)*(1+l)}
    A.an={p:leg.side==="no"?1-p:p,proj:null,n:P.n,trusted:trusted("td"),bt:btNote("td"),parts:P.parts||[],last:P.last,anchored:false,model:"touchdown rate"};return A}
  if(leg.line==null){A.an={none:"No line to price"};return A}
  const anchor=L?L.l:leg.line;const P=M.project(N.I,id,st,{...base,line:anchor,evalLine:leg.line,k:kOf(st),cal:calOf(st)},N.DEF);
  if(!P||P.p==null){A.an={none:"Not enough games this season to model him"};return A}
  const pOver=P.p,side=leg.side;const sd=Math.max(.5,(P.cv||.4)*P.m);const far=L&&Math.abs(leg.line-L.l)>(M.STATS[st].d==="pois"?1:.6*sd);
  let pDK=null;if(L&&L.l!==leg.line){const Q=M.project(N.I,id,st,{...base,line:L.l,k:kOf(st),cal:calOf(st)},N.DEF);if(Q&&Q.p!=null)pDK=side==="under"?1-Q.p:Q.p}
  A.an={pOver,p:side==="under"?1-pOver:side==="over"?pOver:null,proj:P.m,n:P.n,k:kOf(st),cal:calOf(st),marketOnly:!!L&&kOf(st)<.05,hits:P.hits,last:P.last,parts:P.parts||[],trusted:trusted(st),bt:btNote(st),far,anchored:!!L,dkL:L&&L.l,pDK,model:"projection"};
  return A}
function scanGame(leg){const A={sport:"nfl",checks:[],market:{rows:[]},an:null};const ab=(leg.team||leg.teams[0]||{}).ab;
  const tms=scanTeams();const tm=tms.find(x=>x.ab===ab)||tms.find(x=>(leg.teams[0]||{}).full&&x.full===leg.teams[0].full);
  if(!tm){A.checks.push({ok:false,t:"Team not recognized"});return A}const e=eventOfTeam(tm.id);
  if(!e){A.checks.push({ok:false,t:`${tm.ab} has no game in week ${N.week}`});return A}A.e=e;A.eid=e.id;A.game=`${e.away.ab} @ ${e.home.ab}`;
  if(leg.teams.length>1){const o=tms.find(x=>x.ab===leg.teams[1].ab);if(o&&e.home.id!==o.id&&e.away.id!==o.id)A.checks.push({ok:false,t:`${tm.ab} plays ${e.home.id===tm.id?e.away.ab:e.home.ab} this week, not ${o.ab}`})}
  A.checks.push({ok:true,t:A.game});A.checks.push(gameState(e));
  if(leg.mk==="teamTotal"){A.checks.push({ok:null,t:"Team totals aren't in ESPN's free feed"});A.an={none:"No team-total data, so no probability"};return A}
  const mk={spread:"sp",ml:"ml",total:"tot"}[leg.mk],m=gameMarkets(e).find(z=>z.k===mk);if(!m){A.checks.push({ok:null,t:"DraftKings has no line for this market"});A.an={none:"No market line to price against"};return A}
  const S=mk==="tot"?(leg.side==="under"?m.b:m.a):(e.home.id===tm.id?m.b:m.a);
  A.market={rows:[{book:"DraftKings",line:S.line,price:S.price,fair:S.fair}],open:S.open,dkL:S.line};A.checks.push({ok:true,t:`DraftKings: ${m.lbl}${S.line!=null?" "+(mk==="sp"&&S.line>0?"+":"")+S.line:""} ${am(S.price)}`});
  if(S.fair==null){A.an={none:"DraftKings' price for both sides is needed to remove the vig"};return A}
  let p=S.fair,rough=null;const L=leg.line;
  if(mk!=="ml"&&L!=null&&L!==S.line){const sd=mk==="sp"?13.5:10,d=Math.abs(L-S.line);if(d>3.5){A.an={none:`Your line is ${d} points from DraftKings' ${S.line}, too far to move the market's chance reliably`};return A}
    if(mk==="sp"){const mu=-S.line-sd*invPhi(1-S.fair);p=1-M.Phi((-L-mu)/sd)}else{const mu=S.line+sd*invPhi(leg.side==="under"?S.fair:1-S.fair);const po=1-M.Phi((L-mu)/sd);p=leg.side==="under"?1-po:po}
    rough=`moved from DraftKings' ${S.line} to your ${L} on a bell curve (ignores key numbers like 3 and 7)`}
  A.an={p,proj:null,model:"DraftKings no-vig",rough,anchored:true,trusted:true};return A}
function scanQuote(leg){if(!N.stats)return{sport:"nfl",checks:[{ok:false,t:"NFL data hasn't loaded"}],market:{rows:[]},an:null};return leg.mk==="prop"?scanProp(leg):scanGame(leg)}
function scanBet(leg,A,odds,stake,book){/* tracker record that keeps the submitted line, odds, book and time */
  const e=A.e;if(!e)return null;const base={id:Date.now()+Math.floor(Math.random()*1000),type:"straight",sport:"nfl",date:localDate(e.date),game:`${e.away.ab} @ ${e.home.ab}`,tip:e.date,book:book||"Scanned",stake:stake||((typeof UNIT!=='undefined'&&UNIT)||10),res:null,
    odds,p:A.an&&A.an.p,push:0,ev:A.an&&A.an.p!=null&&odds!=null?RK.ev(A.an.p,odds):null,grade:null,conf:null,src:"scanner",home:e.home.name,away:e.away.name,evid:e.id,scanTs:Date.now()};
  if(leg.mk==="prop"){const yn=leg.stat==="td"||leg.stat==="td2";const pick=yn?(leg.stat==="td2"?"2+ touchdowns":"Anytime TD"):`${leg.side==="under"?"Under":"Over"} ${leg.line} ${SHORT[leg.stat]||leg.stat}`;
    return{...base,key:"n:scan:"+e.id+"|"+A.athId+"|"+leg.stat+"|"+leg.line,name:A.player,mkt:SHORT[leg.stat]||leg.stat,pick,tm:A.tid,ath:A.athId,
      spec:{sport:"nfl",kind:"prop",ev:e.id,ath:A.athId,stat:yn?"td":leg.stat,line:yn?(leg.stat==="td2"?1.5:.5):leg.line,side:yn?"o":leg.side==="under"?"u":"o",player:A.player,pos:A.pos}}}
  const tms=scanTeams(),tm=tms.find(x=>x.ab===(leg.team||leg.teams[0]||{}).ab);const mk={spread:"sp",ml:"ml",total:"tot"}[leg.mk];if(!mk)return null;
  const team=tm?(e.home.id===tm.id?e.home:e.away):null;const pick=mk==="ml"?`${team.short||team.ab} ML`:mk==="sp"?`${team.short||team.ab} ${leg.line>0?"+":""}${leg.line}`:`${leg.side==="under"?"Under":"Over"} ${leg.line}`;
  return{...base,key:`nl:scan:${e.id}|${mk}|${Date.now()}`,name:`${e.away.ab} @ ${e.home.ab}`,mkt:{ml:"Moneyline",sp:"Spread",tot:"Total"}[mk],pick,
    spec:{sport:"nfl",kind:mk,ev:e.id,team:mk==="tot"?null:team.id,teamName:mk==="tot"?null:team.name,line:mk==="ml"?null:leg.line,side:mk==="tot"?(leg.side==="under"?"u":"o"):null}}}
function setPx(eid,id,st,dkL,side,odds,L,bk){const k=pxKey(eid,id,st,dkL);const cur=N.px[k]||{};N.px[k]={...cur,[side==='under'?'u':'o']:odds,L:L!=null&&L!==dkL?L:undefined,bk:bk||'Scanned',ts:Date.now()};savePx();paint();return k}
function openMarket(name){N.f.q=name||"";N.f.g="all";saveF();if(typeof setSport==="function"&&typeof SPORT!=="undefined"&&SPORT!=="nfl")setSport("nfl");N.view="props";if(typeof go==="function")go("props");paint()}
/* ---------- render + events ---------- */
/* The history file's week is the week ESPN showed when it was built, and ESPN keeps showing the finished week until midweek:
   on Tuesday Nov 24 it said week 11 while week 12 started the next night. The week on screen at launch (and every bet the
   scanner matches to a game) comes from ESPN's live scoreboard instead, which reports the current week. */
async function curWeek(){if(N.weekSet)return;const j=await getJSON(`${SB}/scoreboard`,12000).catch(()=>null);if(!j||!j.week||!j.season)return;
  N.weekSet=1;const w=+j.week.number,t=+j.season.type;if(!w||!t)return;if(N.week===N.curWeek||N.week==null){N.week=w;N.stype=t===1?N.stype:t}N.curWeek=w}
/* Dec 1 review: ESPN keeps showing a finished week until midweek, so "This week" showed 0 games on Tuesday. Once every game of
   the current week is final, the current week becomes the next one (regular season only; the postseason has its own weeks). */
async function rollWeek(){if(N.week!==N.curWeek||!N.events.length||!N.events.every(e=>e.state==="post"))return;if(N.stype!==2||N.week>=18)return;
  N.week++;N.curWeek=N.week;await loadWeek(true)}
/* single-flight: a switch that asks again while a load is running gets the same promise (two loads at once could roll the
   week twice) */
let ensureP=null;function ensure(){if(ensureP)return ensureP;N.loads=(N.loads||0)+1;ensureP=ensure0().finally(()=>{ensureP=null});return ensureP}
async function ensure0(){if(!N.stats)await loadStatic();if(!N.stats)return;if(N.week==null)N.week=N.stats.week;await curWeek();try{await loadWeek();await rollWeek();N.netErr=null;repairBets()}catch(err){N.netErr="Couldn't reach ESPN for this week's games ("+(err&&err.message||"network error")+")."}loadInj().then(()=>paint()).catch(()=>{});
  const pre=N.events.filter(e=>e.state==="pre"&&!N.props[e.id]);if(pre.length&&!N.allBusy){N.allBusy=1;loadAllProps().then(()=>{N.allBusy=0;paint()})}}
let paintT=0;async function paint(){if(!N.on)return;try{if(typeof setWhen==="function")setWhen()}catch(e){}clearTimeout(paintT);const v=N.view,id=VIEWS[v];if(!id)return;const el=document.getElementById(id);if(!el)return;
  if(!N.stats){el.innerHTML=`<div class="empty"><b>${N.err?h(N.err):"Loading NFL…"}</b>${N.err?"Refresh to try again.":""}</div>`;return}
  try{/* Dec 1 review: no separate Live tab; games in progress show at the top of Games */
    const html=v==="top"?topHTML():v==="props"?propsHTML():v==="lines"?await (async()=>{const L=linesHTML(),W=weekNav(),lv=N.events.some(e=>e.state==="in")?(await liveHTML()).replace(W,""):"";return L.startsWith(W)?W+lv+L.slice(W.length):lv+L})():await liveHTML();const q=document.activeElement&&document.activeElement.id==="nfq"?document.activeElement.selectionStart:null;
    el.innerHTML=(N.netErr&&!N.events.length?`<div class="empty"><b>${h(N.netErr)}</b>Season stats loaded; this week's games and lines will appear when ESPN responds. Pull to refresh or try again in a minute.</div>`:"")+html;if(q!=null){const i=document.getElementById("nfq");if(i){i.focus();i.setSelectionRange(q,q)}}mountReplays(el);if(window.rpCard)rpCard()}catch(err){console.error(err);el.innerHTML=`<div class="empty"><b>Something went wrong showing NFL</b>${h(err.message)}</div>`}}
/* play replays: each live game's player moves into its slot after a repaint; new plays queue while it's on screen */
function mountReplays(el){if(!window.Replay)return;el.querySelectorAll("[data-rpg]").forEach(slot=>{const e=N.events.find(x=>String(x.id)===slot.dataset.rpg),B=e&&N.box[e.id];if(!e||!B)return;
  try{Replay.attach(slot,"nfl:"+e.id,{sport:"nfl",live:e.state==="in",plays:B.plays||[],ctx:{teams:{homeId:String(e.home.id),awayId:String(e.away.id),homeAb:e.home.ab,awayAb:e.away.ab,homeColor:e.home.color,awayColor:e.away.color,homeAlt:e.home.alt,awayAlt:e.away.alt,homeRec:e.home.rec||"",awayRec:e.away.rec||"",homeName:e.home.short,awayName:e.away.short}},
    ticker:window.Scorebug?Scorebug.tickerItems("nfl",sameDay(e),e.id):null,onTicker:openNflReplay})}catch(err){}});if(window.Scorebug)Scorebug.paintAll(el)}
/* the ticker: this game day's other games (ET), from the week's scoreboard already loaded */
const etDay=d=>new Date(d).toLocaleDateString("en-CA",{timeZone:"America/New_York"});
function sameDay(e){return N.events.filter(x=>etDay(x.date)===etDay(e.date))}
/* a ticker tap: that game's replays (live games carry a player in the Games tab) */
function openNflReplay(id){const s=document.querySelector(`[data-rpg="${id}"]`);if(s){if(window.RPV&&document.getElementById("rpSheet"))document.getElementById("rpSheet").classList.remove("on");s.scrollIntoView&&s.scrollIntoView({block:"center",behavior:"smooth"});return}
  const e=N.events.find(x=>String(x.id)===String(id));if(typeof toast==="function")toast(e&&e.state==="pre"?"That game hasn't started: replays appear once it's live.":"Replays are shown for games in progress.")}
document.addEventListener("click",ev=>{const r=ev.target.closest("[data-rpn]");if(!r||!window.Replay)return;const [g,id]=r.dataset.rpn.split("|");if(Replay.play("nfl:"+g,id)){const s=document.querySelector(`[data-rpg="${g}"]`);if(s&&s.scrollIntoView)s.scrollIntoView({block:"nearest",behavior:"smooth"})}});
async function show(v){N.view=v||N.view;paint();try{await ensure()}catch(err){N.netErr=N.netErr||String(err&&err.message||err)}paint();if(N.view==="live"||N.view==="lines"||N.events.some(e=>e.state==="in"))startPoll()}
let pollT=null;function startPoll(){if(pollT)return;pollT=setInterval(async()=>{if(!N.on||document.hidden)return;const live=N.events.some(e=>e.state==="in");if(!live&&N.view!=="live"){clearInterval(pollT);pollT=null;return}
  await loadWeek(true);if(N.view==="live"||N.view==="lines")paint();if(window.LiveUI)LiveUI.paintTracker();gradeAll()},20000)}
/* go() is the only caller of show(); turning NFL off also stops its live poll */
function setOn(on){N.on=on;if(!on&&pollT){clearInterval(pollT);pollT=null}if(!on&&window.Replay)Replay.stopAll("nfl")}
const findRow=k=>allProps().find(x=>x.key===k);
document.addEventListener("click",e=>{const t=e.target.closest("[data-nfslip],[data-nfbview],[data-nfwk],[data-nfg],[data-nfpos],[data-nfside],[data-nfpx],[data-nftrack],[data-nfparlay],[data-nfprof],[data-nfprofclose],[data-nfclose],[data-nfsave],[data-nfclear],[data-nflt],[data-nflp],[data-nfbs]");if(!t)return;const d=t.dataset;
  if(d.nfbs){const[g,v]=d.nfbs.split("|");(N.bxSide=N.bxSide||{})[g]=v;paint();return}
  if(d.nfwk){const w=N.week+(+d.nfwk);if(w<1){return}const cal=(N.cal||[]).find(c=>+c.value===N.stype);const max=cal&&cal.entries?cal.entries.length:18;if(w>max){if(N.stype===2){N.stype=3;N.week=1}else return}else N.week=w;N.events=[];N.f.g="all";paint();ensure().then(paint);return}
  if(d.nfg){N.f.g=d.nfg;saveF();paint();return}if(d.nfpos){N.f.pos=d.nfpos;saveF();paint();return}if(d.nfside){N.f.side=d.nfside;saveF();paint();return}
  if(d.nfpx){const x=findRow(d.nfpx);if(x)oddsSheet(x);return}
  /* no price on the board yet: ask for the odds you got, then track or add the leg at that price (the board itself is not changed) */
  const withOdds=x=>{if(!x)return null;if(x.price!=null)return betFromProp(x);const v=prompt(`Odds you got for ${x.name} ${x.yn?"Anytime TD":(x.side==="o"?"Over ":"Under ")+x.l} (for example -115 or +120)`);
    const o=Math.round(+String(v||"").replace(/[^\d.+-]/g,""));if(!o||Math.abs(o)<100){if(v!=null)toast("Odds look wrong: use American odds like -115");return null}
    const b=betFromProp(x);b.odds=o;b.ev=x.p!=null?RK.ev(x.p,o):null;b.src="your odds";return b};
  if(d.nfslip){const x=findRow(d.nfslip);const b=x&&betFromProp(x);if(b&&window.TR2&&TR2.toggleLeg){const on=TR2.toggleLeg(b);t.classList.toggle("in",on);t.textContent=on?"✓ In bet slip":"+ Add to bet slip"}return}
  if(d.nfbview){N.bview=d.nfbview;paint();return}
  if(d.nftrack){const b=withOdds(findRow(d.nftrack));if(b)track(b);return}if(d.nfparlay){const b=withOdds(findRow(d.nfparlay));if(b)parlay(b);return}
  if(d.nflt||d.nflp){const[eid,mk,s]=(d.nflt||d.nflp).split("|");const ev=gameOf(eid);const b=ev&&betFromLine(ev,mk,s);if(d.nflt)track(b);else parlay(b);return}
  if(d.nfprof){e.stopPropagation();const rw=t.closest("[data-nfrow],[data-nfkey]");openProfile(d.nfprof,rw?(rw.dataset.nfrow||rw.dataset.nfkey):null);return}if(d.nfprofclose){closeProfile();return}
  if(d.nfclose){document.getElementById("nfOdds").classList.remove("on");return}
  if(d.nfclear){delete N.px[d.nfclear];savePx();document.getElementById("nfOdds").classList.remove("on");paint();if(window.NFLProfile)NFLProfile.refresh();toast("Price cleared");return}
  if(d.nfsave){const o=parseAm((document.getElementById("nfO")||{}).value),u=parseAm((document.getElementById("nfU")||{}).value);if(o==null&&u==null){toast("Enter at least one price, like -115");return}
    const Lraw=parseFloat(((document.getElementById("nfL")||{}).value||"").replace(",","."));const x0=findRow(d.nfsave);const dk=x0?(x0.dkL??x0.l):null;
    N.px[d.nfsave]={o,u,L:!isNaN(Lraw)&&dk!=null&&Lraw!==dk?Lraw:undefined,bk:((typeof BOOK!=='undefined'&&BOOK)||"Your book"),ts:Date.now()};savePx();document.getElementById("nfOdds").classList.remove("on");paint();if(window.NFLProfile)NFLProfile.refresh();const x=findRow(d.nfsave);toast(x&&x.ev!=null?`EV ${evs(x.ev)} at ${am(x.price)}`:"Price saved");return}},true);
document.addEventListener("input",e=>{if(["nfL","nfO","nfU"].includes(e.target.id)){sheetPreview();return}if(e.target.id==="nfq"){N.f.q=e.target.value;saveF();clearTimeout(paintT);paintT=setTimeout(paint,180)}});
document.addEventListener("change",e=>{if(e.target.id==="nfst"){N.f.st=e.target.value;saveF();paint()}if(e.target.id==="nfsort"){N.f.sort=e.target.value;saveF();paint()}});
/* grade any open NFL bets shortly after load and every few minutes */
setTimeout(()=>{if(BETS.some(b=>!b.res&&(b.sport==="nfl"||(b.legs||[]).some(l=>l.spec&&l.spec.sport==="nfl"))))gradeAll()},4000);
setInterval(()=>{if(!document.hidden&&BETS.some(b=>!b.res&&(b.sport==="nfl"||(b.legs||[]).some(l=>l.spec&&l.spec.sport==="nfl"))))gradeAll()},180000);
/* header line for the sport switch (Dec 1 review: it showed the NBA game count in NFL mode) */
function header(){const pre=N.events.filter(e=>e.state==="pre").length,live=N.events.filter(e=>e.state==="in").length;
  return{label:N.week!=null?`${N.stype===3?"Playoffs":"Week"} ${N.week}`:"NFL",games:N.events.length,pre,live}}
window.NFL={sweat,openReplay:openNflReplay,t10List,t10Cand,summary,computeRelNfl,trusted,near,header,N,SHORT,loadInj,loadProps,getJSON,SB,parseEvent,repairBets,eventOfTeam,relEVs:()=>NREL_EVS,preBet,gradeNfl,_live:live,setPx,scanNames,scanTeams,scanQuote,scanBet,openMarket,openProfileId:(id,key)=>openProfile(id,key),show,setOn,paint,ensure,betChance,gradeAll,ocrCtx,applyScan,openProfile,allProps,loadStatic,_eval:{evalProp,gradeSpec,statVal},
  _p:{N,M,RK,T,ath,h,am,pc,pc1,evs,r1,ago,evalProp,evalTD,gradeNfl,ctxFor,LBL,SHORT,STAT_ORDER,btNote,trusted,oddsSheet,nflAvatar,logo,priceOf,NFL_STANDIN,computeRelNfl,rel:()=>({R:NREL,n:NREL_N}),ensure,loadProps,getJSON}};
})();
