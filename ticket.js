/* Sharpline Tracker tickets (Dec 2 2026).
   Every tracked bet is drawn as a betting ticket: gold foil edge, tear line, ticket number, and one row per leg with a
   stat meter (fill = live stat, tick = the line, ghost marker = Sharpline's projection before tip, pace marker live).
   Also here: payout (to win, returns, repricing for void legs), live sweat per leg, alerts, the hedge calculator,
   beat-the-close (CLV), and the parlays vs straight record. Settlement and grading stay in tracker2.js and index.html;
   this file only reads bets, except the result and delete actions the user picks from the menu.
   The math at the top is pure and tested in tests/ticket.test.js. */
(function(root){
const amToDec=a=>a>0?1+a/100:1+100/Math.abs(a),decToAm=d=>d>=2?Math.round((d-1)*100):Math.round(-100/(d-1));
const am=a=>a==null||!isFinite(a)?"–":(a>0?"+":"−")+Math.abs(Math.round(a));
const usd=x=>x==null||!isFinite(x)?"–":(x<0?"−$":"$")+Math.abs(x).toFixed(2);
const sUsd=x=>x==null||!isFinite(x)?"–":(x>0?"+":x<0?"−":"")+"$"+Math.abs(x).toFixed(2);
const esc=v=>String(v==null?"":v).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const r1=v=>v==null||!isFinite(v)?"–":String(Math.round(v*10)/10);

/* ---------- pure math ---------- */
const isOff=l=>l.res==="P"||l.res==="V";
/* Payout of an open or settled bet. Open parlays with pushed or void legs pay on the remaining legs at their own odds,
   the same way settleParlay does; same-game parlays keep the odds you got (the book reprices those itself). */
function payout(b){const stake=+b.stake||0;let dec=b.odds!=null?amToDec(b.odds):null,rep=null;
  if(b.type==="parlay"&&Array.isArray(b.legs)&&!b.res){const off=b.legs.filter(isOff),rest=b.legs.filter(l=>!isOff(l));
    if(off.length){const word=off.every(l=>l.res==="V")?"void":off.every(l=>l.res==="P")?"pushed":"push or void";
      if(!rest.length){dec=1;rep={n:off.length,word,all:true}}
      else if(b.sgp){rep={n:off.length,word,sgp:true}}
      else if(rest.every(l=>l.odds!=null)){dec=rest.reduce((a,l)=>a*amToDec(l.odds),1);rep={n:off.length,word,am:decToAm(dec)}}
      else rep={n:off.length,word,noOdds:true}}}
  if(b.res==="P"||b.res==="V")return{dec:1,toWin:0,returns:stake,rep:null,stake};
  return{dec,toWin:dec!=null?stake*(dec-1):null,returns:dec!=null?stake*dec:null,rep,stake}}
/* Slip before placing: to win, returns, and expected profit (chance × returns − stake). */
function slipMoney(stake,dec,p){if(!dec||!(stake>0))return null;const ret=stake*dec;return{toWin:ret-stake,returns:ret,exp:p!=null?p*ret-stake:null}}
/* Hedge the last leg: R is what the parlay returns if it cashes, stake is already spent, hAm is the other side's price.
   f runs from 0 (no hedge) to 1 (full hedge, equal profit either way). */
function hedge(R,stake,hAm,f){const dh=amToDec(hAm),full=R/dh,H=(f==null?1:f)*full;
  return{dh,full,H,ifLeg:R-stake-H,ifHedge:H*(dh-1)-stake,locked:R-stake-full}}
/* Beat the close: same line, better price (higher payout); different line, a lower number on an Over or a higher one on an
   Under is the better side of the move. */
function clv(mine,close){if(!close||mine.odds==null||mine.line==null)return null;const cp=mine.side==="u"?close.u:close.o;
  if(close.l===mine.line){if(cp==null)return null;const a=amToDec(mine.odds),c=amToDec(cp);return{beat:a>c+1e-9,same:Math.abs(a-c)<1e-9,line:close.l,odds:cp}}
  return{beat:mine.side==="u"?mine.line>close.l:mine.line<close.l,same:false,line:close.l,odds:cp,moved:true}}
/* Record for a list of settled bets at the odds you got. For parlays, hits expected at those odds = sum of 1/decimal. */
function record(list){const s=list.filter(b=>b.res&&b.odds!=null),W=s.filter(b=>b.res==="W").length,L=s.filter(b=>b.res==="L").length,PV=s.length-W-L;
  const prof=b=>b.res==="W"?b.stake*(amToDec(b.odds)-1):b.res==="L"?-b.stake:0;
  const staked=s.filter(b=>b.res!=="V"&&b.res!=="P").reduce((a,b)=>a+(+b.stake||0),0),net=s.reduce((a,b)=>a+prof(b),0);
  const exp=s.filter(b=>b.res==="W"||b.res==="L").reduce((a,b)=>a+1/amToDec(b.odds),0);
  return{n:s.length,W,L,PV,net,staked,roi:staked?net/staked:null,exp}}
/* Leg counts for the ticket header ("1 of 2 hit · 1 live"). k: won | lost | live | pre | wait | off */
function summary(ks){const n=ks.length,c=k=>ks.filter(x=>x===k).length,hit=c("won"),lost=c("lost"),live=c("live"),off=c("off"),pend=c("pre")+c("wait");
  const p=[`${hit} of ${n-off} hit`];if(lost)p.push(`${lost} lost`);if(live)p.push(`${live} live`);if(off)p.push(`${off} void`);if(pend&&!live&&hit+lost)p.push(`${pend} to go`);return p.join(" · ")}
/* Needed: an Over at 5.5 with 4 needs 2 more; an Under at 5.5 with 4 has 1 to spare. */
function need(cur,line,side){if(cur==null||line==null)return null;if(side==="u"){const room=Math.floor(line-1e-9)-cur;return room<0?{done:"broken"}:{spare:room}}
  const n=Math.ceil(line+1e-9-cur);return n<=0?{done:"hit"}:{more:n}}

const API={payout,slipMoney,hedge,clv,record,summary,need,amToDec,decToAm};
if(typeof module!=="undefined"&&module.exports){module.exports=API;return}

/* ---------- the app side ---------- */
const LSg=(k,d)=>{try{const v=JSON.parse(localStorage.getItem(k));return v==null?d:v}catch(e){return d}},LSs=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}};
const EDIT=new Set(),OPEN=new Set();let MENU=null;
const unitOf=()=>typeof UNIT!=="undefined"&&UNIT>0?UNIT:10;
const STATAB=s=>(typeof STAT!=="undefined"&&STAT[s])||s;
const LN=n=>root.lastNm?lastNm(n):String(n||"").split(" ").pop();
const isLineLeg=l=>(l.key&&l.key[0]==="l")||(l.spec&&["ml","sp","tot"].includes(l.spec.kind));
const legsOf=b=>b.type==="parlay"&&Array.isArray(b.legs)?b.legs:[{...b,res:b.res||null,type:"straight"}];
function pickHTML(l){const sp=l.spec||{};
  if(sp.kind==="prop"&&sp.line!=null&&sp.sport!=="nfl")return`<span class="tk-who">${esc(LN(l.name||sp.player))}</span> <b>${sp.side==="u"?"U":"O"} ${sp.line}</b> <span class="tk-st">${esc(STATAB(sp.stat))}</span>`;
  return`${isLineLeg(l)||!l.name?"":`<span class="tk-who">${esc(LN(l.name))}</span> `}<b>${esc(l.pick)}</b>`}
