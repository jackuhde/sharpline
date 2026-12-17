/* Sharpline play replays (Dec 14 2026): ESPN play-by-play turned into short 2D animations on a court or field.
   One engine (window.Replay) for both sports:
     Replay.nba.script(play, ctx) and Replay.nfl.script(play, ctx) turn one ESPN play into a script: actors (only the
     players the play names, plus one defender when it names one), their timed paths, the ball's path, the steps
     (pass, catch, shoot, make, snap, throw, kick and so on), marks (flags, flashes) and the end state.
     A play that can't be built returns {ok:false, text}; the caller shows the text as before.
     Replay.player(host, opts) draws scripts on a canvas with replay, play/pause, speed and a previous-plays list.
   The script builders are pure (no DOM), so tests run them in Node.
   NBA court: feet, x 0 to 94 along the length, y 0 to 50 across. Baskets at (5.25, 25) and (88.75, 25).
     ESPN coordinates are a half court around the basket being attacked: rim at (25, 0), x across, y away from the
     baseline. Values outside -5..55 / -6..94 (ESPN sends -214748340 when it has none) are ignored.
   NFL field: yards, x is ESPN's yardLine (0 = home team's goal line, 100 = away team's), y 0 to 53.3 across.
     The home team moves toward 100, the away team toward 0. The final ball spot is ESPN's end yardLine exactly. */
