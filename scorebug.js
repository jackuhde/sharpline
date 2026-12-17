/* Sharpline broadcast scorebug (Dec 14 2026): a slanted, glossy black and gold bar along the bottom of every replay and at
   the top of each live game's card. Original design: no network, league or team logos.
   Scorebug.state(sport, plays, i, ctx): the bar's numbers for play i of a game's plays (oldest first), from ESPN's data only:
     scores before and after the play, period and clock, possession, NFL down and distance, ball spot, red zone and timeouts,
     NBA team fouls, bonus, timeouts and an estimated shot clock (time since the possession started; null when unknown).
     ESPN's feed has no NFL play clock, so the bar doesn't show one rather than invent it.
   Scorebug.draw(g, W, H, state, t, script, o): draws the bar (and its banners) into a canvas at time t of a replay.
   Scorebug.paintStatic(canvas, state): the same bar on a live game's card, no animation. */
(function(root){
const SB={};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),lerp=(a,b,u)=>a+(b-a)*u;
const GOLD="#d4af37",GOLD2="#f5d77a",BLACK="#0b0b0c",RED="#c1272d";
/* ---------- color and contrast ---------- */
const hex6=c=>{let m=String(c||"").trim().replace("#","");if(!/^[0-9a-f]{3}([0-9a-f]{3})?$/i.test(m))return null;if(m.length===3)m=m.split("").map(x=>x+x).join("");return"#"+m.toLowerCase()};
const rgb=c=>{const h=hex6(c)||"#000000";return[1,3,5].map(i=>parseInt(h.slice(i,i+2),16))};
const relLum=c=>{const v=rgb(c).map(x=>{x/=255;return x<=.03928?x/12.92:Math.pow((x+.055)/1.055,2.4)});return .2126*v[0]+.7152*v[1]+.0722*v[2]};
const contrast=(a,b)=>{const A=relLum(a),B=relLum(b);return(Math.max(A,B)+.05)/(Math.min(A,B)+.05)};
/* white or near-black text, whichever reads better on the background */
const textOn=bg=>contrast("#ffffff",bg)>=contrast("#111111",bg)?"#ffffff":"#111111";
const shade=(c,f)=>{const [r,g,b]=rgb(c);const m=x=>clamp(Math.round(f<0?x*(1+f):x+(255-x)*f),0,255);return"#"+[m(r),m(g),m(b)].map(x=>x.toString(16).padStart(2,"0")).join("")};
SB.contrast=contrast;SB.textOn=textOn;SB.hex6=hex6;
/* a team's colors: ESPN's when present, else the black and gold theme; the accent must differ from the main color */
function teamColors(main,alt){const m=hex6(main)||"#1c1c1e";let a=hex6(alt);if(!a||contrast(a,m)<1.6)a=contrast(GOLD,m)>=1.6?GOLD:"#f2efe6";return{main:m,alt:a,ink:textOn(m)}}
SB.teamColors=teamColors;

/* ---------- state from the play-by-play ---------- */
const secs=c=>{const m=String(c||"").match(/^(\d+):(\d{2})(?:\.\d)?$/);if(m)return(+m[1])*60+(+m[2]);const s=parseFloat(c);return isFinite(s)?s:null};
const ord=n=>n===1?"1ST":n===2?"2ND":n===3?"3RD":n===4?"4TH":n>4?"OT"+(n-4>1?n-4:""):"";
const lastName=n=>{const p=String(n||"").trim().split(/\s+/);let l=p[p.length-1]||"";if(/^(Jr\.?|Sr\.?|II|III|IV)$/i.test(l)&&p.length>1)l=p[p.length-2];return l.replace(/^[A-Z][a-z]*\./,"")};
const R=()=>root.Replay||(typeof require==="function"?require("./replay.js"):null);
function base(sport,ctx){const T=(ctx&&ctx.teams)||{};const c=k=>teamColors(T[k+"Color"],T[k+"Alt"]);
  return{sport,away:{id:String(T.awayId||""),ab:T.awayAb||"AWAY",rec:T.awayRec||"",...c("away")},home:{id:String(T.homeId||""),ab:T.homeAb||"HOME",rec:T.homeRec||"",...c("home")}}}
SB.state=function(sport,plays,i,ctx){const Rp=R();ctx=ctx||{};const st=base(sport,ctx),p=plays[i];if(!p)return st;
  return sport==="nfl"?nflState(st,Rp,plays,i,ctx):nbaState(st,Rp,plays,i,ctx)};
function nbaState(st,Rp,plays,i,ctx){const q=Rp.normN(plays[i]),prevQ=i>0?Rp.normN(plays[i-1]):null,nextQ=plays[i+1]?Rp.normN(plays[i+1]):null;
  const side=id=>String(id)===st.home.id?"home":String(id)===st.away.id?"away":null,other=s=>s==="home"?"away":"home";
  st.period=q.period;st.periodText=ord(q.period);st.clock=q.clock;
  st.away.post=q.away??null;st.home.post=q.home??null;
  st.away.pre=prevQ&&prevQ.away!=null?prevQ.away:st.away.post;st.home.pre=prevQ&&prevQ.home!=null?prevQ.home:st.home.post;
  if(q.scoring&&q.scoreValue&&side(q.teamId)){const s=side(q.teamId);if(!prevQ)st[s].pre=Math.max(0,(st[s].post||0)-q.scoreValue)}
  /* team fouls this period (not offensive or technical) and timeouts used, before this play */
  const F={home:0,away:0},TO={home:0,away:0};for(let k=0;k<i;k++){const x=Rp.normN(plays[k]),s=side(x.teamId);if(!s)continue;
    if(/timeout/i.test(x.type)&&!/official/i.test(x.type))TO[s]++;
    if(x.period===q.period&&/foul/i.test(x.type)&&!/offensive|technical|flagrant type|delay/i.test(x.type))F[s]++}
  const lim=q.period>4?4:5;["home","away"].forEach(s=>{st[s].fouls=F[s];st[s].bonus=F[other(s)]>=lim;st[s].timeouts=Math.max(0,7-TO[s]);st[s].maxTimeouts=7});
  const tl=q.type.toLowerCase(),txt=q.text.toLowerCase(),me=side(q.teamId);
  st.poss=/foul/.test(tl)&&!/offensive/.test(tl)?(me?other(me):null):me;
  /* shot clock, estimated: 24 seconds from the start of this possession (14 after an offensive rebound) */
  st.shot=null;const now=secs(q.clock);for(let k=i-1;k>=0&&now!=null;k--){const x=Rp.normN(plays[k]);if(x.period!==q.period)break;const xs=secs(x.clock),xt=x.type.toLowerCase(),xside=side(x.teamId);
    const start=(/rebound/.test(xt)&&xside===me)?(/offensive/.test(xt)?14:24):(x.scoring&&xside&&xside!==me&&!/free throw 1 of 2|free throw 1 of 3|free throw 2 of 3/.test(x.text.toLowerCase()))?24:(/turnover|steal/.test(xt)&&xside&&xside!==me)?24:(/jump ?ball/.test(xt))?24:null;
    if(start!=null&&xs!=null){const v=start-(xs-now);st.shot=v>=0&&v<=24?Math.round(v):null;break}}
  /* what happened */
  const shooter=(q.parts[0]&&ctx.roster&&ctx.roster[q.parts[0]]&&ctx.roster[q.parts[0]].name)||(q.text.match(/^([A-Z][\w'.-]+(?: [A-Z][\w'.-]+)+?) (?:makes|misses)/)||[])[1]||"";
  if(q.scoring&&me){const v=q.scoreValue||((st[me].post||0)-(st[me].pre||0));st.scoring={side:me,pts:v,label:`${v===3?"3-POINTER":v===1?"FREE THROW":/dunk/.test(txt)?"DUNK":/layup/.test(txt)?"LAYUP":"2-POINTER"} ${lastName(shooter)}`.trim()}}
  st.turnover=/turnover/.test(tl)||/steals/.test(txt)?"TURNOVER":null;
  st.result=q.scoring?`+${q.scoreValue||2}`:/misses/.test(txt)?"Miss":/rebound/.test(tl)?(/offensive/.test(tl)?"Offensive rebound":"Rebound"):/blocks/.test(txt)?"Blocked":/steals/.test(txt)?"Steal":/turnover/.test(tl)?"Turnover":/foul/.test(tl)?"Foul":/timeout/.test(tl)?"Timeout":null;
  st.periodEnd=nextQ&&nextQ.period>q.period?(q.period===2?"HALFTIME":"END "+ord(q.period)):/end of (period|quarter|game)/i.test(q.type)?"END "+ord(q.period):null;
  return st}