function stateOf(l){if(l.res==="W")return{k:"won",txt:""};if(l.res==="L")return{k:"lost",txt:""};if(isOff(l))return{k:"off",txt:l.res==="P"?"Push":"Void"};
  let s=null;try{s=root.LiveUI&&LiveUI.legState?LiveUI.legState(l):null}catch(e){s=null}return s||{k:"pre",p:l.p??null,txt:""}}
function sweatOf(l){try{return root.LiveUI&&LiveUI.sweat?LiveUI.sweat(l):null}catch(e){return null}}
function chip(s,l){const k=s.k;if(k==="won")return`<span class="tk-chip hit">✓ HIT</span>`;if(k==="lost")return`<span class="tk-chip lost">✕ LOST</span>`;
  if(k==="off")return`<span class="tk-chip off">${l.res==="P"?"PUSH":"VOID"}</span>`;if(k==="live")return`<span class="tk-chip live">LIVE</span>`;if(k==="wait")return`<span class="tk-chip off">FINAL</span>`;return""}
const tipT=t=>{if(!t)return"";const d=new Date(t);return isNaN(d)?"":d.toLocaleTimeString([],{hour:"numeric",minute:"2-digit"})};
/* the stat meter: a track scaled so the line sits about 60% across */
const impOf=a=>a==null?null:1/(a>0?1+a/100:1+100/Math.abs(a));
/* moneyline and spread: a chance bar, fill = Sharpline's chance (live once the game starts), tick = the chance the price implies */
function chanceBar(l,sw,s){const p=s.k==="live"&&s.p!=null?s.p:l.p,imp=impOf(l.odds);if(p==null||l.res||s.k==="won"||s.k==="lost")return"";
  const cls=imp!=null&&p>imp?"good":"neu";return`<div class="tk-m ${cls}" aria-hidden="true"><div class="tk-mt"><i class="tk-fill" style="width:${(p*100).toFixed(1)}%"></i>${imp!=null?`<i class="tk-tick" style="left:${(imp*100).toFixed(1)}%"></i>`:""}</div></div>`}
function meter(l,sw,s){const sp=l.spec||{};if(sp.kind==="ml"||sp.kind==="sp")return chanceBar(l,sw,s);if(!(sp.kind==="prop"||sp.kind==="tot")||sp.line==null)return"";
  const line=sp.line,cur=sw&&sw.cur!=null&&sw.st!=="pre"?sw.cur:null,mark=sw?(sw.st==="pre"?sw.proj:sw.pace):null;if(cur==null&&mark==null)return"";
  const max=Math.max(line/.6,(cur||0)*1.08,(mark||0)*1.08,line+2),pc=v=>Math.max(0,Math.min(100,v/max*100)).toFixed(1);
  const past=cur!=null&&cur>line,cls=s.k==="won"?"good":s.k==="lost"?"bad":sp.side==="u"?(past?"bad":"neu"):(past?"good":"go");
  return`<div class="tk-m ${cls}" aria-hidden="true"><div class="tk-mt">${cur!=null?`<i class="tk-fill" style="width:${pc(cur)}%"></i>`:""}${mark!=null?`<i class="tk-mk ${sw.st==="pre"?"ghost":"pace"}" style="left:${pc(mark)}%"></i>`:""}<i class="tk-tick" style="left:${pc(line)}%"></i></div></div>`}