(function(root){"use strict";
const R={};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),hyp=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const hash=s=>{let h=2166136261;for(const c of String(s))h=Math.imul(h^c.charCodeAt(0),16777619);return(h>>>0)/4294967295};
const last=n=>{n=String(n||"").trim();if(!n)return"";const p=n.split(/\s+/);let l=p[p.length-1];if(/^(Jr\.?|Sr\.?|II|III|IV)$/i.test(l)&&p.length>1)l=p[p.length-2];return l.replace(/^[A-Z][a-z]?\./,"")};
const ease=t=>t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2;

/* ---------- script builder ---------- */
function builder(sport){const S={ok:true,sport,actors:[],ball:[],steps:[],marks:[],arrows:[],dur:0};const A={};
  const api={S,
    actor(key,o){if(A[key])return A[key];const a={key,label:o.label||"",full:o.full||null,color:o.color||"#c9a227",team:o.team||null,id:o.id||null,role:o.role||"",path:[{t:0,x:o.x,y:o.y}]};A[key]=a;S.actors.push(a);return a},
    has:k=>!!A[k],
    pos(key,t){return at(A[key].path,t)},
    move(key,t0,t1,x,y){const a=A[key],p=at(a.path,t0);if(a.path[a.path.length-1].t<t0)a.path.push({t:t0,x:p[0],y:p[1]});a.path.push({t:t1,x,y});S.dur=Math.max(S.dur,t1)},
    /* ball: flight from where it is to (x,y), peak height z (feet or yards) */
    fly(t0,t1,x,y,z,zEnd){const p=ballAt(S,A,t0);S.ball.push({k:"fly",t0,t1,from:[p[0],p[1],p[2]],to:[x,y,zEnd||0],z:z||0});S.dur=Math.max(S.dur,t1)},
    hold(key,t){S.ball.push({k:"hold",t0:t,key});S.dur=Math.max(S.dur,t)},
    place(t,x,y){S.ball.push({k:"rest",t0:t,at:[x,y,0]});S.dur=Math.max(S.dur,t)},
    step(type,t,o){S.steps.push({type,t,...(o||{})});S.dur=Math.max(S.dur,t)},
    mark(type,t0,t1,x,y,label){S.marks.push({type,t0,t1,x,y,label});S.dur=Math.max(S.dur,t1)},
    arrow(type,pts){S.arrows.push({type,pts})},
    done(extra){S.dur=Math.round(Math.max(S.dur+.9,3)*100)/100;Object.assign(S,extra||{});S.steps.sort((a,b)=>a.t-b.t);return S}};
  return api}
function at(path,t){if(t<=path[0].t)return[path[0].x,path[0].y];for(let i=1;i<path.length;i++){const a=path[i-1],b=path[i];if(t<=b.t){const u=b.t>a.t?ease((t-a.t)/(b.t-a.t)):1;return[a.x+(b.x-a.x)*u,a.y+(b.y-a.y)*u]}}const z=path[path.length-1];return[z.x,z.y]}
/* where the ball is at time t: [x, y, height] */
function ballAt(S,A,t){let cur=null;for(const e of S.ball){if(e.t0<=t)cur=e;else break}
  if(!cur){const h=S.ball.find(e=>e.k==="hold");if(h&&A[h.key]){const p=at(A[h.key].path,t);return[p[0],p[1],S.sport==="nba"?4:1]}const f=S.ball[0];return f?(f.from||f.at||[0,0,0]):[0,0,0]}
  if(cur.k==="hold"){const a=A[cur.key];if(!a)return[0,0,0];const p=at(a.path,t);return[p[0],p[1],S.sport==="nba"?4:1]}
  if(cur.k==="rest")return cur.at.slice();
  const u=cur.t1>cur.t0?clamp((t-cur.t0)/(cur.t1-cur.t0),0,1):1,x=cur.from[0]+(cur.to[0]-cur.from[0])*u,y=cur.from[1]+(cur.to[1]-cur.from[1])*u;
  const z=cur.from[2]+(cur.to[2]-cur.from[2])*u+4*cur.z*u*(1-u);return[x,y,z]}
R.ballAt=(S,t)=>{const A={};S.actors.forEach(a=>A[a.key]=a);return ballAt(S,A,t)};
R.actorAt=(a,t)=>at(a.path,t);

/* ---------- NBA ---------- */
const NBA={W:94,H:50,BL:[5.25,25],BR:[88.75,25],FT:13.75,ARC:23.75,CORNER:22};
const validC=c=>!!c&&c.x!=null&&c.y!=null&&c.x>=-5&&c.x<=55&&c.y>=-6&&c.y<=94;
/* ESPN half-court coordinate (rim at 25,0) to the full court, for the basket on side "L" or "R" */
const fromC=(c,side)=>side==="R"?[NBA.BR[0]-c.y,c.x]:[NBA.BL[0]+c.y,50-c.x];
const rim=side=>side==="R"?NBA.BR:NBA.BL;
/* toward midcourt from a basket */
const inward=side=>side==="R"?-1:1;
/* a play as ESPN sends it, or as live.js keeps it, into one shape */
function normN(p){const parts=p.participants?p.participants.map(x=>x&&x.athlete&&x.athlete.id).filter(Boolean):(p.parts||[]);
  return{id:String(p.id||""),type:(p.type&&p.type.text!=null?p.type.text:p.type)||"",text:p.text||"",coord:p.coordinate||p.coord||null,parts:parts.map(String),shooting:!!(p.shootingPlay??p.shooting),
    scoreValue:p.scoreValue!=null?+p.scoreValue:null,scoring:!!(p.scoringPlay??p.score),teamId:p.team?String(p.team.id):p.teamId!=null?String(p.teamId):null,
    period:(p.period&&p.period.number)||p.period||0,clock:(p.clock&&p.clock.displayValue)||p.clock||"",home:p.homeScore??p.home,away:p.awayScore??p.away}}
R.normN=normN;
/* which basket a team attacks: home shoots right in the first half and flips at halftime (overtime keeps the second half) */
const sideFor=(isHome,period)=>(isHome===(period<=2))?"R":"L";
const CAPTION_N=/substitution|timeout|end (period|game)|challenge|violation|kicked ball|delay|technical|ejection|instant replay|end of/i;
function shotSpot(q,side){const t=q.text.toLowerCase(),r=rim(side),dir=inward(side);
  if(validC(q.coord)){const p=fromC(q.coord,side);return{p,from:"coordinate"}}
  const m=t.match(/(\d+)-foot/);let d=m?+m[1]:null;const three=/three point/.test(t);
  if(/dunk|layup|alley oop|tip shot|putback|finger roll/.test(t))d=d==null?1.5:Math.min(d,3);
  else if(three)d=Math.max(d||24.5,NBA.CORNER);else if(d==null)d=/float|hook|bank|turnaround/.test(t)?8:16;
  const corner=three&&(/corner/.test(t)||d<23.6);
  let ang=(hash(q.id||q.text)*2-1)*(corner?0:1.15);if(corner){const s=hash(q.id+"c")<.5?-1:1;return{p:[r[0]+dir*2.5,25+s*NBA.CORNER],from:"text"}}
  if(three&&Math.abs(Math.sin(ang))*d>NBA.CORNER-.5)ang=Math.sign(ang||1)*Math.asin((NBA.CORNER-.5)/d);
  return{p:[r[0]+dir*d*Math.cos(ang),25+d*Math.sin(ang)],from:"text"}}
const onCourt=p=>[clamp(p[0],.8,NBA.W-.8),clamp(p[1],.8,NBA.H-.8)];
/* a believable spot for the passer: same side, farther out, 12 to 20 feet from the shooter */
function passerSpot(sh,side,seed){const r=rim(side),dir=inward(side);const away=[sh[0]-r[0],sh[1]-r[1]],L=Math.hypot(away[0],away[1])||1;let ux=away[0]/L,uy=away[1]/L;if(L<6){ux=dir;uy=0}
  const rot=(seed<.5?-1:1)*(.55+seed*.35),cx=ux*Math.cos(rot)-uy*Math.sin(rot),cy=ux*Math.sin(rot)+uy*Math.cos(rot),d=12+seed*8;
  let p=onCourt([sh[0]+cx*d,sh[1]+cy*d]);if((p[0]-r[0])*dir<4)p=onCourt([r[0]+dir*(14+seed*6),p[1]]);if(hyp(p,sh)<12){p=onCourt([sh[0]+dir*12,sh[1]+(sh[1]<25?3:-3)])}return p}
function nameOf(ctx,id,text,re){const P=ctx&&ctx.roster&&ctx.roster[id];if(P)return P;if(re){const m=text.match(re);if(m)return{name:m[1],teamId:null}}return{name:"",teamId:null}}
function nbaScript(play,ctx){ctx=ctx||{};let q;try{q=normN(play)}catch(e){return{ok:false,text:String(play&&play.text||"")}}
  try{const S=nbaBuild(q,ctx);if(S&&S.ok&&!S.teams&&ctx.teams)S.teams=ctx.teams;/* jersey numbers from the box score, for the cartoon players */if(S&&S.actors&&ctx.roster)S.actors.forEach(a=>{const r=a.id&&ctx.roster[a.id];if(r&&r.jersey!=null)a.jersey=String(r.jersey)});return S}catch(e){return{ok:false,text:q.text,err:String(e&&e.message||e)}}}
function nbaBuild(q,ctx){const T=ctx.teams||{},t=q.text,tl=t.toLowerCase(),homeId=String(T.homeId||""),awayId=String(T.awayId||"");
  const col=id=>id&&String(id)===homeId?(T.homeColor||"#c9a227"):id&&String(id)===awayId?(T.awayColor||"#e8e8e8"):"#c9a227",other=id=>String(id)===homeId?awayId:homeId;
  const score=`${T.awayAb||"Away"} ${q.away??"–"}, ${T.homeAb||"Home"} ${q.home??"–"}`,base={text:t,score,period:q.period,clock:q.clock};
  if(CAPTION_N.test(q.type)||CAPTION_N.test(t)){const B=builder("nba");B.step("caption",0);return B.done({kind:"caption",court:{type:"full"},caption:{title:q.type||"Play",...base}})}
  const offTeam=q.teamId||null,isHome=offTeam===homeId,side=sideFor(isHome,q.period||1),r=rim(side),dir=inward(side);
  const P=(i,re)=>{const id=q.parts[i];const n=nameOf(ctx,id,t,re);return{id:id||null,label:last(n.short||n.name),full:n.name||null,team:n.teamId||null}};
  const B=builder("nba");B.S.side=side;
  const ft=/free throw/i.test(q.type)||/free throw/.test(tl);
  /* ---- shots ---- */
  if(q.shooting&&!ft&&/makes|misses|blocks/.test(tl)){const made=/makes/.test(tl)&&!/blocks/.test(tl),blocked=/blocks/.test(tl),assisted=/assists\)/.test(tl);
    const sh=P(0,/^(.+?) (?:makes|misses)/),shTeam=offTeam||sh.team,spot0=shotSpot(q,side);let spot=onCourt(spot0.p);
    const close=hyp(spot,r)<4.5,three=/three point/.test(tl)||(q.scoreValue===3),val=q.scoreValue||(three?3:2);
    const full=hyp(spot,r)>47;B.S.court={type:full?"full":"half",side};
    let t0=0;
    if(assisted){const as=P(1,/\((.+?) assists\)/),ps=passerSpot(spot,side,hash(q.id+"p"));
      const catchAt=close?[spot[0]+dir*(/alley/.test(tl)?3:6),clamp(spot[1]+(spot[1]<25?4:-4),1,49)]:spot;
      B.actor("sh",{label:sh.label,full:sh.full,color:col(shTeam),team:shTeam,id:sh.id,role:"shooter",x:close?catchAt[0]+dir*6:spot[0]+dir*2,y:close?catchAt[1]:spot[1]});
      B.actor("as",{label:as.label,full:as.full,color:col(shTeam),team:shTeam,id:as.id,role:"assister",x:ps[0],y:ps[1]});B.hold("as",0);
      B.move("sh",0,.8,catchAt[0],catchAt[1]);B.step("pass",.5,{actor:"as",to:"sh"});B.fly(.5,1.1,catchAt[0],catchAt[1],/alley/.test(tl)?5:1.5,6);B.hold("sh",1.1);B.step("catch",1.1,{actor:"sh"});
      B.arrow("pass",[ps,catchAt]);t0=1.25;if(close){B.move("sh",1.15,1.55,spot[0],spot[1]);t0=1.55}}
    else{const drive=close,startD=drive?18:7,seed=hash(q.id+"d"),st=onCourt([spot[0]+dir*startD*Math.cos(seed-.5)+(drive?0:dir*2),spot[1]+(drive?(seed-.5)*14:(seed<.5?-5:5))]);
      B.actor("sh",{label:sh.label,full:sh.full,color:col(shTeam),team:shTeam,id:sh.id,role:"shooter",x:st[0],y:st[1]});B.hold("sh",0);B.step(drive?"drive":"dribble",0,{actor:"sh"});
      const dt=drive?1.4:1.2;B.move("sh",.1,dt,spot[0],spot[1]);B.arrow(drive?"run":"dribble",[st,spot]);t0=dt+.05}
    B.step("shoot",t0,{actor:"sh",x:spot[0],y:spot[1],three,from:spot0.from});
    const d=hyp(spot,r),air=clamp(.55+d*.025,.5,1.3),peak=close?3:clamp(4+d*.2,5,11);
    B.arrow("shot",[spot,r]);
    if(blocked){const bl=P(1,/^(.+?) blocks/),blT=other(shTeam),mid=[spot[0]+(r[0]-spot[0])*.22,spot[1]+(r[1]-spot[1])*.22];
      const bs=[mid[0]+(r[0]-spot[0])*.12+(spot[1]<25?2.5:-2.5)*.2,mid[1]+(spot[1]<25?2.6:-2.6)];
      B.actor("bl",{label:bl.label,full:bl.full,color:col(blT),team:blT,id:bl.id,role:"blocker",x:clamp(bs[0]+dir*2,1,93),y:clamp(bs[1],1,49)});B.move("bl",t0-.4,t0+.2,bs[0],bs[1]);
      B.fly(t0,t0+.25,mid[0],mid[1],1,8.5);B.step("block",t0+.25,{actor:"bl"});const away=onCourt([mid[0]-dir*6,mid[1]+(mid[1]<25?-9:9)]);
      B.fly(t0+.25,t0+.85,away[0],away[1],1.5,0);B.mark("block",t0+.25,t0+1.2,mid[0],mid[1],"Blocked");
      reboundAfter(B,ctx,q,t0+.85,away,side,col)}
    else{B.fly(t0,t0+air,r[0],r[1],peak,10);
      if(made){B.fly(t0+air,t0+air+.35,r[0],r[1],0,1);B.step("make",t0+air,{points:val});B.mark("make",t0+air,t0+air+1.3,r[0],r[1],"+"+val)}
      else{const bounce=onCourt([r[0]+dir*(3+hash(q.id+"b")*4),r[1]+(hash(q.id+"s")-.5)*10]);B.step("miss",t0+air);B.fly(t0+air,t0+air+.55,bounce[0],bounce[1],3,1);B.mark("miss",t0+air,t0+air+1,r[0],r[1],"Miss");
        reboundAfter(B,ctx,q,t0+air+.55,bounce,side,col)}}
    return finish(B,{kind:"shot",made,assisted,blocked,three,spotFrom:spot0.from,shotSpot:spot,rim:r,caption:{title:`${made?"Made":"Missed"} ${three?"three":val===1?"free throw":"shot"}`,...base}})}
  /* ---- free throws ---- */
  if(ft&&/makes|misses/.test(tl)){const sh=P(0,/^(.+?) (?:makes|misses)/),shT=offTeam||sh.team,line=[r[0]+dir*NBA.FT,25],made=/makes/.test(tl);B.S.court={type:"half",side};
    B.actor("sh",{label:sh.label,full:sh.full,color:col(shT),team:shT,id:sh.id,role:"shooter",x:line[0]+dir*.5,y:25});B.hold("sh",0);B.step("free throw",.6,{actor:"sh"});B.arrow("shot",[line,r]);
    B.fly(.7,1.6,r[0],r[1],6,10);if(made){B.fly(1.6,1.95,r[0],r[1],0,1);B.step("make",1.6,{points:1});B.mark("make",1.6,2.9,r[0],r[1],"+1")}
    else{const bounce=onCourt([r[0]+dir*4,25+(hash(q.id)-.5)*8]);B.step("miss",1.6);B.fly(1.6,2.1,bounce[0],bounce[1],3,1);B.mark("miss",1.6,2.6,r[0],r[1],"Miss");reboundAfter(B,ctx,q,2.1,bounce,side,col)}
    return finish(B,{kind:"freeThrow",made,caption:{title:`Free throw ${made?"made":"missed"}`,...base}})}
  /* ---- rebound on its own ---- */
  if(/rebound/i.test(q.type)){B.S.court={type:"half",side:sideFor(!isHome,q.period||1)};const rr=rim(B.S.court.side),dd=inward(B.S.court.side);
    const spot=validC(q.coord)?onCourt(fromC(q.coord,B.S.court.side)):onCourt([rr[0]+dd*4,25]);const re=P(0,/^(.+?) (?:offensive|defensive)/);
    B.place(0,rr[0],rr[1]);B.fly(0,.5,spot[0],spot[1],3,1);B.step("miss",0);
    if(re.id){const st=onCourt([spot[0]+dd*6,spot[1]+(spot[1]<25?5:-5)]);B.actor("re",{label:re.label,full:re.full,color:col(offTeam),team:offTeam,id:re.id,role:"rebounder",x:st[0],y:st[1]});B.move("re",0,.55,spot[0]+dd*1.2,spot[1]);B.hold("re",.55);B.step("rebound",.55,{actor:"re"})}
    else B.place(.6,spot[0],spot[1]);
    return finish(B,{kind:"rebound",caption:{title:/offensive/i.test(q.type)?"Offensive rebound":"Defensive rebound",...base}})}
  /* ---- turnovers and steals ---- */
  if(/turnover/i.test(q.type)||/turnover|steals\)/.test(tl)){const h=P(0,/^(.+?) (?:bad pass|lost ball|traveling|offensive|turnover)/),hT=offTeam||h.team;
    const spot=validC(q.coord)?onCourt(fromC(q.coord,side)):onCourt([r[0]+dir*24,25+(hash(q.id)-.5)*20]);
    B.actor("h",{label:h.label,full:h.full,color:col(hT),team:hT,id:h.id,role:"handler",x:clamp(spot[0]+dir*4,1,93),y:spot[1]});B.hold("h",0);B.move("h",0,.7,spot[0],spot[1]);
    if(/steals\)/.test(tl)){const s=P(1,/\((.+?) steals\)/),sT=other(hT),lat=spot[1]<25?1:-1,sp0=onCourt([spot[0]+dir*1.5,spot[1]+lat*5.5]),grab=onCourt([spot[0]+dir*.5,spot[1]+lat*2.8]);
      B.actor("st",{label:s.label,full:s.full,color:col(sT),team:sT,id:s.id,role:"stealer",x:sp0[0],y:sp0[1]});B.move("st",.2,.8,grab[0],grab[1]);B.fly(.8,.95,grab[0],grab[1],.5,4);B.hold("st",.95);B.step("steal",.9,{actor:"st"});
      /* the stealer heads the other way (toward midcourt and the other basket); the handler chases a step behind */
      const go=onCourt([grab[0]+dir*18,grab[1]]);B.move("st",1,2.4,go[0],go[1]);B.move("h",1.1,2.4,go[0]-dir*4.5,clamp(go[1]-lat*3,1,49));B.arrow("run",[grab,go]);B.mark("steal",.9,2,grab[0],grab[1],"Steal");
      B.S.court={type:"full",side};return finish(B,{kind:"steal",caption:{title:"Steal",...base}})}
    B.S.court={type:"half",side};B.step("turnover",.8,{actor:"h"});
    if(/out of bounds|bad pass/.test(tl)){const sl=[spot[0]-dir*3,spot[1]<25?0.5:49.5];B.fly(.8,1.4,sl[0],sl[1],2,0);B.arrow("pass",[spot,sl])}
    B.mark("turnover",.8,2,spot[0],spot[1],"Turnover");return finish(B,{kind:"turnover",caption:{title:"Turnover",...base}})}
  /* ---- fouls ---- */
  if(/foul|charge/i.test(q.type)||/ foul| charge/.test(tl)){const f=P(0,/^(.+?) (?:shooting|personal|loose|offensive|take|flagrant|away)/),fT=offTeam||f.team;
    const spot=validC(q.coord)?onCourt(fromC(q.coord,side)):onCourt([r[0]+dir*10,25]);B.S.court={type:"half",side};
    B.actor("f",{label:f.label,full:f.full,color:col(fT),team:fT,id:f.id,role:"fouler",x:clamp(spot[0]+dir*3,1,93),y:spot[1]});B.move("f",0,.7,spot[0],spot[1]);B.step("foul",.8,{actor:"f"});B.mark("foul",.8,2.2,spot[0],spot[1],"Foul");
    return finish(B,{kind:"foul",caption:{title:q.type||"Foul",...base}})}
  /* ---- jump ball ---- */
  if(/jump ?ball/i.test(q.type)&&q.parts.length>=2){const a=P(0),b=P(1),g=q.parts[2]?P(2,/\((.+?) gains possession\)/):null;B.S.court={type:"full"};
    B.actor("j1",{label:a.label,full:a.full,color:"#c9a227",id:a.id,role:"jumper",x:45.5,y:25});B.actor("j2",{label:b.label,full:b.full,color:"#e8e8e8",id:b.id,role:"jumper",x:48.5,y:25});
    B.place(0,47,25);B.fly(0,.7,47,25,6,9);B.step("jump",.3);
    if(g&&g.id){const gp=[47+(hash(q.id)<.5?-7:7),31];B.actor("g",{label:g.label,full:g.full,color:"#c9a227",id:g.id,role:"gainer",x:gp[0],y:gp[1]+4});B.move("g",.3,1,gp[0],gp[1]);B.fly(.7,1.2,gp[0],gp[1],2,4);B.hold("g",1.2);B.step("catch",1.2,{actor:"g"})}
    return finish(B,{kind:"jumpball",caption:{title:"Jump ball",...base}})}
  return{ok:false,text:t}}