function nflState(st,Rp,plays,i,ctx){const raw=plays[i],q=Rp.normF(raw,{driveTeam:raw.driveTeam||ctx.driveTeam}),prevQ=i>0?Rp.normF(plays[i-1],{}):null,nextQ=plays[i+1]?Rp.normF(plays[i+1],{}):null;
  const side=id=>String(id)===st.home.id?"home":String(id)===st.away.id?"away":null,T=(ctx&&ctx.teams)||{};
  st.period=q.period;st.periodText=ord(q.period);st.clock=q.clock;
  st.away.post=q.away??null;st.home.post=q.home??null;st.away.pre=prevQ&&prevQ.away!=null?prevQ.away:st.away.post;st.home.pre=prevQ&&prevQ.home!=null?prevQ.home:st.home.post;
  st.poss=side(q.off);const half=q.period<=2?1:q.period<=4?2:3;const TO={home:0,away:0};
  for(let k=0;k<i;k++){const x=Rp.normF(plays[k],{}),h=x.period<=2?1:x.period<=4?2:3;if(h!==half)continue;const m=(x.text||"").match(/timeout #\d+ by ([A-Z]{2,3})/i);
    if(m){const s=m[1]===st.home.ab||m[1]===T.homeAb?"home":m[1]===st.away.ab||m[1]===T.awayAb?"away":null;if(s)TO[s]++}}
  ["home","away"].forEach(s=>{st[s].timeouts=Math.max(0,(half===3?2:3)-TO[s]);st[s].maxTimeouts=half===3?2:3});
  /* down and distance, ball spot, red zone (inside the opponent's 20); "& GOAL" when the line to gain is the goal line */
  const dd=String(q.dd||""),m=dd.match(/^(.*?)(?: at (.*))?$/);st.down=q.down||null;st.dist=q.dist||null;
  const los=q.los,dir=q.off===st.home.id?1:-1,toGo=los==null?null:dir>0?100-los:los;
  st.dd=q.down>0?(toGo!=null&&q.dist>=toGo?`${["","1st","2nd","3rd","4th"][q.down]||q.down+"th"} & GOAL`:(m&&m[1]||dd)):null;
  st.spot=m&&m[2]?m[2]:(q.poss||null);st.red=!!(q.down>0&&toGo!=null&&toGo<=20);
  const t=q.text,tl=t.toLowerCase(),pts={home:(st.home.post||0)-(st.home.pre||0),away:(st.away.post||0)-(st.away.pre||0)};
  const sc=pts.home>0?"home":pts.away>0?"away":null;
  if(sc){const ab=st[sc].ab,lbl=/touchdown/.test(tl)?"TOUCHDOWN "+ab:/safety/.test(tl)?"SAFETY "+ab:/field goal/.test(tl)?"FIELD GOAL GOOD":/extra point|two-point/.test(tl)?"EXTRA POINT GOOD":"SCORE "+ab;st.scoring={side:sc,pts:pts[sc],label:lbl}}
  st.turnover=/intercepted/.test(tl)?"INTERCEPTION":/fumbles/.test(tl)&&q.endTeam&&q.off&&q.endTeam!==q.off?"FUMBLE":/turnover on downs/.test(tl)?"TURNOVER ON DOWNS":null;
  const noPlay=/no play/.test(tl),y=q.yds;
  st.firstDown=!sc&&!st.turnover&&!noPlay&&q.down>0&&y!=null&&q.dist>0&&y>=q.dist&&!/punts|field goal|kicks/.test(tl);
  const ydsT=n=>n>0?`+${n}`:n<0?`${n}`:"No gain";
  st.result=/timeout|two-minute|end of|end quarter/.test(tl)?null:/touchdown/.test(tl)?"TOUCHDOWN":/intercepted/.test(tl)?"Intercepted":/fumbles/.test(tl)?"Fumble":/incomplete/.test(tl)?"Incomplete":/sacked/.test(tl)?`Sack, ${y!=null?y:""}`.replace(/, $/,""):
    /field goal is good|extra point is good/.test(tl)?"Good":/no good/.test(tl)?"No good":/punts/.test(tl)?`Punt${(t.match(/punts (\d+) yards/)||[])[1]?`, ${(t.match(/punts (\d+) yards/))[1]} yds`:""}`:/touchback/.test(tl)?"Touchback":
    noPlay?"Flag, no play":/penalty/.test(tl)?"Flag":/kneels/.test(tl)?"Kneel":/spiked/.test(tl)?"Spike":y!=null?`${ydsT(y)}${st.firstDown?", 1st down":""}`:null;
  st.periodEnd=nextQ&&nextQ.period>q.period?(q.period===2?"HALFTIME":"END "+ord(q.period)):null;
  return st}

/* ---------- when things happen inside a replay ---------- */
const SCORE_STEPS=new Set(["make","touchdown","good","safety"]);
SB.times=function(S,st){const d=S&&S.dur||4;const s=S&&S.steps?S.steps.find(x=>SCORE_STEPS.has(x.type)):null;const to=S&&S.steps?S.steps.find(x=>x.type==="intercept"||x.type==="fumble"||x.type==="steal"||x.type==="turnover"):null;
  return{score:st&&st.scoring?(s?s.t:d*.6):null,turnover:st&&st.turnover?(to?to.t:d*.55):null,result:Math.max(0,d-1),first:st&&st.firstDown?Math.max(0,d-1.1):null,end:st&&st.periodEnd?Math.max(0,d-.6):null}};

/* ---------- drawing ---------- */
SB.HEIGHT=.15;/* share of the replay's height */
const banners=(st,T)=>{const B=[];if(st.scoring&&T.score!=null)B.push({t:T.score,text:st.scoring.label,kind:"score",side:st.scoring.side});
  if(st.turnover&&T.turnover!=null)B.push({t:T.turnover,text:st.turnover,kind:"turnover"});
  if(st.result&&!(st.scoring&&/TOUCHDOWN|Good/.test(st.result)))B.push({t:T.result,text:st.result,kind:"result"});
  return B};
/* the bar's height in CSS pixels for a replay of height H */
SB.barH=H=>Math.max(24,Math.round(H*SB.HEIGHT));
/* geometry of every block, left to right: away, home, center, situation */
function layout(W,H,o){const bh=o&&o.h?o.h:SB.barH(H),y=H-bh-(o&&o.pad!=null?o.pad:Math.round(bh*.12)),sk=bh*.32,x0=Math.round(bh*.25),x1=W-x0,gap=Math.max(2,bh*.08);
  const fr=o&&o.fr||[.25,.25,.21,.29],avail=x1-x0-sk-gap*3,ws=fr.map(f=>avail*f);let x=x0;const R=ws.map(w=>{const r={x,w};x+=w+gap;return r});
  return{y,h:bh,sk,x0,x1,away:R[0],home:R[1],center:R[2],sit:R[3]}}
SB.layout=layout;
/* a slanted block: left edge leans right going up */
function slab(g,x,y,w,h,sk){g.beginPath();g.moveTo(x,y+h);g.lineTo(x+sk,y);g.lineTo(x+w+sk,y);g.lineTo(x+w,y+h);g.closePath()}
const FONT="Archivo, 'Arial Narrow', system-ui, sans-serif";
function font(g,wt,px,cond){g.font=`${wt} ${Math.max(6,Math.round(px))}px ${FONT}`;try{if("fontStretch" in g)g.fontStretch=cond?"condensed":"normal"}catch(e){}}
function txt(g,s,x,y,maxW){if(maxW&&g.measureText){const w=g.measureText(s).width;if(w>maxW){g.save();g.translate(x,y);g.scale(maxW/w,1);g.fillText(s,0,0);g.restore();return}}g.fillText(s,x,y)}
function gloss(g,x,y,w,h,sk){if(!g.createLinearGradient)return;const gr=g.createLinearGradient(0,y,0,y+h);gr.addColorStop(0,"rgba(255,255,255,.30)");gr.addColorStop(.48,"rgba(255,255,255,.07)");gr.addColorStop(.5,"rgba(0,0,0,0)");gr.addColorStop(1,"rgba(0,0,0,.22)");g.fillStyle=gr;slab(g,x,y,w,h,sk);g.fill()}
function stripes(g,x,y,w,h,sk,col){g.save();slab(g,x,y,w,h,sk);g.clip();g.strokeStyle=col;g.globalAlpha=.09;g.lineWidth=Math.max(1,h*.06);for(let k=-h;k<w+h+sk;k+=h*.28){g.beginPath();g.moveTo(x+k,y+h);g.lineTo(x+k+h,y);g.stroke()}g.restore()}
function ballIcon(g,sport,cx,cy,r){g.fillStyle=GOLD;g.strokeStyle="#3a2c05";g.lineWidth=Math.max(.8,r*.22);g.beginPath();if(sport==="nfl")g.ellipse(cx,cy,r*1.35,r*.85,-.35,0,7);else g.arc(cx,cy,r,0,7);g.fill();g.stroke();
  g.beginPath();if(sport==="nfl"){g.moveTo(cx-r*.5,cy+r*.15);g.lineTo(cx+r*.5,cy-r*.15)}else{g.moveTo(cx-r,cy);g.lineTo(cx+r,cy);g.moveTo(cx,cy-r);g.lineTo(cx,cy+r)}g.stroke()}
/* one team: color block, accent stripe, abbreviation, record, score (flipping on a score), possession ball, timeout pips */
function teamBlock(g,L,box,tm,sport,score,o){const {y,h,sk}=L,x=box.x,w=box.w;
  g.fillStyle=tm.main;slab(g,x,y,w,h,sk);g.fill();stripes(g,x,y,w,h,sk,tm.ink);
  /* accent stripe in the second color along the slanted left edge */
  g.fillStyle=tm.alt;slab(g,x,y,Math.max(3,h*.13),h,sk);g.fill();
  gloss(g,x,y,w,h,sk);
  if(o.flash>0){g.save();slab(g,x,y,w,h,sk);g.clip();const fx=x-w*.4+(w*1.8)*o.flash;const gr=g.createLinearGradient?g.createLinearGradient(fx-w*.3,0,fx+w*.3,0):null;if(gr){gr.addColorStop(0,"rgba(245,215,122,0)");gr.addColorStop(.5,"rgba(245,215,122,.85)");gr.addColorStop(1,"rgba(245,215,122,0)");g.fillStyle=gr;g.fillRect(x,y,w+sk,h)}g.restore()}
  const ink=tm.ink,padL=h*.42+sk*.55;g.fillStyle=ink;g.textBaseline="alphabetic";g.textAlign="left";
  const hasBall=o.poss;const ab=String(tm.ab||"").toUpperCase();
  /* room for the abbreviation: whatever the score number leaves */
  const fs=Math.min(h*.62,w*.27);font(g,900,fs,true);const scW=g.measureText?g.measureText(String(score==null?"–":score)).width:h*.6;const abX=x+padL+(hasBall?h*.32:0),abMax=Math.max(h*.6,x+w+sk*.35-h*.18-scW-h*.14-abX);
  font(g,900,h*.40,true);txt(g,ab,abX,y+h*.50,abMax);
  if(hasBall){ballIcon(g,sport,x+padL+h*.1,y+h*.36,h*.11);g.fillStyle=ink}
  if(tm.rec){font(g,700,h*.22);g.globalAlpha=.85;txt(g,tm.rec,x+padL,y+h*.76,Math.max(h*.6,abMax+(hasBall?h*.32:0)));g.globalAlpha=1}
  g.fillStyle=ink;
  /* score: right side, big; on a score the old number rolls up and the new one rises in */
  font(g,900,fs,true);g.textAlign="right";const sx=x+w+sk*.35-h*.18,sy=y+h*.73;
  if(o.flip!=null&&o.flip<1&&o.from!=null){g.save();slab(g,x,y,w,h,sk);g.clip();const u=o.flip;g.globalAlpha=1-u;g.fillText(String(o.from),sx,sy-u*h*.8);g.globalAlpha=u;g.fillText(String(score),sx,sy+(1-u)*h*.8);g.restore();g.globalAlpha=1}
  else g.fillText(score==null?"–":String(score),sx,sy);
  /* timeouts left: small pips under the abbreviation; BONUS badge (NBA) */
  if(tm.maxTimeouts){const n=tm.maxTimeouts,pw=Math.min(h*.2,(w*.38)/n-1.5),ph=Math.max(1.5,h*.06),py=y+h-ph-h*.06;for(let k=0;k<n;k++){g.fillStyle=k<(tm.timeouts??n)?(ink==="#ffffff"?"rgba(255,255,255,.9)":"rgba(0,0,0,.75)"):(ink==="#ffffff"?"rgba(255,255,255,.22)":"rgba(0,0,0,.2)");g.fillRect(x+padL+k*(pw+1.5),py,pw,ph)}}
  if(tm.bonus){font(g,900,h*.18);const bw=h*.95,bx=x+w*.5,by=y+h*.08;g.fillStyle=GOLD;g.fillRect(bx,by,bw,h*.22);g.fillStyle=BLACK;g.textAlign="center";g.fillText("BONUS",bx+bw/2,by+h*.18)}}
/* the whole bar at time t; S is the replay script (for timing), null for a still bar */
SB.draw=function(g,W,H,st,t,S,o){o=o||{};if(!st||!st.home)return null;const L=layout(W,H,o),rm=!!o.rm,T=S?SB.times(S,st):{};const al=o.alpha!=null?o.alpha:1;
  g.save();g.globalAlpha=al;g.textBaseline="alphabetic";
  /* the black glossy base and its gold top line */
  g.fillStyle=BLACK;slab(g,L.x0-L.sk*.2,L.y-L.h*.06,L.x1-L.x0+L.sk*.2,L.h*1.12,L.sk);g.fill();
  g.fillStyle=GOLD;slab(g,L.x0,L.y-L.h*.06,L.x1-L.x0,Math.max(1.5,L.h*.05),L.sk*.05);g.fill();
  const sc=st.scoring,ts=T.score,live=S!=null&&t!=null;
  const phase=(t0,d)=>t0==null||!live?null:rm?(t>=t0?1:0):clamp((t-t0)/d,0,1);
  for(const s of ["away","home"]){const tm=st[s],after=sc&&sc.side===s&&live&&ts!=null&&t>=ts,fl=sc&&sc.side===s?phase(ts,.35):null,fx=sc&&sc.side===s?phase(ts,.7):null;
    const scoreNow=!live?(tm.post??tm.pre):after?(tm.post??tm.pre):(tm.pre??tm.post);
    teamBlock(g,L,L[s],tm,st.sport,scoreNow,{poss:st.poss===s,flip:after&&!rm?fl:null,from:tm.pre,flash:after&&!rm&&fx<1?fx:0})}
  /* center: period, game clock, NBA shot clock (estimated from the play-by-play) */
  const c=L.center;g.fillStyle="#17171a";slab(g,c.x,L.y,c.w,L.h,L.sk);g.fill();gloss(g,c.x,L.y,c.w,L.h,L.sk);
  const endNow=st.periodEnd&&live&&T.end!=null&&t>=T.end;g.textAlign="center";
  if(endNow){g.fillStyle=GOLD;font(g,900,L.h*.36,true);txt(g,st.periodEnd,c.x+c.w/2+L.sk/2,L.y+L.h*.62,c.w*.85)}
  else if(!st.clock){g.fillStyle=GOLD2;font(g,900,L.h*.36,true);txt(g,st.periodText||"",c.x+c.w/2+L.sk/2,L.y+L.h*.62,c.w*.85)}
  else{g.fillStyle=GOLD2;font(g,900,L.h*.27,true);txt(g,st.periodText||"",c.x+c.w*.3+L.sk/2,L.y+L.h*.40,c.w*.4);g.fillStyle="#f2efe6";font(g,800,L.h*.36,true);txt(g,st.clock||"",c.x+c.w*.58+L.sk/2,L.y+L.h*.80,c.w*.62);
    if(st.sport==="nba"&&st.shot!=null){font(g,900,L.h*.25,true);g.fillStyle=st.shot<=5?"#ff6b5b":GOLD;txt(g,String(st.shot),c.x+c.w*.8+L.sk/2,L.y+L.h*.40,c.w*.28)}}
  /* situation: NFL down and distance and the spot (red in the red zone, gold flash on a new first down); NBA team fouls */
  const s=L.sit,fd=st.firstDown?phase(T.first,.6):null;g.fillStyle=st.red?RED:"#17171a";slab(g,s.x,L.y,s.w+ (L.x1-(s.x+s.w)),L.h,L.sk);g.fill();
  if(fd!=null&&fd>0&&fd<1&&!rm){g.save();g.globalAlpha=al*(1-Math.abs(fd*2-1))*.9;g.fillStyle=GOLD;slab(g,s.x,L.y,s.w,L.h,L.sk);g.fill();g.restore();g.globalAlpha=al}
  gloss(g,s.x,L.y,s.w,L.h,L.sk);g.textAlign="center";const sx=s.x+s.w/2+L.sk/2;
  if(st.sport==="nfl"){if(st.dd){g.fillStyle="#ffffff";font(g,900,L.h*.36,true);txt(g,st.dd.toUpperCase().replace(/(\d)(ST|ND|RD|TH)/,"$1$2"),sx,L.y+L.h*.50,s.w*.9);if(st.spot){font(g,700,L.h*.24);g.fillStyle="rgba(255,255,255,.8)";txt(g,st.spot,sx,L.y+L.h*.82,s.w*.9)}}
    else{g.fillStyle=GOLD2;font(g,900,L.h*.32,true);txt(g,st.spot||"",sx,L.y+L.h*.62,s.w*.9)}}
  else if(st.away.fouls==null&&st.home.fouls==null){g.fillStyle=GOLD2;font(g,900,L.h*.34,true);txt(g,"LIVE",sx,L.y+L.h*.64,s.w*.9)}
  else{g.fillStyle="rgba(255,255,255,.75)";font(g,800,L.h*.2);txt(g,"TEAM FOULS",sx,L.y+L.h*.36,s.w*.9);g.fillStyle="#ffffff";font(g,900,L.h*.34,true);txt(g,`${st.away.ab} ${st.away.fouls??"–"}  ${st.home.ab} ${st.home.fouls??"–"}`,sx,L.y+L.h*.78,s.w*.92)}
  /* banners slide out of the top of the bar: up in 0.2 s, hold, down in 0.2 s (0.95 s in all; no motion when reduced) */
  let shown=null;if(live)for(const b of banners(st,T)){const d=.95,u=(t-b.t)/d;if(u>=0&&u<=1){shown={...b,u};}}
  if(shown){const u=shown.u,slide=rm?1:u<.21?u/.21:u>.79?(1-u)/.21:1,bh=L.h*.62,bw=Math.min(L.x1-L.x0,Math.max(L.h*4,(()=>{font(g,900,bh*.62,true);return(g.measureText?g.measureText(shown.text).width:shown.text.length*bh*.4)+bh*1.6})()));
    const bx=shown.kind==="score"&&shown.side?L[shown.side].x:L.x0+L.sk,by=L.y-bh*slide-L.h*.06;g.save();g.beginPath();g.rect(0,0,W,L.y-L.h*.06);g.clip();
    g.fillStyle=shown.kind==="turnover"?RED:shown.kind==="score"?GOLD:BLACK;slab(g,bx,by,bw,bh,L.sk*.6);g.fill();gloss(g,bx,by,bw,bh,L.sk*.6);
    if(shown.kind==="result"){g.strokeStyle=GOLD;g.lineWidth=1.5;slab(g,bx,by,bw,bh,L.sk*.6);g.stroke()}
    g.fillStyle=shown.kind==="score"?BLACK:"#ffffff";font(g,900,bh*.62,true);g.textAlign="center";txt(g,shown.text,bx+bw/2+L.sk*.3,by+bh*.72,bw*.88);g.restore()}
  g.restore();return{rect:[L.x0-L.sk*.2,L.y-L.h*.06,L.x1-L.x0+L.sk,L.h*1.12],banner:shown?shown.text:null,score:{away:null,home:null}}};
/* the score each team shows at time t (for tests and the screen reader label) */
SB.scoreAt=(st,S,t)=>{const T=SB.times(S,st),o={};for(const s of ["away","home"]){const tm=st[s],after=st.scoring&&st.scoring.side===s&&T.score!=null&&t>=T.score;o[s]=after?(tm.post??tm.pre):(tm.pre??tm.post)}return o};
SB.bannerAt=(st,S,t)=>{const T=SB.times(S,st);let s=null;for(const b of banners(st,T)){const u=(t-b.t)/.95;if(u>=0&&u<=1)s=b.text}return s};
/* a still bar on a live game's card: canvas sized to its box, live state from the scoreboard */
/* a card painted while its tab is hidden has no width yet: keep the canvas at 100% and paint again once it has a size */
SB.paintStatic=function(cv,st){if(!cv||!cv.getContext||!st)return;cv.style.width="100%";cv._sbst=st;
  if(!cv._sbro&&typeof ResizeObserver!=="undefined"){cv._sbro=new ResizeObserver(()=>{const W=Math.round(cv.clientWidth);if(W&&W!==cv._sbw)SB.paintStatic(cv,cv._sbst)});cv._sbro.observe(cv)}
  const w=Math.round(cv.clientWidth);if(!w)return;cv._sbw=w;const h=Math.round(w*.13),dpr=Math.min(3,(typeof devicePixelRatio!=="undefined"&&devicePixelRatio)||1);
  cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr);cv.style.height=h+"px";const g=cv.getContext("2d");if(!g)return;g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,h);
  /* halftime and breaks: ESPN's clock reads 0.0, so the period block says HALF or END 2ND instead */
  const d=String(st.detail||"");if(/half/i.test(d)){st={...st,periodText:"HALF",clock:""}}else if(/^end/i.test(d)){st={...st,periodText:"END "+(st.periodText||""),clock:""}}
  SB.draw(g,w,h,st,null,null,{h:Math.round(h*.86),pad:Math.round(h*.04),fr:[.31,.31,.2,.18]})};