/* the live line under each leg */
function sweatTxt(l,sw,s,grouped){const sp=l.spec||{};if(!sw)return s.txt&&s.k!=="pre"?esc(s.txt):"";
  if(sw.st==="pre"){const p=[];if(sw.proj!=null)p.push(`${sp.kind==="tot"?"Model projects":"Sharpline projects"} ${r1(sw.proj)}`);
    if((sp.kind==="ml"||sp.kind==="sp")&&l.p!=null){p.push(`Sharpline ${Math.round(l.p*100)}%`);const i=impOf(l.odds);if(i!=null)p.push(`price implies ${Math.round(i*100)}%`)}
    if(sp.kind==="sp"&&sw.projMargin!=null)p.push(`model margin ${sw.projMargin>0?"+":""}${r1(sw.projMargin)}`);return p.join(" · ")}
  const bits=[];
  if(sp.kind==="prop"){bits.push(`<b class="tk-cur">${sw.cur??0}</b> ${esc(sp.sport==="nfl"&&root.NFL&&NFL.SHORT?NFL.SHORT[sp.stat]||sp.stat:STATAB(sp.stat))}`);
    if(sw.st==="in"&&!grouped)bits.push(esc(sw.q+(sw.clock&&sw.clock!=="0:00"?" "+sw.clock:"")));
    const n=need(sw.cur,sp.line,sp.side);if(n&&!l.res&&sw.st==="in"){if(n.more)bits.push(`needs ${n.more} more`);else if(n.spare!=null)bits.push(`${n.spare} to spare`)}
    if(sw.pace!=null&&sw.st==="in"&&!l.res&&s.k!=="won"&&s.k!=="lost")bits.push(`on pace for ${r1(sw.pace)}`)}
  else{if(!grouped){bits.push(esc(sw.score||""));if(sw.st==="in")bits.push(esc(sw.q+(sw.clock&&sw.clock!=="0:00"?" "+sw.clock:"")))}
    if(sp.kind==="tot"&&sw.cur!=null&&grouped)bits.push(`${sw.cur} total`);
    if(sp.kind==="tot"&&sw.pace!=null&&sw.st==="in")bits.push(`on pace for ${Math.round(sw.pace)}`);
    if(sp.kind==="sp"&&sw.cover!=null)bits.push(sw.cover>0?`covering by ${r1(sw.cover)}`:sw.cover<0?`needs ${r1(-sw.cover)} more`:"on the number");
    if(sp.kind==="ml"&&sw.margin!=null){const t=LN(sp.team||l.name||"");bits.push(sw.margin>0?`${t} up ${sw.margin}`:sw.margin<0?`${t} down ${-sw.margin}`:"tied")}}
  return bits.filter(Boolean).join(" · ")}

/* ---------- closing lines (CLV) ---------- */
const CLOSE={},CLOAD={};
function loadClose(d){if(!d||CLOSE[d]!==undefined||CLOAD[d])return;CLOAD[d]=1;
  fetch(`data/closing/${d}.json`,{cache:"no-cache"}).then(r=>r.ok?r.json():null).catch(()=>null).then(j=>{CLOSE[d]=j||null;CLOAD[d]=0;if(j)reDraw()})}
let rdT=0;function reDraw(){clearTimeout(rdT);rdT=setTimeout(()=>{if(typeof renderTrack==="function"&&document.getElementById("trackBox"))try{renderTrack()}catch(e){}},300)}
function closeFor(l){const sp=l.spec||{};if(sp.kind!=="prop"||sp.sport==="nfl"||!l.date)return null;loadClose(l.date);const C=CLOSE[l.date];if(!C)return null;
  const nick_=n=>(n||"").trim().split(" ").pop().toLowerCase(),norm=root.SharpLive?SharpLive.norm:(x=>String(x||"").toLowerCase());
  const gid=Object.keys(C.games).find(k=>(l.evid&&k===String(l.evid))||(nick_(C.games[k].h)===nick_(l.home)&&nick_(C.games[k].a)===nick_(l.away)));if(!gid)return null;
  const G=C.games[gid],nm=norm(sp.player||l.name);const ids=root.LIVE&&LIVE.ids?LIVE.ids:{};
  const row=G.p.find(r=>r[1]===sp.stat&&((l.ath&&String(r[0])===String(l.ath))||(G.n[r[0]]&&norm(G.n[r[0]])===nm)||(ids[r[0]]&&norm(ids[r[0]].name)===nm)));
  return row?{l:row[2],o:row[3],u:row[4],src:G.src}:null}