/* the rebound after a miss: the next play's rebounder grabs the ball where it bounced */
function reboundAfter(B,ctx,q,t,spot,side,col){const n=ctx.next?normN(ctx.next):null;if(!n||!/rebound/i.test(n.type))return;
  const id=n.parts[0];if(!id){B.place(t+.1,spot[0],spot[1]);return}const P=nameOf(ctx,id,n.text,/^(.+?) (?:offensive|defensive)/),dir=inward(side);
  let st=onCourt([spot[0]+dir*5,spot[1]+(spot[1]<25?6:-6)]);const grab=onCourt([spot[0]+dir*1.3,spot[1]]);
  B.actor("re",{label:last(P.short||P.name),full:P.name||null,color:col(n.teamId),team:n.teamId,id,role:"rebounder",x:st[0],y:st[1]});B.move("re",t-.5,t,grab[0],grab[1]);B.fly(t,t+.15,grab[0],grab[1],.4,4);B.hold("re",t+.15);B.step("rebound",t+.15,{actor:"re",id});B.S.rebounder=id}
/* keep players apart (never two in one spot) and on the court, then close the script */
function finish(B,extra){const S=B.S,min=S.sport==="nba"?2.6:1.6,end=S.dur+1;
  /* sampled over time: when two players come too close, the later-listed one steps aside at that moment */
  for(let k=0;k<4;k++){let moved=false;for(let t=0;t<=end;t=Math.round((t+.05)*100)/100)for(let i=0;i<S.actors.length;i++)for(let j=i+1;j<S.actors.length;j++){const a=S.actors[i],b=S.actors[j],pa=at(a.path,t),pb=at(b.path,t),d=Math.hypot(pa[0]-pb[0],pa[1]-pb[1]);
      if(d<min){const ux=d?(pb[0]-pa[0])/d:0,uy=d?(pb[1]-pa[1])/d:1,W=S.sport==="nba"?[[.5,93.5],[.5,49.5]]:[[-9.5,109.5],[.5,52.8]];
        /* step aside along the line between them; if a sideline is in the way, step at a right angle instead */
        let np=null;for(const [vx,vy] of [[ux,uy],[-uy,ux],[uy,-ux],[-ux,-uy]]){const c={t,x:clamp(pa[0]+vx*(min+.15),W[0][0],W[0][1]),y:clamp(pa[1]+vy*(min+.15),W[1][0],W[1][1])};if(Math.hypot(c.x-pa[0],c.y-pa[1])>=min){np=c;break}}if(!np)continue;const ix=b.path.findIndex(p=>p.t>=t);
        if(ix<0)b.path.push(np);else if(b.path[ix].t===t)b.path[ix]=np;else b.path.splice(ix,0,np);moved=true}}if(!moved)break}
  const W=S.sport==="nba"?[[.5,93.5],[.5,49.5]]:[[-9.5,109.5],[.5,52.8]];S.actors.forEach(a=>a.path.forEach(p=>{p.x=clamp(p.x,W[0][0],W[0][1]);p.y=clamp(p.y,W[1][0],W[1][1])}));
  return B.done(extra)}
R.nba={script:nbaScript,shotSpot,fromC,validC,sideFor,court:NBA};

/* ---------- NFL ---------- */
const MID=26.65;
/* a play as ESPN sends it (drives[].plays[]) or as nfl.js keeps it, into one shape */
function normF(p,ctx){const s=p.start||{},e=p.end||{};return{id:String(p.id||""),type:(p.type&&p.type.text!=null?p.type.text:p.type)||"",text:String(p.text||"").replace(/\s+/g," ").trim(),
  los:s.yardLine,endX:e.yardLine,yds:p.statYardage!=null?+p.statYardage:null,down:s.down,dist:s.distance,dd:s.downDistanceText||"",poss:s.possessionText||"",
  off:String((s.team&&s.team.id)||p.offense||(ctx&&ctx.driveTeam)||""),endTeam:String((e.team&&e.team.id)||""),scoring:!!p.scoringPlay,period:(p.period&&p.period.number)||p.period||0,
  clock:(p.clock&&p.clock.displayValue)||p.clock||"",home:p.homeScore,away:p.awayScore}}