SB.paintAll=function(rootEl){if(!rootEl||!rootEl.querySelectorAll)return;rootEl.querySelectorAll("canvas[data-sb]").forEach(cv=>{try{SB.paintStatic(cv,JSON.parse(cv.dataset.sb))}catch(e){}})};
/* a live bar's state straight from a scoreboard event (NBA live.js events, NFL nfl.js events) */
SB.fromEvent=function(sport,e){if(!e)return null;if(sport==="nfl"){const H=e.home,A=e.away,s=e.sit||{};const tc=(t,k)=>teamColors(t.color,t.alt);
    const st={sport:"nfl",away:{id:String(A.id),ab:A.ab,rec:A.rec||"",...tc(A),pre:A.score,post:A.score,timeouts:s.awayTO,maxTimeouts:s.awayTO!=null?3:0},home:{id:String(H.id),ab:H.ab,rec:H.rec||"",...tc(H),pre:H.score,post:H.score,timeouts:s.homeTO,maxTimeouts:s.homeTO!=null?3:0},
      period:e.period||null,periodText:ord(e.period||0),clock:e.clock||"",poss:s.poss===String(H.id)?"home":s.poss===String(A.id)?"away":null,dd:s.dd?String(s.dd).replace(/ at .*$/,""):null,spot:s.yl||null,red:!!s.rz};return st}
  const st={sport:"nba",away:{id:String(e.awayId||""),ab:e.awayAb,rec:e.awayRec||"",...teamColors(e.awayColor,e.awayAlt),pre:e.awayScore,post:e.awayScore},home:{id:String(e.homeId||""),ab:e.homeAb,rec:e.homeRec||"",...teamColors(e.homeColor,e.homeAlt),pre:e.homeScore,post:e.homeScore},
    period:e.period||null,periodText:ord(e.period||0),clock:e.clock||"",poss:null};return st};