function clvOf(l,started){if(!started||l.odds==null)return null;const sp=l.spec||{},c=closeFor(l);if(!c)return null;const r=clv({odds:l.odds,line:sp.line,side:sp.side},c);return r?{...r,src:c.src}:null}
function clvHTML(l,r){if(!r)return"";const sp=l.spec||{},ln=x=>`${sp.side==="u"?"U":"O"} ${x}`;
  const you=r.moved?`${ln(sp.line)} ${am(l.odds)}`:am(l.odds),cl=r.moved?`${ln(r.line)}${r.odds!=null?" "+am(r.odds):""}`:am(r.odds);
  return`<div class="tk-clv ${r.beat?"y":r.same?"s":"n"}">You ${you} · ${r.src==="snap"?"last line before tip":"closed"} ${cl} ${r.beat?"✓ beat the close":r.same?"= matched the close":"✕ didn't beat it"}</div>`}

/* ---------- chance to cash ---------- */
function chanceOf(b,L){if(L.some(x=>x.s.k==="lost"))return 0;const legs=L.filter(x=>x.s.k!=="off");if(!legs.length)return null;
  const ps=legs.map(x=>x.s.k==="won"?1:x.s.p);if(ps.some(p=>p==null))return null;
  if(b.sgp&&legs.length>1&&root.LiveUI&&LiveUI.sgpChance){try{const J=LiveUI.sgpChance(legs.map(x=>x.l),ps);return J?J.p:null}catch(e){return null}}
  return ps.reduce((a,p)=>a*p,1)}
const pc=v=>{if(v==null)return"–";if(v<=0)return"0%";if(v>=1)return"100%";const x=v*100;return(x<1?x.toPrecision(2):x<10||x>90?x.toFixed(1):Math.round(x))+"%"};

/* legs grouped by game: drives the label ("3-leg parlay · 2 legs same game"), the footer and the per-game headers */
const gkey=l=>String(l.evid||l.game||"?");
function legShort(l){const sp=l.spec||{};return sp.kind==="prop"&&sp.line!=null&&sp.sport!=="nfl"?`${LN(l.name||sp.player)} ${sp.side==="u"?"U":"O"} ${sp.line} ${STATAB(sp.stat)}`:String(l.pick||"").replace(/ to win$/," ML")}
function groupInfo(legs){const m=new Map();legs.forEach((l,i)=>{const k=gkey(l);if(!m.has(k))m.set(k,[]);m.get(k).push({l,i})});const G=[...m.values()],n=legs.length,same=G.filter(g=>g.length>1);
  const label=n<2?"":G.length===1?`${n}-leg same-game parlay`:`${n}-leg parlay`,sub=G.length>1&&same.length?same.map(g=>`${g.length} legs same game`).join(" · "):"";
  const foot=n<2?"":G.length===1?"Legs correlated, same game":!same.length?"Legs treated as independent":
    [...same.map(g=>`${g.map(x=>legShort(x.l)).join(" + ")} move together (same game)`),...G.filter(g=>g.length===1).map(g=>`${legShort(g[0].l)} independent`)].join(" · ");
  return{G,label,sub,foot,sgp:same.length>0}}
/* ---------- one ticket ---------- */
function legRow(b,l,i,s,sw,flags){const started=sw?sw.st!=="pre":!!l.res,warn=(sw&&!l.res&&s.k!=="won"&&s.k!=="lost"?sw.warn:[])||[];
  const tip=sw&&sw.st==="pre"?tipT(sw.tip):"",sub=flags.grouped?"":[esc(l.game||""),tip].filter(Boolean).join(" · ");
  const st=sweatTxt(l,sw,s,flags.grouped);
  return`<div class="tk-leg k-${s.k}${flags.last&&!l.res&&s.k!=="won"&&s.k!=="off"?" is-last":""}">
    <div class="tk-lr"><div class="tk-pk">${pickHTML(l)}</div><span class="tk-lo">${b.type==="parlay"?am(l.odds):""}</span>${chip(s,l)}</div>
    ${sub?`<div class="tk-sub">${sub}</div>`:""}${meter(l,sw,s)}${st?`<div class="tk-sw">${st}</div>`:""}
    ${warn.length?`<div class="tk-warn">${warn.map(w=>`<span>⚠ ${esc(w)}</span>`).join("")}</div>`:""}
    ${clvHTML(l,clvOf(l,started))}
    ${flags.last&&!l.res&&s.k!=="won"&&s.k!=="lost"&&s.k!=="off"?`<button class="tk-hedge" data-hedge="${esc(String(b.id))}|${i}">Hedge</button>`:""}</div>`}
function gameHead(l,sw){const lbl=sw&&sw.ab?sw.ab:(l.game||"");let right="";
  if(sw){if(sw.st==="pre")right=tipT(sw.tip);else if(sw.st==="in")right=`${esc(sw.score||"")} · ${esc(sw.q+(sw.clock&&sw.clock!=="0:00"?" "+sw.clock:""))}`;else right=`Final · ${esc(sw.score||"")}`}
  return`<div class="tk-gh"><span>${esc(lbl)}</span>${right?`<span class="${sw&&sw.st==="in"?"lv":""}">${right}</span>`:""}</div>`}
function menuHTML(b){const id=esc(String(b.id));if(MENU!==String(b.id))return"";
  return`<div class="tk-menu" role="menu">${b.res?`<button data-treopen="${id}">Reopen</button>`:`<button data-tkedit="${id}">Edit odds and stake</button><button data-res="${id}|W">Mark won</button><button data-res="${id}|L">Mark lost</button><button data-res="${id}|P">Push</button><button data-res="${id}|V">Void</button>`}<button class="del" data-tkdel="${id}">Delete</button></div>`}