R.normF=normF;
const NM="([A-Z][A-Za-z'\\-]*\\.[A-Za-z][A-Za-z.'\\- ]*?)";
const STOP="(?= to [A-Z]{2,3} \\d| to \\d| to 50| for | ran | pushed | at [A-Z]{2,3} \\d| at \\d| \\(| \\[|, |\\. [A-Z][a-z]|\\. [A-Z]\\.[A-Z]|\\.$| (?:left|right|up the middle|scrambles|kneels|sacked|pass|punts|kicks|extra point|\\d+ yard|INTERCEPTED|FUMBLES|is|intended))";
const rx=(pre,post)=>new RegExp(pre+NM+(post||STOP));
const grab=(t,re)=>{const m=t.match(re);return m?m[1].trim():null};
const short=n=>n?String(n).replace(/^[A-Z][A-Za-z'\-]*\./,"").trim():"";
function absSpot(str,T){if(!str)return null;str=String(str).trim();if(/^50$/.test(str))return 50;const m=str.match(/^([A-Z]{2,3}) (\d+)$/);if(!m)return null;
  const n=+m[2];if(m[1]===T.homeAb)return n;if(m[1]===T.awayAb)return 100-n;return null}
const CAPTION_F=/timeout|two-minute|end (period|of half|of game|quarter|game)|end quarter|end game|official|review|challenge|injury|coin toss/i;
function nflScript(play,ctx){ctx=ctx||{};let q;try{q=normF(play,ctx)}catch(e){return{ok:false,text:String(play&&play.text||"")}}
  try{return nflBuild(q,ctx)}catch(e){return{ok:false,text:q.text,err:String(e&&e.message||e)}}}
function nflBuild(q,ctx){const T=ctx.teams||{},t=q.text,homeId=String(T.homeId||""),awayId=String(T.awayId||"");
  if(q.los==null||q.endX==null)return{ok:false,text:t};
  const off=q.off||ctx.driveTeam||"",def=off===homeId?awayId:homeId,dir=off===homeId?1:-1,los=q.los,endX=q.endX;
  const col=id=>String(id)===homeId?(T.homeColor||"#c9a227"):String(id)===awayId?(T.awayColor||"#e8e8e8"):"#c9a227";
  const abOf=id=>String(id)===homeId?T.homeAb:T.awayAb,spot=s=>absSpot(s,T);
  const score=`${T.awayAb||"Away"} ${q.away??"–"}, ${T.homeAb||"Home"} ${q.home??"–"}`,first=q.down>0&&q.dist>0?los+dir*q.dist:null;
  const base={text:t,score,dd:q.dd,period:q.period,clock:q.clock,yards:q.yds};
  const B=builder("nfl");Object.assign(B.S,{teams:T,los,firstDown:first,dir,offense:off,endX});
  const tl=t.toLowerCase();
  /* the ball always finishes on ESPN's end spot */
  const close=(tt,y,kind,extra)=>{if(y==null){const A0={};B.S.actors.forEach(a=>A0[a.key]=a);y=clamp(ballAt(B.S,A0,tt)[1],.5,52.8)}B.place(tt,endX,y);B.step("spot",tt,{x:endX});const xs=[los,endX,...B.S.actors.flatMap(a=>a.path.map(p=>p.x))];
    const lo=Math.min(...xs),hi=Math.max(...xs);B.S.camW=clamp(hi-lo+24,40,120);B.S.cam=[{t:0,x:los},{t:tt*.6,x:(lo+hi)/2},{t:tt,x:(lo+hi)/2}];
    return finish(B,{kind,end:{ball:[endX,y],yardLine:endX,yards:q.yds},...extra})};
  if(CAPTION_F.test(q.type)&&!/penalty/i.test(q.type)){B.place(0,endX,MID);B.step("caption",0);return finish(B,{kind:"caption",end:{ball:[endX,MID],yardLine:endX,yards:q.yds},cam:[{t:0,x:endX}],camW:60,caption:{title:q.type,...base}})}
  const isPen=/penalty/i.test(q.type)||/^penalty/i.test(t),noPlay=/no play/i.test(t);
  /* ---- penalty, no play: flag, back to the start spot, march off ---- */
  if(isPen&&(noPlay||!/ pass | left | right | up the middle|punts|kicks|field goal|sacked/.test(" "+t+" "))){B.place(0,los,MID);B.mark("flag",.3,2.6,los,MID+4,"Flag");B.step("penalty",.3);
    const who=t.match(/penalty on ([A-Z]{2,3})-/i);B.step("march",1.4,{to:endX});B.fly(1.4,2.6,endX,MID,0,0);B.arrow("run",[[los,MID],[endX,MID]]);
    return close(2.8,MID,"penalty",{noPlay,caption:{title:`Penalty${who?" on "+who[1]:""}${noPlay?", no play":""}`,...base}})}
  /* ---- kickoff ---- */
  if(/kickoff/i.test(q.type)||/ kicks \d+ yards? from/.test(t)){const kTeam=q.off&&q.endTeam&&q.off!==q.endTeam?q.off:(q.endTeam===homeId?awayId:homeId),kd=kTeam===homeId?1:-1;
    const kicker=grab(t,rx("^")),kx=los;let land=spot((t.match(/ to ([A-Z]{2,3} \d+|50)/)||[])[1]);if(land==null)land=/end zone/.test(tl)?(kd>0?105:-5):clamp(kx+kd*(+(t.match(/kicks (\d+) yards/)||[0,60])[1]),-8,108);
    B.actor("k",{label:short(kicker),full:kicker,color:col(kTeam),team:kTeam,role:"kicker",x:kx-kd*5,y:MID});B.move("k",0,.5,kx-kd*.8,MID);B.place(0,kx,MID);B.step("kick",.5,{actor:"k"});B.fly(.5,2.2,land,MID,14,0);B.arrow("kick",[[kx,MID],[land,MID]]);
    const ret=grab(t,rx("\\. ")),rT=kTeam===homeId?awayId:homeId;
    if(/touchback/.test(tl)||!ret){B.step(/touchback/.test(tl)?"touchback":"down",2.2);return close(3.2,MID,"kickoff",{caption:{title:/touchback/.test(tl)?"Kickoff, touchback":"Kickoff",...base}})}
    B.actor("r",{label:short(ret),full:ret,color:col(rT),team:rT,role:"returner",x:land+kd*2,y:MID-3});B.move("r",1.4,2.2,land,MID);B.hold("r",2.2);B.step("catch",2.2,{actor:"r"});B.step("return",2.3,{actor:"r"});
    B.move("r",2.3,4.3,endX,MID+(hash(q.id)-.5)*12);B.arrow("run",[[land,MID],[endX,MID]]);const tk=grab(t,rx("\\("));if(tk)tackler(B,tk,col(kTeam),kTeam,4.3,-kd);
    return close(4.5,null,"kickoff",{caption:{title:"Kickoff return",...base}})}
  /* ---- punt ---- */
  if(/punt/i.test(q.type)||/ punts \d+/.test(t)){const pn=grab(t,rx("^(?:\\(.*?\\) )?")),px=los-dir*14;B.actor("p",{label:short(pn),full:pn,color:col(off),team:off,role:"punter",x:px,y:MID});B.place(0,los,MID);B.step("snap",.2);B.fly(.2,.7,px+dir*.8,MID,1,1);B.hold("p",.7);
    let land=spot((t.match(/punts \d+ yards? to ([A-Z]{2,3} \d+|50)/)||[])[1]);if(land==null)land=/to end zone/.test(tl)?(dir>0?104:-4):clamp(los+dir*(+(t.match(/punts (\d+)/)||[0,40])[1]),-8,108);
    B.step("kick",1.1,{actor:"p"});B.fly(1.1,3,land,MID+(hash(q.id)-.5)*14,16,0);B.arrow("kick",[[px,MID],[land,MID]]);
    const ret=grab(t,rx("(?:Center-[A-Za-z.' -]+?[.,] )")),fair=/fair catch/.test(tl),rT=off===homeId?awayId:homeId;
    if(ret&&!/touchback|downed|out of bounds/.test(tl)){B.actor("r",{label:short(ret),full:ret,color:col(rT),team:rT,role:"returner",x:land-dir*3,y:MID});const ly=RP0(B,3);B.move("r",2,3,ly[0],ly[1]);B.hold("r",3);B.step(fair?"fair catch":"catch",3,{actor:"r"});
      if(!fair){B.step("return",3.1);B.move("r",3.1,4.7,endX,clamp(ly[1]+(hash(q.id+"r")-.5)*10,2,51));B.arrow("run",[[land,ly[1]],[endX,ly[1]]]);const tk=grab(t,rx("\\("));if(tk)tackler(B,tk,col(off),off,4.7,dir);return close(4.9,null,"punt",{caption:{title:"Punt return",...base}})}
      return close(3.6,ly[1],"punt",{caption:{title:"Punt, fair catch",...base}})}
    B.step(/touchback/.test(tl)?"touchback":/out of bounds/.test(tl)?"out of bounds":"downed",3);return close(3.8,null,"punt",{caption:{title:/touchback/.test(tl)?"Punt, touchback":/out of bounds/.test(tl)?"Punt, out of bounds":"Punt, downed",...base}})}
  /* ---- field goal or extra point on its own ---- */
  /* touchdown plays end with "extra point is GOOD": that belongs to the touchdown, not here */
  if(/field goal|extra point/i.test(q.type)||(/^\s*[A-Z][\w'.-]+ \d+ yard field goal/.test(t))){const kk=grab(t,rx("^(?: )?")),hx=los-dir*7,good=/is good/i.test(t)&&!/no good/i.test(t),posts=dir>0?110:-10;
    B.actor("k",{label:short(kk),full:kk,color:col(off),team:off,role:"kicker",x:hx-dir*3,y:MID-2});B.place(0,los,MID);B.step("snap",.2);B.fly(.2,.6,hx,MID,.5,0);B.step("hold",.6);B.move("k",.3,.8,hx-dir*1.6,MID-1.2);B.step("kick",.85,{actor:"k"});
    const wide=/wide right/i.test(t)?-dir:/wide left/i.test(t)?dir:0,blocked=/blocked/i.test(t),short_=/short/i.test(t);
    const tgt=blocked?[hx+dir*3,MID]:short_?[posts-dir*12,MID]:[posts,MID+(good?0:wide*5)];B.fly(.85,2.4,tgt[0],tgt[1],blocked?1:14,good?10:0);B.arrow("kick",[[hx,MID],tgt]);
    B.step(good?"good":"no good",2.4);B.mark(good?"good":"miss",2.4,3.6,posts,MID,good?"Good":"No good");return close(3.8,MID,"fieldGoal",{good,caption:{title:`${/extra point/i.test(q.type)?"Extra point":"Field goal"} ${good?"good":"no good"}`,...base}})}
  /* ---- passes, sacks, scrambles, kneels ---- */
  const pm=t.match(/pass (incomplete )?(short|deep) (left|middle|right)/i),qbN=grab(t,rx("^(?:\\(.*?\\) )?",STOP));
  if(/sacked/.test(tl)||/ scrambles /.test(" "+tl+" ")||/kneels|spiked/.test(tl)||pm||/ pass /.test(" "+tl+" ")){
    const shotgun=/shotgun/i.test(t),qx=los-dir*(shotgun?5:1);B.actor("qb",{label:short(qbN),full:qbN,color:col(off),team:off,role:"passer",x:los-dir*(shotgun?4.6:.8),y:MID});B.place(0,los,MID);B.step("snap",.2);B.fly(.2,.5,qx,MID,.6,1);B.hold("qb",.5);
    if(/kneels/.test(tl)){B.step("kneel",.7,{actor:"qb"});return close(1.6,MID,"kneel",{caption:{title:"Kneel",...base}})}
    if(/spiked/.test(tl)){B.step("spike",.7,{actor:"qb"});B.fly(.7,.9,qx+dir*.5,MID,.3,0);return close(1.6,MID,"spike",{caption:{title:"Spike",...base}})}
    const deep=pm&&/deep/i.test(pm[2]),drop=qx-dir*(deep?5:2.5);B.step("drop",.55,{actor:"qb"});B.move("qb",.55,1.3,drop,MID);
    if(/sacked/.test(tl)){const sk=grab(t,rx("\\(",STOP))||grab(t,rx("\\[")),saf=/safety/i.test(t);B.actor("d",{label:short(sk),full:sk,color:col(def),team:def,role:"sacker",x:los+dir*2,y:MID+6});
      B.move("d",.9,2.1,endX+dir*1.7,MID+1);B.move("qb",1.4,2.1,endX,MID);B.step("sack",2.1,{actor:"d"});B.mark(saf?"safety":"sack",2.1,3.4,endX,MID,saf?"Safety":"Sack");B.arrow("run",[[drop,MID],[endX,MID]]);
      return close(2.4,MID,saf?"safety":"sack",{caption:{title:saf?"Safety":"Sack",...base}})}
    if(/scrambles/.test(tl)&&!pm){B.step("scramble",1.4,{actor:"qb"});const ly=/right/.test(tl)?MID-dir*14:/left/.test(tl)?MID+dir*14:MID;B.move("qb",1.4,3.2,endX,ly);B.arrow("run",[[drop,MID],[endX,ly]]);
      const tk=grab(t,rx("\\("));if(tk)tackler(B,tk,col(def),def,3.2,dir);return close(3.3,ly,"scramble",{caption:{title:"Scramble",...base}})}
    if(!pm)return{ok:false,text:t};
    const lane=/left/i.test(pm[3])?MID+dir*(deep?18:13):/right/i.test(pm[3])?MID-dir*(deep?18:13):MID,inc=!!pm[1],intc=/intercepted/i.test(t),tdx=/touchdown/i.test(t);
    const recN=grab(t,rx(" (?:to|intended for) ")),yds=q.yds||0;
    let air=deep?clamp(Math.round(inc||intc?22:yds*.75),15,Math.max(15,intc?40:yds)):clamp(Math.round(inc||intc?6:yds*.5),Math.min(yds,0)-1,Math.max(1,Math.min(9,yds)));
    let cx=los+dir*air;const ip=intc?spot((t.match(/INTERCEPTED by .*? at ([A-Z]{2,3} \d+|50)/)||[])[1]):null;if(ip!=null)cx=ip;
    if(!inc&&!intc&&(endX-cx)*dir<0)cx=endX;cx=clamp(cx,-9,109);
    B.step("throw",1.5,{actor:"qb",depth:deep?"deep":"short",lane:pm[3].toLowerCase()});B.fly(1.5,1.5+(deep?1.3:.8),cx,lane,deep?9:4,1);B.arrow("throw",[[drop,MID],[cx,lane]]);const tc=1.5+(deep?1.3:.8);
    if(recN){B.actor("wr",{label:short(recN),full:recN,color:col(off),team:off,role:"receiver",x:los+dir*1,y:lane+(lane>MID?2:-2)});B.move("wr",.2,tc,cx,lane)}
    if(intc){const dn=grab(t,rx("INTERCEPTED by "));B.actor("d",{label:short(dn),full:dn,color:col(def),team:def,role:"interceptor",x:cx+dir*4,y:lane+(lane>MID?-4:4)});B.move("d",.6,tc,cx+dir*.4,lane+(lane>MID?-2.6:2.6));
      B.hold("d",tc);B.step("intercept",tc,{actor:"d"});B.mark("int",tc,tc+1.4,cx,lane,"Interception");B.step("return",tc+.1,{actor:"d"});B.move("d",tc+.1,tc+1.9,endX,clamp(lane+(hash(q.id)-.5)*10,2,51));
      if(B.has("wr"))B.move("wr",tc+.2,tc+1.9,endX-dir*2.2,clamp(lane+3,2,51));B.arrow("run",[[cx,lane],[endX,lane]]);return close(tc+2.1,null,"interception",{caption:{title:"Interception",...base}})}
    if(inc){const lx=cx-dir*1.5;B.fly(tc,tc+.4,lx,lane,.5,0);B.step("incomplete",tc+.3);B.mark("inc",tc+.3,tc+1.5,lx,lane,"Incomplete");return close(tc+1.4,MID,"incomplete",{caption:{title:"Incomplete pass",...base}})}
    if(B.has("wr"))B.hold("wr",tc);B.step("catch",tc,{actor:"wr"});
    const ey=clamp(lane+(MID-lane)*.3,1,52.3);if(B.has("wr")){B.step("run",tc+.1,{actor:"wr"});B.move("wr",tc+.1,tc+.1+clamp(Math.abs(endX-cx)*.06,.4,2),endX,ey);B.arrow("run",[[cx,lane],[endX,ey]])}
    const te=tc+.2+clamp(Math.abs(endX-cx)*.06,.4,2);if(tdx){B.step("touchdown",te);B.mark("touchdown",te,te+1.6,endX+dir*5,MID,"Touchdown")}
    else{const tk=grab(t,rx("\\("));if(tk&&B.has("wr"))tackler(B,tk,col(def),def,te,dir)}
    return close(te+.1,ey,tdx?"passTD":"pass",{caption:{title:tdx?"Touchdown pass":"Pass complete",...base}})}
  /* ---- runs (and fumbles on runs) ---- */
  const gap=t.match(/ (left end|right end|left tackle|right tackle|left guard|right guard|up the middle|middle|rushed|left|right) /i);
  if(gap||/rush/i.test(q.type)){const rb=grab(t,rx("^(?:\\(.*?\\) )?")),g=(gap?gap[1]:"middle").toLowerCase(),lane=MID+dir*({"left end":12,"left tackle":5,"left guard":2.5,"left":7,"up the middle":0,"middle":0,"right guard":-2.5,"right tackle":-5,"right end":-12,"right":-7,"rushed":0}[g]||0);
    const qx=los-dir*1;B.actor("qb0",{label:"",color:col(off),team:off,role:"snap",x:qx,y:MID});B.actor("rb",{label:short(rb),full:rb,color:col(off),team:off,role:"rusher",x:los-dir*6,y:MID-1.5});
    B.place(0,los,MID);B.step("snap",.2);B.fly(.2,.45,qx,MID,.4,1);B.hold("qb0",.45);B.move("rb",.3,.9,qx-dir*1.8,MID+1.6);B.step("handoff",.9,{actor:"rb"});B.hold("rb",.95);
    const fum=/fumbles/i.test(t),tdx=/touchdown/i.test(t);
    if(fum){const fx=spot((t.match(/FUMBLES.*?(?:touched |forced |)at ([A-Z]{2,3} \d+|50)/i)||[])[1])??spot((t.match(/ to ([A-Z]{2,3} \d+|50) for/)||[])[1])??los+dir*2;
      const rec=t.match(/recovered by ([A-Z]{2,3})-(.+?) at ([A-Z]{2,3} \d+|50)/i),rx_=rec?spot(rec[3]):fx,rTeam=rec?(rec[1]===T.homeAb?homeId:awayId):off;
      B.move("rb",.95,2.2,fx,lane);B.step("fumble",2.2,{actor:"rb"});B.fly(2.2,2.7,rx_,lane+3,1.5,0);B.mark("fumble",2.2,3.4,fx,lane,"Fumble");
      if(rec){const rn=rec[2],me=rTeam===off&&short(rn)===short(rb);if(!me){B.actor("rc",{label:short(rn),full:rn,color:col(rTeam),team:rTeam,role:"recoverer",x:rx_+dir*3,y:lane+6});B.move("rc",2.2,2.8,rx_,lane+3);B.hold("rc",2.8)}else{B.move("rb",2.3,2.8,rx_,lane+3);B.hold("rb",2.8)}
        B.step("recover",2.8,{team:rTeam});if(endX!==rx_){const k=me?"rb":"rc";B.move(k,2.9,3.6,endX,lane+3)}}
      B.arrow("run",[[los,lane],[fx,lane]]);return close(3.8,lane+3,"fumble",{recoveredBy:rTeam,caption:{title:rTeam===off?"Fumble, recovered by the offense":"Fumble, defense recovers",...base}})}
    const rt=.95+clamp(Math.abs(endX-los)*.07,.6,2.6);B.step("run",1,{actor:"rb",gap:g});B.move("rb",.95,rt,endX,lane);B.arrow("run",[[los-dir*3,MID],[los,lane],[endX,lane]]);
    if(tdx){B.step("touchdown",rt);B.mark("touchdown",rt,rt+1.6,endX+dir*5,MID,"Touchdown")}else{const tk=grab(t,rx("\\("));if(tk)tackler(B,tk,col(def),def,rt,dir)}
    return close(rt+.1,lane,tdx?"rushTD":"run",{caption:{title:tdx?"Rushing touchdown":"Run",...base}})}
  if(/two-point|turnover on downs/i.test(t+q.type)){B.place(0,endX,MID);B.step("caption",0);return finish(B,{kind:"caption",end:{ball:[endX,MID],yardLine:endX,yards:q.yds},cam:[{t:0,x:endX}],camW:60,caption:{title:q.type,...base}})}
  return{ok:false,text:t}}
/* where the ball is falling at time t (for the returner to meet it) */
function RP0(B,t){const A={};B.S.actors.forEach(a=>A[a.key]=a);const b=ballAt(B.S,A,t);return[b[0],b[1]]}
/* one named tackler meets the ball carrier at the end spot, a step short so they don't overlap */
function tackler(B,name,color,team,t,dir){const key=B.S.actors.find(a=>a.role==="receiver"||a.role==="rusher"||a.role==="returner"||a.role==="passer"&&B.S.kind==="scramble");const carrier=B.S.actors.slice().reverse().find(a=>["receiver","rusher","returner","passer","interceptor"].includes(a.role));if(!carrier)return;
  const p=at(carrier.path,t);B.actor("tk",{label:short(name.split(/[;,]/)[0]),color,team,role:"tackler",x:p[0]+dir*6,y:clamp(p[1]+5,1,52)});B.move("tk",t-.9,t,p[0]+dir*1.8,p[1]+.6);B.step("tackle",t,{actor:"tk"})}
R.nfl={script:nflScript,absSpot};

/* ---------- player: canvas renderer and controls (browser only) ---------- */
const GOLD="#c9a227",INK="#f2efe6";
function view(S,t){/* world window [x0,x1,y0,y1] */
  if(S.sport==="nfl"){const cam=S.cam||[{t:0,x:50}];let c=cam[0].x;for(let i=1;i<cam.length;i++){const a=cam[i-1],b=cam[i];if(t>=b.t)c=b.x;else if(t>=a.t){c=a.x+(b.x-a.x)*ease((t-a.t)/(b.t-a.t||1));break}}
    const w=S.wide?120:Math.max(40,Math.min(120,S.camW||60));let x0=clamp(c-w/2,-10,110-w);return[x0,x0+w,-1,54.3]}
  const ct=S.court||{type:"full"};if(ct.type==="half"&&ct.side==="R")return[44,95,-1,51,"R"];if(ct.type==="half"&&ct.side==="L")return[-1,50,-1,51,"L"];return[-1,95,-1,51]}
function fit(W,H,v){/* a half court is anchored at its baseline and fills the frame toward midcourt */
  if(v[4]){const k=H/(v[3]-v[2]),w=W/k;v=v[4]==="R"?[Math.max(-1,v[1]-w),v[1],v[2],v[3]]:[v[0],Math.min(95,v[0]+w),v[2],v[3]]}const sx=W/(v[1]-v[0]),sy=H/(v[3]-v[2]),k=Math.min(sx,sy),ox=(W-(v[1]-v[0])*k)/2-v[0]*k,oy=(H-(v[3]-v[2])*k)/2+v[3]*k;return{k,X:x=>ox+x*k,Y:y=>oy-y*k}}
function drawCourt(g,F){g.strokeStyle="rgba(201,162,39,.75)";g.lineWidth=Math.max(1,F.k*.18);const L=(x1,y1,x2,y2)=>{g.beginPath();g.moveTo(F.X(x1),F.Y(y1));g.lineTo(F.X(x2),F.Y(y2));g.stroke()};
  g.fillStyle="#120f08";g.fillRect(F.X(0),F.Y(50),94*F.k,50*F.k);g.strokeRect(F.X(0),F.Y(50),94*F.k,50*F.k);L(47,0,47,50);g.beginPath();g.arc(F.X(47),F.Y(25),6*F.k,0,7);g.stroke();
  for(const [bx,d] of [[5.25,1],[88.75,-1]]){g.fillStyle="rgba(201,162,39,.09)";const px=d>0?0:94-19;g.fillRect(F.X(px),F.Y(33),19*F.k,16*F.k);g.strokeRect(F.X(px),F.Y(33),19*F.k,16*F.k);
    g.beginPath();g.arc(F.X(d>0?19:75),F.Y(25),6*F.k,0,7);g.stroke();/* three point line: straight in the corners (22 ft out), then a 23.75 ft arc */
    const a0=Math.atan2(22,Math.sqrt(23.75*23.75-22*22)),cx=bx+d*Math.sqrt(23.75*23.75-22*22);L(d>0?0:94,3,cx,3);L(d>0?0:94,47,cx,47);
    g.beginPath();if(d>0)g.arc(F.X(bx),F.Y(25),23.75*F.k,-a0,a0);else g.arc(F.X(bx),F.Y(25),23.75*F.k,Math.PI-a0,Math.PI+a0);g.stroke();
    g.strokeStyle="rgba(242,239,230,.9)";L(bx-d*1.25,22,bx-d*1.25,28);g.beginPath();g.arc(F.X(bx),F.Y(25),.75*F.k,0,7);g.stroke();g.strokeStyle="rgba(201,162,39,.75)"}}
function drawField(g,F,S){const T=S.teams||{},yl=x=>F.X(x);g.fillStyle="#0c1209";g.fillRect(yl(-10),F.Y(53.3),120*F.k,53.3*F.k);
  g.fillStyle=(T.homeColor||"#333")+"aa";g.fillRect(yl(-10),F.Y(53.3),10*F.k,53.3*F.k);g.fillStyle=(T.awayColor||"#555")+"aa";g.fillRect(yl(100),F.Y(53.3),10*F.k,53.3*F.k);
  g.fillStyle="rgba(255,255,255,.9)";g.font=`700 ${Math.max(9,F.k*3.2)}px Archivo,system-ui`;g.textAlign="center";g.textBaseline="middle";
  g.save();g.translate(yl(-5),F.Y(26.65));g.rotate(-Math.PI/2);g.fillText(T.homeAb||"",0,0);g.restore();g.save();g.translate(yl(105),F.Y(26.65));g.rotate(Math.PI/2);g.fillText(T.awayAb||"",0,0);g.restore();
  g.strokeStyle="rgba(242,239,230,.55)";g.lineWidth=Math.max(1,F.k*.15);for(let x=0;x<=100;x+=5){g.beginPath();g.moveTo(yl(x),F.Y(0));g.lineTo(yl(x),F.Y(53.3));g.stroke()}
  g.strokeRect(yl(-10),F.Y(53.3),120*F.k,53.3*F.k);for(let x=1;x<100;x++){if(x%5===0)continue;for(const y of [1,23.6,29.7,52.3]){g.beginPath();g.moveTo(yl(x),F.Y(y-.5));g.lineTo(yl(x),F.Y(y+.5));g.stroke()}}
  g.fillStyle="rgba(242,239,230,.75)";g.font=`700 ${Math.max(8,F.k*2.2)}px Archivo,system-ui`;for(let x=10;x<100;x+=10){const n=x<=50?x:100-x;g.fillText(String(n),yl(x),F.Y(8));g.fillText(String(n),yl(x),F.Y(45.3))}
  for(const gx of [-10,110]){g.strokeStyle=GOLD;g.lineWidth=Math.max(2,F.k*.4);g.beginPath();g.moveTo(yl(gx),F.Y(23.6));g.lineTo(yl(gx),F.Y(29.7));g.stroke()}
  if(S.los!=null){g.strokeStyle="#3d7bff";g.lineWidth=Math.max(2,F.k*.3);g.beginPath();g.moveTo(yl(S.los),F.Y(0));g.lineTo(yl(S.los),F.Y(53.3));g.stroke()}
  if(S.firstDown!=null&&S.firstDown>0&&S.firstDown<100){g.strokeStyle=GOLD;g.lineWidth=Math.max(2,F.k*.3);g.beginPath();g.moveTo(yl(S.firstDown),F.Y(0));g.lineTo(yl(S.firstDown),F.Y(53.3));g.stroke()}}
function drawFrame(g,W,H,S,t,o){o=o||{};const pr=o.dpr||1;g.setTransform(pr,0,0,pr,0,0);g.clearRect(0,0,W,H);g.fillStyle="#060606";g.fillRect(0,0,W,H);const F=fit(W,H-(o.reserve||0),view(S,t));
  if(S.sport==="nba")drawCourt(g,F);else drawField(g,F,S);
  if(o.arrows)S.arrows.forEach(a=>{g.strokeStyle=a.type==="shot"||a.type==="kick"||a.type==="throw"?GOLD:"rgba(242,239,230,.8)";g.setLineDash([F.k*.8,F.k*.6]);g.lineWidth=Math.max(1.5,F.k*.25);g.beginPath();a.pts.forEach((p,i)=>i?g.lineTo(F.X(p[0]),F.Y(p[1])):g.moveTo(F.X(p[0]),F.Y(p[1])));g.stroke();g.setLineDash([]);
    const n=a.pts.length,p=a.pts[n-1],q=a.pts[n-2],an=Math.atan2(F.Y(p[1])-F.Y(q[1]),F.X(p[0])-F.X(q[0])),h=Math.max(6,F.k*1.2);g.fillStyle=g.strokeStyle;g.beginPath();g.moveTo(F.X(p[0]),F.Y(p[1]));g.lineTo(F.X(p[0])-h*Math.cos(an-.4),F.Y(p[1])-h*Math.sin(an-.4));g.lineTo(F.X(p[0])-h*Math.cos(an+.4),F.Y(p[1])-h*Math.sin(an+.4));g.fill()});
  const rr=Math.max(5,F.k*(S.sport==="nba"?1.3:1.1));g.font=`700 ${Math.max(9,Math.min(12,rr*1.1))}px Archivo,system-ui`;g.textAlign="center";g.textBaseline="top";
  /* the rest of both teams (squads.js), smaller and unlabeled */
  if(root.Squads&&!o.noSquads)root.Squads.at(S,t).forEach(p=>{g.fillStyle=p.color||GOLD;g.globalAlpha=.8;g.beginPath();g.arc(F.X(p.x),F.Y(p.y),rr*.62,0,7);g.fill();g.globalAlpha=1;g.strokeStyle="rgba(0,0,0,.6)";g.lineWidth=1;g.stroke()});
  const P0=S.actors.map(a=>at(a.path,t));
  S.actors.forEach((a,i)=>{const p=P0[i];g.fillStyle=a.color||GOLD;g.strokeStyle="#000";g.lineWidth=2;g.beginPath();g.arc(F.X(p[0]),F.Y(p[1]),rr,0,7);g.fill();g.stroke();
    /* a label goes above its dot when another player is just below it */
    const below=P0.some((q,j)=>j!==i&&Math.abs(F.X(q[0])-F.X(p[0]))<rr*7&&F.Y(q[1])-F.Y(p[1])>=0&&F.Y(q[1])-F.Y(p[1])<rr*5)||F.Y(p[1])+rr+16>H-(o.reserve||0);
    g.fillStyle=INK;g.textBaseline=below?"bottom":"top";g.fillText(a.label||"",F.X(p[0]),below?F.Y(p[1])-rr-2:F.Y(p[1])+rr+2)});g.textBaseline="top";
  const A={};S.actors.forEach(a=>A[a.key]=a);const b=ballAt(S,A,t),sz=Math.max(3,rr*.55)*(1+b[2]/(S.sport==="nba"?30:25));
  g.fillStyle="rgba(0,0,0,.45)";g.beginPath();g.ellipse(F.X(b[0]),F.Y(b[1]),sz,sz*.5,0,0,7);g.fill();
  g.fillStyle=S.sport==="nba"?"#e87a1e":"#8a4b1f";g.beginPath();if(S.sport==="nba")g.arc(F.X(b[0]),F.Y(b[1])-b[2]*F.k*.35,sz,0,7);else g.ellipse(F.X(b[0]),F.Y(b[1])-b[2]*F.k*.35,sz*1.3,sz*.85,0,0,7);g.fill();
  S.marks.forEach(m=>{if(t<m.t0||t>m.t1)return;const u=(t-m.t0)/(m.t1-m.t0||1);g.globalAlpha=1-u*.8;g.fillStyle=m.type==="make"||m.type==="touchdown"||m.type==="good"?GOLD:m.type==="flag"?"#f5d90a":INK;
    g.font=`900 ${Math.max(12,F.k*(S.sport==="nba"?2.2:3))}px Archivo,system-ui`;g.textBaseline="bottom";g.fillText(m.label||"",F.X(m.x),F.Y(m.y)-rr*2-u*10);g.globalAlpha=1});
  /* screen points the scorebug must not cover: the named players (dot and label) and the ball */
  return{pts:P0.map(p=>[F.X(p[0]),F.Y(p[1])+rr+(F.Y(p[1])+rr+16>H-(o.reserve||0)?0:14)]).concat([[F.X(b[0]),F.Y(b[1])+sz*.5]])}}
const RM=()=>typeof matchMedia==="function"&&matchMedia("(prefers-reduced-motion: reduce)").matches;
const esc=s=>String(s==null?"":s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
/* Replay.player(host): a canvas, controls and a caption. load(script) plays one; queue(script) waits its turn;
   list(items, onPick) fills "Previous plays"; stop() cancels timers; destroy() removes everything. */
/* replay settings (Settings > Replays): style "cartoon" (cartoon.js, side view) or "top" (the top-down view above), speed */
const RPSET={get(){try{return Object.assign({style:"cartoon",speed:1,ticker:true},JSON.parse(localStorage.getItem("sl_rpset"))||{})}catch(e){return{style:"cartoon",speed:1,ticker:true}}},set(o){try{localStorage.setItem("sl_rpset",JSON.stringify(Object.assign(this.get(),o)))}catch(e){}}};
R.settings=RPSET;
/* the moment a reduced-motion still shows in the middle: the play's main action */
const KEY_STEP=new Set(["shoot","free throw","block","steal","throw","kick","catch","intercept","sack","fumble","penalty","handoff","jump","turnover","foul"]);
const keyMoment=S=>{const k=S.steps.find(s=>KEY_STEP.has(s.type));return k?k.t:S.dur/2};
R.keyMoment=keyMoment;
function player(host,opts){opts=opts||{};const el=document.createElement("div");el.className="rp";
  const set0=RPSET.get();let style=set0.style==="top"?"top":"cartoon";
  el.innerHTML=`<button class="rp-latest" data-rp="latest" hidden><span class="rp-l-h"><i></i>Latest play<em class="rp-l-w"></em></span><span class="rp-l-t"></span><span class="rp-l-go">▶ Watch</span></button><div class="rp-stage"><canvas class="rp-cv"></canvas><div class="rp-stills"></div><div class="rp-empty">Tap a play to replay it.</div></div>
    <div class="rp-ctl"><button data-rp="again" aria-label="Replay">Replay</button><button data-rp="play" aria-label="Play or pause">Pause</button><button data-rp="speed" aria-label="Speed">1x</button><button data-rp="style" aria-label="Replay style">${style==="top"?"Cartoon":"Top view"}</button><button data-rp="faces" aria-label="Edit faces">Faces</button></div><div class="rp-faces"></div>
    <div class="rp-tick" hidden><div class="rp-tick-in"></div></div><div class="rp-cap"></div><div class="rp-note">Illustrated replay from ESPN play-by-play. Spots are approximate.</div>${opts.list===false?"":`<details class="rp-prev"><summary>Previous plays</summary><ul class="rp-list"></ul></details>`}`;
  host.appendChild(el);const cv=el.querySelector("canvas"),g=cv.getContext&&cv.getContext("2d"),cap=el.querySelector(".rp-cap");
  let S=null,t=0,speed=set0.speed===.5?.5:1,playing=false,raf=null,lastTs=null,Q=[],items=[],onPick=null,dead=false;
  /* slow phones: frame time over 40 ms for a second drops the crowd, trails and shading, then falls back to the top view */
  const perf={win:[],slowSince:null,level:0};
  const size=()=>{const w=el.querySelector(".rp-stage").clientWidth||320,h=Math.round(w*9/16),dpr=Math.min(3,(typeof devicePixelRatio!=="undefined"&&devicePixelRatio)||1);cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr);cv.style.width=w+"px";cv.style.height=h+"px";return dpr};
  let dpr=size();
  /* the stage can change width after it's built (a sheet sliding in, rotation): keep the canvas filling it */
  if(typeof ResizeObserver==="function"){let lastW=0;const ro=new ResizeObserver(()=>{const w=el.querySelector(".rp-stage").clientWidth;if(!w||Math.abs(w-lastW)<1)return;lastW=w;dpr=size();if(S&&!playing)draw(t>=(S.dur||0))});ro.observe(el.querySelector(".rp-stage"))}
  const cartoon=()=>style==="cartoon"&&perf.level<2&&!!root.Cartoon&&S&&(S.sport==="nba"||S.sport==="nfl");
  let tags=[];
  /* the broadcast scorebug (scorebug.js) sits over the bottom of the replay; the scene is framed above it. If a named player
     or the ball still reaches it, the bar turns see-through. */
  const SBo=()=>root.Scorebug&&S&&S.bug?root.Scorebug:null;
  const paint=(gg,W,H,tt,arrows)=>{const B=SBo(),res=B?B.barH(H)+Math.round(B.barH(H)*.12)+2:0;let pts=[];
    if(cartoon()){try{const r=root.Cartoon.drawFrame(gg,W,H,S,tt,{dpr,quality:perf.level,reserve:res});if(gg===g)tags=root.Cartoon.lastTags||[];pts=r&&r.pts||[]}catch(e){perf.level=2}}
    if(!cartoon()){if(gg===g)tags=[];const r=drawFrame(gg,W,H,S,tt,{arrows,dpr,reserve:res});pts=r&&r.pts||[]}
    if(B){const top=H-res;const cover=pts.some(p=>p[1]>top);const info=B.draw(gg,W,H,S.bug,tt,S,{rm:RM(),alpha:cover?.55:1});if(gg===g)lastBar={t:tt,cover,banner:info&&info.banner,rect:info&&info.rect,pts}}};
  let lastBar=null;
  /* tapping a player's name tag opens the face editor for him */
  cv.addEventListener("click",e=>{if(!tags.length||!root.Cartoon)return;const r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
    const hit=tags.find(tg=>x>=tg.rect[0]-6&&x<=tg.rect[0]+tg.rect[2]+6&&y>=tg.rect[1]-6&&y<=tg.rect[1]+tg.rect[3]+6);if(hit){playing=false;btn("play","Play");root.Cartoon.openEditor(hit.key,hit.label,hit.sport)}});
  const draw=(arrows)=>{if(!S||!g)return;try{paint(g,cv.width/dpr,cv.height/dpr,t,arrows)}catch(e){}};
  const measure=ms=>{const now=Date.now();perf.win.push([now,ms]);while(perf.win.length&&now-perf.win[0][0]>1000)perf.win.shift();const avg=perf.win.reduce((a,x)=>a+x[1],0)/perf.win.length;
    if(perf.win.length>=8&&avg>40){if(perf.slowSince==null)perf.slowSince=now;else if(now-perf.slowSince>=1000&&perf.level<2){perf.level++;perf.slowSince=null;perf.win=[];if(root.Cartoon&&perf.level===1)root.Cartoon.quality.level=1}}else perf.slowSince=null};
  /* reduced motion: three stills (start, the main action, the result) instead of an animation */
  const stills=()=>{const box=el.querySelector(".rp-stills");cv.style.display="none";box.innerHTML="";const w=el.querySelector(".rp-stage").clientWidth||320,h=Math.round(w*9/16);
    [[0,"Start"],[keyMoment(S),"Key moment"],[S.dur,"Result"]].forEach(([tt,lbl])=>{const c=document.createElement("canvas");c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);c.style.width=w+"px";c.style.height=h+"px";c.className="rp-still";c.setAttribute("aria-label",lbl);box.appendChild(c);
      const gg=c.getContext&&c.getContext("2d");if(gg)try{paint(gg,w,h,tt,tt===S.dur)}catch(e){}})};
  const onScreen=()=>{if(!el.isConnected)return false;const r=el.getBoundingClientRect?el.getBoundingClientRect():null;if(!r||(!r.width&&!r.height))return true;const H=(typeof innerHeight!=="undefined"&&innerHeight)||800;return r.bottom>0&&r.top<H};
  /* the play's text under the replay (the old title and score line live in the scorebug now) */
  const caption=()=>{if(!S)return;const c=S.caption||{};cap.innerHTML=S.bug&&root.Scorebug?esc(c.text||""):`<b>${esc(c.title||"")}</b> ${esc(c.text||"")}<span>${esc([c.dd,c.score].filter(Boolean).join(" · "))}</span>`};
  const btn=(k,v)=>{const b=el.querySelector(`[data-rp="${k}"]`);if(b)b.textContent=v};
  const tick=ts=>{raf=null;if(dead||!playing)return;if(typeof document!=="undefined"&&document.hidden){lastTs=null;raf=requestAnimationFrame(tick);return}
    /* off screen: hold the replay where it is until it scrolls back into view */
    if(!onScreen()){lastTs=null;raf=requestAnimationFrame(tick);return}
    if(lastTs!=null)t+=Math.min(.1,(ts-lastTs)/1000)*speed;lastTs=ts;if(t>=S.dur){t=S.dur;draw(false);playing=false;btn("play","Play");caption();if(Q.length){const n=Q.shift();setTimeout(()=>!dead&&load(n),700)}return}
    const a0=Date.now();draw(false);measure(Date.now()-a0);raf=requestAnimationFrame(tick)};
  function load(script,o){if(dead||!script)return;o=o||{};S=script;t=0;lastTs=null;el.querySelector(".rp-empty").style.display="none";cap.innerHTML="";cv.style.display="";el.querySelector(".rp-stills").innerHTML="";el.querySelector(".rp-faces").innerHTML="";
    if(!script.ok){cap.innerHTML=`<b>Play</b> ${esc(script.text||"")}`;playing=false;if(g){g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,cv.width,cv.height)}return}
    if(RM()){t=S.dur;stills();caption();playing=false;btn("play","Play");return}
    if(o.still){t=S.dur;draw(true);caption();playing=false;btn("play","Play");return}
    playing=o.autoplay!==false;btn("play",playing?"Pause":"Play");draw(false);if(playing&&typeof requestAnimationFrame==="function"&&!raf)raf=requestAnimationFrame(tick)}
  function queue(script){if(playing)Q.push(script);else load(script)}
  function stop(){playing=false;Q=[];if(raf&&typeof cancelAnimationFrame==="function")cancelAnimationFrame(raf);raf=null}
  el.addEventListener("click",e=>{const b=e.target.closest("[data-rp]");if(b&&b.dataset.rp==="latest"){if(onLatest){Q=[];onLatest()}return}if(b&&S){const k=b.dataset.rp;if(k==="again"){Q=[];load(S)}else if(k==="style"){style=style==="top"?"cartoon":"top";if(style==="cartoon")perf.level=0;btn("style",style==="top"?"Cartoon":"Top view");if(RM())stills();else draw(t>=S.dur)}
      else if(k==="faces"){const box=el.querySelector(".rp-faces");if(box.innerHTML){box.innerHTML="";return}const C=root.Cartoon;if(!C)return;
        box.innerHTML=S.actors&&S.actors.length?S.actors.map(a=>`<button class="act-b" data-faceedit="${esc(C.faceKeyOf(S,a))}|${esc(a.label||"Player")}|${esc(S.sport)}">Edit face: ${esc(a.label||"Player")}</button>`).join(""):`<span class="hint">No players in this play.</span>`}else if(k==="play"){if(!S.ok)return;if(t>=S.dur)t=0;playing=!playing;btn("play",playing?"Pause":"Play");lastTs=null;if(playing&&!raf)raf=requestAnimationFrame(tick)}else if(k==="speed"){speed=speed===1?.5:1;btn("speed",speed===1?"1x":"0.5x")}return}
    const li=e.target.closest("[data-rpi]");if(li&&onPick){Q=[];onPick(items[+li.dataset.rpi],+li.dataset.rpi)}});
  /* the ticker: the day's other games from the scoreboard the app already has; tapping one opens its replays; it pauses
     while a finger is on the replay */
  let tickTap=null;function ticker(T,cb){const box=el.querySelector(".rp-tick"),inn=box.querySelector(".rp-tick-in");tickTap=cb||null;const on=RPSET.get().ticker!==false&&T&&T.length;box.hidden=!on;if(!on){inn.innerHTML="";return}
    const one=T.map(x=>`<button class="rp-tk${x.live?" live":""}" data-rptk="${esc(x.id)}">${x.live?"<i></i>":""}${esc(x.text)}</button>`).join("");const html=one+one;if(inn._h!==html){inn.innerHTML=html;inn._h=html;inn.style.animationDuration=Math.max(12,T.length*6)+"s"}}
  el.querySelector(".rp-tick").addEventListener("click",e=>{const b=e.target.closest("[data-rptk]");if(b&&tickTap){e.stopPropagation();tickTap(b.dataset.rptk)}});
  const stage=el.querySelector(".rp-stage");let tUp=null;const hold=()=>{clearTimeout(tUp);el.classList.add("rp-touch")},letGo=()=>{clearTimeout(tUp);tUp=setTimeout(()=>el.classList.remove("rp-touch"),1200)};
  ["touchstart","pointerdown"].forEach(k=>stage.addEventListener(k,hold,{passive:true}));["touchend","touchcancel","pointerup","pointerleave"].forEach(k=>stage.addEventListener(k,letGo,{passive:true}));
  /* the latest play, big and tappable above the replay; it pulses when a new play comes in */
  let onLatest=null,latestId=null;function latest(x,cb){const b=el.querySelector(".rp-latest");onLatest=cb||null;if(!x){b.hidden=true;return}b.hidden=false;
    b.querySelector(".rp-l-w").textContent=x.when?" · "+x.when:"";b.querySelector(".rp-l-t").textContent=x.text||"";if(latestId!=null&&latestId!==x.id){b.classList.remove("new");void b.offsetWidth;b.classList.add("new")}latestId=x.id}
  function list(L,cb){items=L||[];onPick=cb;const ul=el.querySelector(".rp-list");if(ul)ul.innerHTML=items.map((x,i)=>`<li data-rpi="${i}"><span>${esc(x.when||"")}</span>${esc(x.text||"")}</li>`).join("")}
  if(speed!==1)btn("speed","0.5x");
  /* a saved face edit redraws the still frame right away */
  if(typeof document!=="undefined")document.addEventListener("sl-faces",()=>{if(!dead&&S&&!playing){if(RM())stills();else draw(t>=S.dur)}});
  return{el,load,queue,stop,list,ticker,latest,get bar(){return lastBar},get playing(){return playing},get script(){return S},get time(){return t},get style(){return style},get perf(){return perf},resize(){dpr=size();draw(!playing&&t>=(S&&S.dur||0))},destroy(){stop();dead=true;el.remove()}}}
R.player=player;R.drawFrame=drawFrame;R.view=view;
/* ---------- live games: one player per game, kept across re-renders ----------
   Replay.attach(slot, key, {sport, ctx, plays, live}) puts that game's player in the slot (moving it, not rebuilding it, so
   an animation survives the app's refreshes), fills "Previous plays", and queues plays it hasn't seen yet. New plays
   auto-play only while the slot is on screen, the tab is visible and the game is live; otherwise they wait in the list.
   plays: newest first, in ESPN's shape (or live.js's). Replay.play(key, playId) replays one (the Recent plays rows).
   Replay.stopAll(sport) stops every timer for that sport (leaving the view, switching sport, game over). */
const LIVE={};
function scriptFor(sport,plays,i,ctx){const p=plays[i];if(!p)return null;const S=sport==="nba"?nbaScript(p,{...ctx,next:plays[i-1]||null,prev:plays[i+1]||null}):nflScript(p,{...ctx,driveTeam:p.driveTeam||ctx.driveTeam});
  /* the scorebug's numbers for this play (live plays come newest first; the bar reads them oldest first) */
  if(S&&root.Scorebug)try{const chron=plays.slice().reverse();S.bug=root.Scorebug.state(sport,chron,plays.length-1-i,ctx)}catch(e){}
  return S}
function onScreen(el){if(!el||!el.isConnected)return false;if(typeof document!=="undefined"&&document.hidden)return false;const r=el.getBoundingClientRect?el.getBoundingClientRect():null;if(!r)return true;
  const H=(typeof innerHeight!=="undefined"&&innerHeight)||800;return r.bottom>0&&r.top<H&&(r.width>0||r.height>0)}
function attach(slot,key,o){if(!slot)return null;let L=LIVE[key];
  if(!L){L=LIVE[key]={key,sport:o.sport,seen:new Set(),first:true,p:player(slot,{})};}
  else if(L.p.el.parentNode!==slot){slot.appendChild(L.p.el);try{L.p.resize()}catch(e){}}
  L.sport=o.sport;L.ctx=o.ctx||{};L.plays=(o.plays||[]).filter(Boolean);
  if(o.ticker)try{L.p.ticker(o.ticker,o.onTicker)}catch(e){}
  const label=p=>{const q=o.sport==="nba"?normN(p):normF(p,L.ctx);return{when:`${o.sport==="nba"?"Q":"Q"}${q.period||""} ${q.clock||""}`.trim(),text:q.text}};
  L.p.list(L.plays.slice(0,25).map((p,i)=>({...label(p),i})),(it)=>{const s=scriptFor(L.sport,L.plays,it.i,L.ctx);if(s)L.p.load(s)});
  /* new plays since last time, oldest first */
  const fresh=[];for(let i=L.plays.length-1;i>=0;i--){const id=String(L.plays[i].id||i);if(!L.seen.has(id)){L.seen.add(id);if(!L.first)fresh.push(i)}}
  const li=firstBuildable(L),lp=L.plays[li];
  if(lp)L.p.latest({...label(lp),id:String(lp.id||li)},()=>{const i=firstBuildable(L),s=scriptFor(L.sport,L.plays,i,L.ctx);if(s){L.p.load(s);if(slot.scrollIntoView)try{slot.scrollIntoView({block:"nearest",behavior:"smooth"})}catch(e){}}});
  /* first time a game's replay appears, or each time its game opens: play the most recent play right away */
  if(L.first||o.open){const wasFirst=L.first;L.first=false;if(L.plays.length&&(o.open||!L.p.script)){const s=scriptFor(L.sport,L.plays,li,L.ctx);if(s)L.p.load(s,{autoplay:true})}if(!wasFirst)return L.p}
  else if(o.live!==false&&onScreen(slot))fresh.forEach(i=>{const s=scriptFor(L.sport,L.plays,i,L.ctx);if(s&&s.ok&&s.kind!=="caption")L.p.queue(s)});
  return L.p}
function firstBuildable(L){for(let i=0;i<Math.min(L.plays.length,12);i++){const s=scriptFor(L.sport,L.plays,i,L.ctx);if(s&&s.ok&&s.kind!=="caption")return i}return 0}
function playId(key,id){const L=LIVE[key];if(!L)return false;const i=L.plays.findIndex(p=>String(p.id)===String(id));if(i<0)return false;const s=scriptFor(L.sport,L.plays,i,L.ctx);if(s){L.p.load(s);return true}return false}
function stopAll(sport){Object.values(LIVE).forEach(L=>{if(!sport||L.sport===sport)L.p.stop()})}
function stopKey(key){const L=LIVE[key];if(L)L.p.stop()}
/* ---------- Replay Preview: real recorded plays (data/replay-samples), the same code as live games ---------- */
const SAMPLES={};
/* one retry: a fetch can fail while the service worker is swapping in an update */
async function loadSamples(sport,base){if(SAMPLES[sport])return SAMPLES[sport];const get=async()=>{const r=await fetch((base||"")+`data/replay-samples/${sport}.json`);if(!r.ok)throw new Error("samples "+r.status);return r.json()};
  let D;try{D=await get()}catch(e){await new Promise(r=>setTimeout(r,600));D=await get()}return SAMPLES[sport]=D}
/* every sample play into a script, through nbaScript / nflScript like a live play */
function sampleScripts(D){const ctx={teams:D.teams,roster:D.roster||{}};return D.plays.map(x=>{const S=D.sport==="nba"?nbaScript(x.play,{...ctx,next:x.next||null}):nflScript(x.play,{...ctx,driveTeam:x.driveTeam});
  /* the recorded game's real score, clock and situation at this play (scripts/build-replay-samples.mjs) */
  if(S&&x.bug)S.bug=x.bug;return{group:x.group,text:x.play.text,s:S}})}
function preview(host,sport,o){o=o||{};host.innerHTML=`<div class="seg bview rpv-tabs"><button data-rpvt="plays" class="on">Sample plays</button><button data-rpvt="gallery">Character gallery</button></div><div class="rpv"><div class="seg bview rpv-sp"><button data-rpvs="nba" class="${sport==="nba"?"on":""}">NBA</button><button data-rpvs="nfl" class="${sport==="nfl"?"on":""}">NFL</button></div>
    <p class="hint rpv-note">Loading sample plays…</p><div class="rpv-pl"></div><button class="addbtn rpv-all" data-rpvall="1">Play all</button><div class="rpv-list"></div></div><div class="rpv-gal" style="display:none"></div>`;
  let GAL=null;
  let P=null,L=[];const note=host.querySelector(".rpv-note"),list=host.querySelector(".rpv-list");
  let tok=0;/* only the latest NBA/NFL tap may write the note, the list and the player */
  const go=async sp=>{const my=++tok;sport=sp;host.querySelectorAll("[data-rpvs]").forEach(b=>b.classList.toggle("on",b.dataset.rpvs===sp));if(P)P.destroy();P=player(host.querySelector(".rpv-pl"),{list:false});
    let D;try{D=await loadSamples(sp,o.base)}catch(e){if(my!==tok)return;note.textContent="Couldn't load the sample plays. Connect once so they're saved for offline use.";list.innerHTML="";return}
    if(my!==tok)return;if(o.ticker)try{P.ticker(o.ticker(sp)||[],o.onTicker)}catch(e){}L=sampleScripts(D);note.textContent=`Preview using plays from ${D.label}. Live games replay each play as it happens.`;
    const groups=[...new Set(L.map(x=>x.group))];list.innerHTML=groups.map(g=>`<div class="rpv-g"><b>${esc(g)}</b>${L.map((x,i)=>x.group===g?`<button class="rpv-i" data-rpvi="${i}">${esc(x.text)}</button>`:"").join("")}</div>`).join("");
    P.load(L[0].s)};
  host.addEventListener("click",e=>{const tb=e.target.closest("[data-rpvt]");if(tb){const gal=tb.dataset.rpvt==="gallery";host.querySelectorAll("[data-rpvt]").forEach(b=>b.classList.toggle("on",b===tb));
      host.querySelector(".rpv").style.display=gal?"none":"";const gh=host.querySelector(".rpv-gal");gh.style.display=gal?"":"none";if(P)P.stop();
      if(gal&&root.Cartoon&&!GAL)GAL=root.Cartoon.gallery(gh);if(!gal&&GAL){GAL.stop();GAL=null;gh.innerHTML=""}return}
    const s=e.target.closest("[data-rpvs]");if(s){go(s.dataset.rpvs);return}const i=e.target.closest("[data-rpvi]");if(i&&P){P.stop();P.load(L[+i.dataset.rpvi].s);return}
    if(e.target.closest("[data-rpvall]")&&P){P.stop();L.forEach((x,k)=>k?P.queue(x.s):P.load(x.s))}});
  const ready=go(sport);return{ready,get player(){return P},get scripts(){return L},get gallery(){return GAL},destroy(){if(P)P.destroy();if(GAL)GAL.stop();host.innerHTML=""}}}
R.preview=preview;R.loadSamples=loadSamples;R.sampleScripts=sampleScripts;
R.attach=attach;R.play=playId;R.stopAll=stopAll;R.stop=stopKey;R.scriptFor=scriptFor;R._live=LIVE;
if(typeof document!=="undefined")document.addEventListener("visibilitychange",()=>{if(document.hidden)stopAll()});

R._={builder,finish,at,last,hash,clamp,hyp};
root.Replay=Object.assign(root.Replay||{},R);if(typeof module!=="undefined")module.exports=root.Replay})(typeof window!=="undefined"?window:globalThis);