/* the ticker under a replay: the other games of the day from the scoreboard the app already has */
SB.tickerItems=function(sport,events,exceptId){return(events||[]).filter(e=>e&&String(e.id)!==String(exceptId||"")).map(e=>{if(sport==="nfl"){const s=e.sit||{};
    return{id:String(e.id),live:e.state==="in",text:`${e.away.ab} ${e.state==="pre"?"":e.away.score}  ${e.home.ab} ${e.state==="pre"?"":e.home.score}`.replace(/\s+/g," ").trim()+"  "+(e.state==="post"?"FINAL":e.state==="pre"?new Date(e.date).toLocaleString([],{weekday:"short",hour:"numeric",minute:"2-digit"}):`${ord(e.period)} ${e.clock||""}${s.dd?" · "+String(s.dd).replace(/ at .*$/,""):""}`)}}
    return{id:String(e.id),live:e.state==="in",text:`${e.awayAb} ${e.state==="pre"?"":e.awayScore}  ${e.homeAb} ${e.state==="pre"?"":e.homeScore}`.replace(/\s+/g," ").trim()+"  "+(e.state==="post"?"FINAL":e.state==="pre"?new Date(e.date).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"}):`${ord(e.period)} ${e.clock||""}`)}})};
root.Scorebug=SB;if(typeof module!=="undefined")module.exports=SB})(typeof window!=="undefined"?window:globalThis);