function editHTML(b){if(!EDIT.has(String(b.id))||b.res)return"";const id=esc(String(b.id));
  return`<div class="tk-edit"><div class="tb-in"><div><label>${b.type==="parlay"?"Parlay odds you got":"Odds you got"}</label>${typeof oddsBox==="function"?oddsBox(b):""}</div><div><label>Stake $</label><input type="number" inputmode="decimal" data-tstake="${id}" value="${b.stake}"></div></div>
    <div class="tb-res"><button data-res="${id}|W" class="w">Won</button><button data-res="${id}|L" class="l">Lost</button><button data-res="${id}|P">Push</button><button data-res="${id}|V">Void</button></div>
    <div class="tk-edb"><button class="ghost" data-tkedit="${id}">Done</button></div></div>`}
const LAST={};
function ticketHTML(b){const h=tk(b);LAST[String(b.id)]=h;return h}
function tk(b){const legs=legsOf(b),id=String(b.id),L=legs.map((l,i)=>{const s=stateOf(l);return{l,i,s,sw:b.res?null:sweatOf(l)}});
  const parlay=b.type==="parlay"&&legs.length>1,ks=L.map(x=>x.s.k),pend=L.filter(x=>!["won","lost","off"].includes(x.s.k));
  const dead=!b.res&&ks.includes("lost"),last=!b.res&&parlay&&!dead&&pend.length===1&&L.filter(x=>x.s.k==="won").length>=1;
  const P=payout(b),u=(+b.stake||0)/unitOf(),big=u>3+1e-9,no=String(b.id).replace(/\D/g,"").slice(-6).padStart(6,"0");
  const live=!b.res&&ks.includes("live");let p=b.res?null:chanceOf(b,L);if(dead)p=0;
  const state=b.res==="W"?"won":b.res==="L"?"lost":b.res?"push":dead?"dead":last?"last":live?"live":"pre";
  const GI=groupInfo(legs),kind=parlay?GI.label:(isLineLeg(b)?"Game line":"Straight");
  const prof=b.res&&typeof profitOf==="function"?profitOf(b):0;
  const title="";
  const oddsLine=`<div class="tk-ol"><span class="tk-odds">${am(b.odds)}</span>${b.book?`<span>at ${esc(b.book)}</span>`:""}<span>${usd(+b.stake)} · ${r1(u)}u${big?` <em class="tk-big">over 3 units</em>`:""}</span>${b.res?"":`<button class="tk-ed" data-tkedit="${esc(id)}">Edit</button>`}</div>`;
  if(b.res==="L"&&!OPEN.has(id))return`<article class="tk st-lost tk-col" data-tid="${esc(id)}"><button class="tk-colbtn" data-tkopen="${esc(id)}"><span class="tk-kind">${esc(kind)}</span><span class="tk-one">${esc(parlay?b.pick:(b.name&&!isLineLeg(b)?LN(b.name)+" ":"")+b.pick)}</span><span class="tk-stamp lost" aria-hidden="true">LOST</span><span class="tk-amt neg">Lost ${usd(Math.abs(prof))}</span></button></article>`;
  const money=b.res?`<div class="tk-pay one"><div><small>${b.res==="W"?"Won":b.res==="L"?"Lost":b.res==="P"?"Push":"Void"}</small><b class="tk-n ${b.res==="W"?"pos":b.res==="L"?"neg":""}">${b.res==="W"?usd(prof):b.res==="L"?usd(-prof):usd(+b.stake)+" back"}</b></div><div><small>Odds</small><b class="tk-n">${am(b.odds)}</b></div><div><small>Stake</small><b class="tk-n">${usd(+b.stake)}</b></div></div>`
    :`<div class="tk-pay"><div><small>Total risk</small><b class="tk-n">${usd(P.stake)}</b></div><div><small>Total payout</small><b class="tk-n">${usd(P.returns)}</b></div><div class="tk-ch"><small>Chance to cash</small><b class="tk-n ${p==null?"":p>=.5?"pos":p>=.2?"mid":"neg"}">${pc(p)}</b></div></div>
      ${P.rep?`<div class="tk-rep">Repriced: ${P.rep.n} leg${P.rep.n===1?"":"s"} ${P.rep.word}${P.rep.all?", stake comes back":P.rep.sgp?", same-game parlay kept at your odds (your book reprices it)":P.rep.noOdds?", enter each leg's odds to reprice":` · now ${am(P.rep.am)}`}</div>`:""}`;
  const head=parlay&&!ks.every(k=>k==="pre")?summary(ks):"";
  return`<article class="tk st-${state}${big?" big":""}" data-tid="${esc(id)}">
    <div class="tk-hd"><div class="tk-top"><span class="tk-kind">${esc(kind)}</span>${last?`<span class="tk-tag">LAST LEG</span>`:""}<span class="tk-no">#${no}</span><button class="tk-dots" data-tkmenu="${esc(id)}" aria-label="More">⋯</button></div>
      ${GI.sub?`<div class="tk-gsub">${esc(GI.sub)}</div>`:""}${head?`<div class="tk-sum">${esc(head)}</div>`:""}${oddsLine}${menuHTML(b)}</div>
    <div class="tk-perf" aria-hidden="true"></div>
    <div class="tk-legs">${GI.G.map(g=>{const xs=g.map(y=>L[y.i]),f=xs[0];return`<div class="tk-game">${gameHead(f.l,xs.find(x=>x.sw)?.sw)}${xs.map(x=>legRow(b,x.l,x.i,x.s,x.sw,{last,grouped:true})).join("")}</div>`}).join("")}</div>
    <div class="tk-foot">${money}${parlay?`<div class="tk-f">${esc(GI.foot)}</div>`:""}${b.res==="L"?`<button class="tk-colbtn sm" data-tkopen="${esc(id)}">Collapse</button>`:""}</div>
    ${editHTML(b)}
    ${b.res==="W"?`<span class="tk-stamp won" aria-hidden="true">CASHED ${sUsd(prof)}</span>`:b.res==="L"?`<span class="tk-stamp lost" aria-hidden="true">LOST</span>`:""}</article>`}

const expTxt=e=>{const v=e<9.5?Math.round(e*10)/10:Math.round(e);return`${v} hit${v===1?"":"s"}`};
/* ---------- parlays vs straight, and beat-the-close ---------- */
function recordHTML(list){const st=record(list.filter(b=>b.type!=="parlay")),pa=record(list.filter(b=>b.type==="parlay"));
  const col=(t,x,extra)=>`<div class="tk-rc"><div class="k">${t}</div><div class="tk-n big">${x.W}-${x.L}${x.PV?"-"+x.PV:""}</div><div class="tk-rcl"><span class="${x.net>0?"pos":x.net<0?"neg":""}">${x.n?sUsd(x.net):"–"}</span><span>ROI ${x.roi==null?"–":(x.roi>=0?"+":"")+(x.roi*100).toFixed(1)+"%"}</span></div>${extra||""}</div>`;
  let cb=0,cn=0;list.forEach(b=>legsOf(b).forEach(l=>{const sw=sweatOf(l),started=b.res||l.res||(sw&&sw.st!=="pre");const r=clvOf(l,started);if(r&&!r.same){cn++;if(r.beat)cb++}}));
  return`<div class="tk-rec">${col("Straight",st)}${col("Parlays",pa,pa.W+pa.L?`<div class="tk-x">Parlays ${pa.W}-${pa.L}, about ${expTxt(pa.exp)} expected at your odds</div>`:"")}</div>
    ${cn?`<div class="tk-clvs">Beat the close on <b>${cb} of ${cn}</b> props (${Math.round(cb/cn*100)}%). Beating the closing line over time is the best early sign of real edge.</div>`:""}`}

/* ---------- alerts ---------- */
const AL=Object.assign({hit:true,lost:true,last:true,settle:true},LSg("sl_alerts",{}));
const canNote=()=>"Notification" in root&&"serviceWorker" in navigator;
const iosNoHome=()=>/iPhone|iPad|iPod/.test(navigator.userAgent||"")&&!(navigator.standalone||(root.matchMedia&&matchMedia("(display-mode: standalone)").matches));
function alertBarHTML(){if(!BETS.some(b=>!b.res))return"";
  if(iosNoHome()&&!("Notification" in root))return`<div class="tk-al"><b>Bet alerts</b> On iPhone, alerts need Sharpline on your Home Screen: tap Share, then Add to Home Screen, and open it from there.</div>`;
  if(!canNote())return"";const P=Notification.permission;if(P==="granted")return"";
  if(P==="denied")return`<div class="tk-al">Bet alerts are blocked for this site in your browser settings.</div>`;
  return`<div class="tk-al"><span><b>Bet alerts</b> when a leg hits, a parlay dies, you're down to the last leg, or a bet settles.</span><button class="addbtn" data-tkalert="1">Turn on</button></div>`}
function notify(type,title,body,tag){if(!AL[type]||!canNote()||Notification.permission!=="granted")return;
  navigator.serviceWorker.ready.then(r=>r.showNotification(title,{body,tag,icon:"icons/icon-192.png",badge:"icons/icon-192.png",data:{url:"./#track"}})).catch(()=>{})}
function legName(l){const sp=l.spec||{};return sp.kind==="prop"&&sp.line!=null?`${LN(l.name||sp.player)} ${sp.side==="u"?"Under":"Over"} ${sp.line} ${sp.stat}`:`${isLineLeg(l)?"":LN(l.name)+" "}${l.pick}`}
function checkAlerts(){const S=LSg("sl_alert_seen",{}),keep={};let ch=0;
  BETS.forEach(b=>{const id=String(b.id),legs=legsOf(b),ks=legs.map(l=>stateOf(l).k),parlay=b.type==="parlay"&&legs.length>1;
    const pend=ks.filter(k=>!["won","lost","off"].includes(k)).length,last=parlay&&!b.res&&!ks.includes("lost")&&pend===1&&ks.includes("won");
    const cur={k:ks.join(","),last:last?1:0,res:b.res||""},old=S[id];keep[id]=cur;if(b.res&&old&&old.res===b.res)return;
    if(!old){ch=1;return}if(old.k===cur.k&&old.last===cur.last&&old.res===cur.res)return;ch=1;const ok=old.k.split(",");
    if(cur.res&&cur.res!==old.res){const pr=typeof profitOf==="function"?profitOf(b):0;notify("settle",cur.res==="W"?`Cashed ${sUsd(pr)}`:cur.res==="L"?`Lost ${usd(-pr)}`:cur.res==="P"?"Push, stake back":"Void, stake back",`${b.name}${parlay?"":": "+b.pick}`,"set"+id);return}
    ks.forEach((k,i)=>{if(k===ok[i])return;if(k==="won"&&parlay)notify("hit","Leg hit ✓",legName(legs[i]),"hit"+id+i);
      if(k==="lost")notify("lost",parlay?"Parlay dead":"Bet lost",`${legName(legs[i])} lost`,"lost"+id)});
    if(cur.last&&!old.last){const i=ks.findIndex(k=>!["won","lost","off"].includes(k));notify("last","Down to the last leg",`${legName(legs[i])} · ${b.name}`,"last"+id)}});
  if(ch||Object.keys(S).length!==Object.keys(keep).length)LSs("sl_alert_seen",keep)}
function alertSettingsHTML(){const row=(k,t)=>`<label class="tk-tg"><input type="checkbox" data-tkal="${k}" ${AL[k]?"checked":""}> ${t}</label>`;
  return`<div class="sgp"><label>Bet alerts</label><div class="tk-tgs">${row("hit","A leg hits")}${row("lost","A leg loses (parlay dead)")}${row("last","Down to the last leg")}${row("settle","A bet settles, with the amount")}</div>
    <div class="sh">${canNote()?(Notification.permission==="granted"?"Alerts are on for this phone.":"Turn alerts on from the Tracker."):iosNoHome()?"On iPhone, add Sharpline to your Home Screen first (Share, then Add to Home Screen).":"This browser can't show alerts."}</div></div>`}

/* ---------- hedge sheet ---------- */
let HG=null;
function hedgeSheet(){const b=BETS.find(x=>String(x.id)===HG.id);if(!b)return;const l=b.legs[HG.i],P=payout(b),R=P.returns,stake=+b.stake||0;
  let el=document.getElementById("hedgeSheet");if(!el){el=document.createElement("div");el.id="hedgeSheet";el.className="sheet";document.body.appendChild(el)}
  let mk=null;try{const c=root.LiveUI&&LiveUI.chanceFor?LiveUI.chanceFor(l):null;mk=c&&c.mkt}catch(e){}
  const sp=l.spec||{},other=sp.kind==="prop"||sp.kind==="tot"?`${sp.side==="u"?"Over":"Under"} ${sp.line}${sp.kind==="prop"?" "+sp.stat:""}`:"the other side";
  const dk=mk&&mk.l===sp.line?(sp.side==="u"?mk.o:mk.u):null;if(HG.price==null)HG.price=dk;
  el.innerHTML=`<div class="sheet-bg" data-hgclose="1"></div><div class="sheet-in tk-sheet"><div class="sheet-h"><div><div class="eyebrow">Hedge the last leg</div><h2>${esc(legName(l))}</h2></div><button class="x" data-hgclose="1">×</button></div>
    <p class="sheet-p">If it hits, the parlay returns <b>${usd(R)}</b> on your ${usd(stake)}. Bet ${esc(LN(l.name||sp.player||""))} <b>${esc(other)}</b> to lock in profit either way.</p>
    <div class="tk-hgp"><label>Price on ${esc(other)}</label><div class="tk-hgi"><input id="hgPrice" type="number" inputmode="decimal" value="${HG.price??""}" placeholder="e.g. -150"><span>${dk!=null?`DraftKings live: ${am(dk)}`:"No live DraftKings price at this line; type your book's"}</span></div></div>
    <div id="hgOut"></div></div>`;
  el.classList.add("on");hedgeOut()}
function hedgeOut(){const out=document.getElementById("hgOut");if(!out||!HG)return;const b=BETS.find(x=>String(x.id)===HG.id);const P=payout(b),R=P.returns,stake=+b.stake||0;
  const pr=+document.getElementById("hgPrice").value;if(!pr||Math.abs(pr)<100||!R){out.innerHTML=`<p class="hint">Enter the other side's price (like -150 or +120).</p>`;return}
  const f=HG.f==null?1:HG.f,H=hedge(R,stake,pr,f),F=hedge(R,stake,pr,1);
  out.innerHTML=`<div class="tk-pay"><div><small>Hedge</small><b class="tk-n">${usd(F.full)}</b></div><div><small>Locks in</small><b class="tk-n ${F.locked>=0?"pos":"neg"}">${sUsd(F.locked)}</b></div><div><small>Either way</small><b class="tk-n">${F.locked>=0?"profit":"loss"}</b></div></div>
    <label class="tk-sl">Hedge size: <b>${Math.round(f*100)}%</b> (${usd(H.H)})<input type="range" min="0" max="100" step="5" value="${Math.round(f*100)}" id="hgF"></label>
    <div class="tk-sl-ends"><span>No hedge</span><span>Full hedge</span></div>
    <div class="tk-out"><div><small>If the leg hits</small><b class="tk-n ${H.ifLeg>=0?"pos":"neg"}">${sUsd(H.ifLeg)}</b></div><div><small>If it misses</small><b class="tk-n ${H.ifHedge>=0?"pos":"neg"}">${sUsd(H.ifHedge)}</b></div></div>
    <p class="hint">Profit counts your ${usd(stake)} stake as spent. At full hedge both outcomes pay the same. Check the price at your book before betting.</p>`}

/* ---------- slip (before placing) ---------- */
function slipMoneyHTML(legs,C,stake,typed){const dec=typed&&Math.abs(typed)>=100?amToDec(typed):C.am!=null?C.dec:null;
  if(dec==null)return`<div class="tk-pay"><div class="tk-wide"><small>Payout</small><b>Enter all odds to see payout</b></div></div>`;
  const M=slipMoney(stake,dec,C.p);if(!M)return"";
  return`<div class="tk-pay"><div><small>Total risk</small><b class="tk-n">${usd(M.returns-M.toWin)}</b></div><div><small>Total payout</small><b class="tk-n">${usd(M.returns)}</b></div><div><small>Expected</small><b class="tk-n ${M.exp==null?"":M.exp>=0?"pos":"neg"}">${M.exp==null?"–":sUsd(M.exp)}</b></div></div>`}

/* ---------- drawing ---------- */
function listHTML(pend){return`${alertBarHTML()}<div class="tk-list">${pend.map(ticketHTML).join("")}</div>`}
function doneHTML(done){return`<div class="tk-list">${done.map(ticketHTML).join("")}</div>`}
/* the 20-second refresh: redraw tickets whose content changed, leave the one being edited alone */
function paint(){document.querySelectorAll(".tk[data-tid]").forEach(el=>{const id=el.dataset.tid;if(EDIT.has(id)||MENU===id)return;const b=BETS.find(x=>String(x.id)===id);if(!b)return;
  let h="";try{h=tk(b)}catch(e){console.warn(e);return}if(LAST[id]===h)return;LAST[id]=h;const t=document.createElement("div");t.innerHTML=h;el.replaceWith(t.firstElementChild)});
  try{checkAlerts()}catch(e){}}
document.addEventListener("click",e=>{const t=e.target.closest("[data-tkmenu],[data-tkedit],[data-tkdel],[data-tkopen],[data-tkalert],[data-hedge],[data-hgclose]");
  if(!t){if(MENU&&!e.target.closest(".tk-menu")){MENU=null;if(typeof renderTrack==="function")renderTrack()}return}const d=t.dataset;
  if(d.tkmenu){MENU=MENU===d.tkmenu?null:d.tkmenu;renderTrack();return}
  if(d.tkedit){MENU=null;EDIT.has(d.tkedit)?EDIT.delete(d.tkedit):EDIT.add(d.tkedit);renderTrack();return}
  if(d.tkdel){MENU=null;if(confirm("Delete this bet? This can't be undone.")){BETS=BETS.filter(x=>String(x.id)!==d.tkdel);saveBets();if(typeof renderAll==="function")renderAll();else renderTrack()}else renderTrack();return}
  if(d.tkopen){OPEN.has(d.tkopen)?OPEN.delete(d.tkopen):OPEN.add(d.tkopen);renderTrack();return}
  if(d.tkalert){Notification.requestPermission().then(p=>{if(p==="granted"){toast("Bet alerts on");checkAlerts()}renderTrack()});return}
  if(d.hedge){const[id,i]=d.hedge.split("|");HG={id,i:+i,f:1,price:null};hedgeSheet();return}
  if(d.hgclose){const el=document.getElementById("hedgeSheet");if(el)el.classList.remove("on");HG=null}},false);
/* menu result picks close the menu and any edit view */
document.addEventListener("click",e=>{const t=e.target.closest(".tk-menu [data-res],.tk-menu [data-treopen],.tk-edit [data-res]");if(t){MENU=null;const id=(t.dataset.res||t.dataset.treopen||"").split("|")[0];EDIT.delete(id)}},true);
document.addEventListener("input",e=>{if(e.target.id==="hgPrice"&&HG){HG.price=+e.target.value||null;hedgeOut()}else if(e.target.id==="hgF"&&HG){HG.f=+e.target.value/100;hedgeOut()}});
document.addEventListener("change",e=>{const t=e.target.closest("[data-tkal]");if(!t)return;AL[t.dataset.tkal]=t.checked;LSs("sl_alerts",AL)});

/* an alert tap opens ./#track: land on the Tracker */
root.addEventListener("load",()=>{if(location.hash==="#track"&&typeof go==="function")setTimeout(()=>{try{go("track")}catch(e){}},50)});
/* the sticky header's height, for scroll offsets (anchors and scrollIntoView land below it, not under it) */
(function(){const hd=document.querySelector("header");if(!hd)return;const set=()=>document.documentElement.style.setProperty("--hdH",hd.offsetHeight+"px");set();
  if(root.ResizeObserver)new ResizeObserver(set).observe(hd);else root.addEventListener("resize",set)})();
root.Ticket=Object.assign(API,{groupInfo,legShort,pickHTML,ticketHTML,listHTML,doneHTML,recordHTML,paint,checkAlerts,alertSettingsHTML,slipMoneyHTML,closeFor,_state:{EDIT,OPEN}});
})(typeof window!=="undefined"?window:globalThis);
