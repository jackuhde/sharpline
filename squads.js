/* Sharpline full teams on the field (Dec 14 2026): the unnamed players around a replay's named ones.
   NFL: 11 on 11 at the snap in a formation that fits the play (shotgun or under center, 3 or 4 wide, short yardage),
   a defense that fits the down and distance (base, nickel, goal line), and the right units on kicks (kickoff and punt
   coverage lanes, field goal block with holder and long snapper). NBA: all 10 players in a half-court set.
   Render only: the script (replay.js) and its named players are untouched. Squads.build(S) simulates every background
   player once at 30 steps a second (linemen engage, receivers run routes, defenders drop or rush, everyone pursues the
   ball carrier at an angle but stops short so the named tackler makes the tackle) and caches it on the script.
   Squads.at(S, t) gives their positions and motion at time t. */
(function(root){
const Q={};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),hyp=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const hash=s=>{let h=2166136261;for(const c of String(s))h=Math.imul(h^c.charCodeAt(0),16777619);h^=h>>>13;h=Math.imul(h,0x5bd1e995);return((h^h>>>15)>>>0)/4294967295};
const MID=26.65,DT=1/30;
const RP=()=>root.Replay;
const at=(a,t)=>RP().actorAt(a,t);
/* who holds the ball at t (actor key), else null */
function holder(S,t){let h=null;for(const e of S.ball){if(e.t0>t)break;h=e.k==="hold"?e.key:null}return h}
const stepT=(S,types)=>{const s=S.steps.find(x=>types.includes(x.type));return s?s.t:null};

/* ---------- NFL ---------- */
const SPEED={OL:4.2,DL:5.2,LB:6.4,CB:7.6,S:7.2,WR:8,TE:6.4,RB:7.2,QB:6,K:6,H:4,LS:4.5,ST:7.6};
function nflSetup(S){const T=S.teams||{},home=String(T.homeId||""),away=String(T.awayId||""),cap=S.caption||{},txt=String(cap.text||""),tl=txt.toLowerCase();
  const named=S.actors.filter(a=>a.team);const colOf=id=>String(id)===home?(T.homeColor||"#c9a227"):(T.awayColor||"#e8e8e8");
  const kind=S.kind||"";const P=[];const add=(team,role,x,y,o)=>P.push({team:String(team),color:colOf(team),role,x,y,...(o||{})});
  const has=(team,roles)=>named.filter(a=>String(a.team)===String(team)&&roles.includes(a.role)).length;
  if(kind==="kickoff"){const k=S.actors.find(a=>a.role==="kicker"),kT=String(k?k.team:S.offense),rT=kT===home?away:home,kd=kT===home?1:-1,kx=k?k.path[0].x+kd*5:S.los;
    for(let i=0;i<10;i++){const y=4+i*(45.3/9)+(i>=5?2:0)-(i>=5?0:0);add(kT,"ST",kx-kd*1.2,clamp(y,3,50.3),{lane:y})}
    const ret=S.actors.find(a=>a.role==="returner");const deep=ret?ret.path[0].x:kx+kd*60;const n=10-(ret?0:-0);
    [[12,8],[12,18.5],[12,26.6],[12,35],[12,45],[22,14],[22,26.6],[22,39],[33,20],[33,33]].slice(0,ret?9:10).forEach(([d,y],i)=>add(rT,"KR",kx+kd*d,y));
    if(!ret)add(rT,"KR",clamp(deep,-8,108),MID);return{P,kick:stepT(S,["kick"])||.5,mode:"kickoff",kT,rT,kd}}
  const off=String(S.offense||""),def=off===home?away:home,dir=S.dir||1,los=S.los!=null?S.los:50;
  if(kind==="punt"){/* punt: line of 7 with the long snapper at center, two wings, two gunners split wide, a personal protector */
    [-3.2,-1.6,0,1.6,3.2,-4.8,4.8].forEach((y,i)=>add(off,i===2?"LS":"OL",los-dir*.9,MID+y));[4.5,48.8].forEach(y=>add(off,"G",los-dir*.9,y));add(off,"PP",los-dir*5,MID+1.2);
    const ret=has(def,["returner"]);[-4,-2,0,2,4,-6,6].forEach(y=>add(def,"PR",los+dir*1.3,MID+y));[6.5,46.8].forEach(y=>add(def,"J",los+dir*1.5,y));if(!ret)add(def,"KR",los+dir*42,MID);add(def,"KR",los+dir*30,MID+8);
    return{P,mode:"punt",off,def,dir,los,kick:stepT(S,["kick"])||1.1,snap:.2}}
  if(kind==="fieldGoal"){/* field goal: snapper, guards, tackles, ends and wings; a holder 7 yards back; a block unit */
    [-4.8,-3.2,-1.6,0,1.6,3.2,4.8].forEach((y,i)=>add(off,i===3?"LS":"OL",los-dir*.9,MID+y));[-6.2,6.2].forEach(y=>add(off,"TE",los-dir*1.9,MID+y));add(off,"H",los-dir*7,MID+.6,{kneel:1});
    [-5.5,-3.8,-2,-.6,.6,2,3.8,5.5,-7.2].forEach(y=>add(def,"FR",los+dir*1.2,MID+y));[-8,8].forEach(y=>add(def,"S",los+dir*9,MID+y));
    return{P,mode:"fg",off,def,dir,los,snap:.2,kick:stepT(S,["kick"])||.85}}
  /* scrimmage plays */
  const pass=/pass|interception|incomplete|sack|scramble|spike|kneel/.test(kind),shot=/shotgun/i.test(txt),down=+(String(cap.dd||"").match(/^(\d)/)||[])[1]||1,dist=+(String(cap.dd||"").match(/& (\d+)/)||[])[1]||10;
  const goal=/goal/i.test(cap.dd||"")||((dir>0?100-los:los)<=4),shortY=dist<=1&&!shot,long=down>=3&&dist>=7;
  const wr=long&&shot?4:shortY||goal?1:3,te=long&&shot?0:shortY||goal?2:1,rb=1;
  [-3.2,-1.6,0,1.6,3.2].forEach(y=>add(off,"OL",los-dir*.9,MID+y));
  if(!S.actors.some(a=>a.role==="passer"||a.role==="snap"))add(off,"QB",los-dir*(shot?5:1.1),MID);
  const namedRec=S.actors.filter(a=>String(a.team)===off&&a.role==="receiver"),namedRb=S.actors.some(a=>String(a.team)===off&&a.role==="rusher");
  const teY=[MID+4.8,MID-4.8];for(let i=0;i<te;i++)add(off,"TE",los-dir*(i?1.3:1),teY[i],{route:i});
  if(!namedRb)add(off,"RB",los-dir*(shot?5:6.6),MID+(shot?-1.8:0));
  /* receiver spots: outside first, then slots; skip the side a named receiver lines up on */
  const spots=[4.6,48.7,MID-9.5,MID+9.5,MID-15,MID+15];let used=namedRec.map(a=>a.path[0].y);let nW=Math.max(0,wr-namedRec.length);
  for(const y of spots){if(!nW)break;if(used.some(u=>Math.abs(u-y)<4))continue;add(off,"WR",los-dir*(Math.abs(y-MID)>18?.9:1.4),y,{route:P.length});used.push(y);nW--}
  /* defense: 4 down linemen; base, nickel or goal line behind them; corners over the widest receivers; safeties */
  const nickel=wr>=3&&!shortY,dime=wr>=4;
  const nd={DL:has(def,["sacker"])?3:4};[-3.6,-1.1,1.1,3.6].slice(0,nd.DL).forEach(y=>add(def,"DL",los+dir*1.1,MID+y));
  const lbs=goal||shortY?3:dime?1:nickel?2:3;const lbY=[[0],[-3.5,3.5],[-5,0,5]][lbs-1];const hasTk=has(def,["tackler"])?1:0;
  lbY.slice(0,Math.max(1,lbs-hasTk)).forEach(y=>add(def,"LB",los+dir*(goal?3:4.6),MID+y));
  const wrs=P.filter(p=>p.team===off&&(p.role==="WR"||p.role==="TE")).concat(namedRec.map(a=>({x:a.path[0].x,y:a.path[0].y,role:"WR"}))).filter(p=>p.role==="WR").sort((a,b)=>Math.abs(b.y-MID)-Math.abs(a.y-MID));
  const intc=has(def,["interceptor"]);let nCB=2+(nickel?1:0)+(dime?1:0)-(intc?1:0);wrs.slice(0,nCB).forEach(w=>add(def,"CB",los+dir*(goal?2:6),w.y,{mark:w}));
  for(let i=P.filter(p=>p.team===def&&p.role==="CB").length;i<nCB;i++)add(def,"CB",los+dir*7,i%2?MID+12:MID-12);
  const nS=goal?1:2;[MID-8,MID+8].slice(0,nS).forEach((y,i)=>add(def,"S",los+dir*(goal?6:i?13:11),y));
  /* fill to 11 a side (never more) */
  const cnt=t=>P.filter(p=>p.team===t).length+S.actors.filter(a=>String(a.team)===t&&(a.label||a.role==="snap")).length;
  while(cnt(off)<11)add(off,"WR",los-dir*1.4,MID+(cnt(off)%2?11:-11));while(cnt(def)<11)add(def,"LB",los+dir*5,MID+(cnt(def)%2?7:-7));
  while(cnt(off)>11){const i=P.map(p=>p.team===off&&p.role==="WR").lastIndexOf(true);if(i<0)break;P.splice(i,1)}while(cnt(def)>11){const i=P.map(p=>p.team===def&&(p.role==="S"||p.role==="LB")).lastIndexOf(true);if(i<0)break;P.splice(i,1)}
  return{P,mode:pass?"pass":"run",off,def,dir,los,snap:stepT(S,["snap"])??.2,throw:stepT(S,["throw"]),hand:stepT(S,["handoff"]),catchT:stepT(S,["catch","intercept","handoff","return","scramble"]),deep:/deep/i.test(txt)}}

/* one simulation step toward a target, speed-limited, with gentle acceleration */
function steer(p,tx,ty,vmax,dt,acc){const dx=tx-p.x,dy=ty-p.y,d=Math.hypot(dx,dy);const want=d<.05?[0,0]:[dx/d*Math.min(vmax,d*3),dy/d*Math.min(vmax,d*3)];
  const a=acc||12;p.vx+=clamp(want[0]-p.vx,-a*dt,a*dt);p.vy+=clamp(want[1]-p.vy,-a*dt,a*dt);p.x+=p.vx*dt;p.y+=p.vy*dt}
function simNfl(S){const F=nflSetup(S),P=F.P,dur=S.dur,n=Math.ceil(dur/DT)+1;P.forEach((p,i)=>{p.key="bg"+i;p.sx=p.x;p.sy=p.y;p.vx=0;p.vy=0;p.fr=new Float32Array(n*2);p.st=new Uint8Array(n);p.h=hash(S.caption&&S.caption.text||""+i+p.role)});
  const named=S.actors.filter(a=>a.label||a.role==="snap");const endT=stepT(S,["tackle","sack","touchdown","down","touchback","downed","out of bounds","fair catch","incomplete","spot","good","no good","kneel","spike"])??dur;
  const tkT=stepT(S,["tackle","sack"]);
  /* each defensive lineman takes the nearest blocker */
  const OL=P.filter(p=>/^(OL|LS|TE)$/.test(p.role)&&p.team===F.off),DL=P.filter(p=>/^(DL|PR|FR)$/.test(p.role));DL.forEach(d=>{let b=null,bd=1e9;OL.forEach(o=>{const dd=Math.abs(o.y-d.y);if(dd<bd){bd=dd;b=o}});d.match=b;if(b&&!b.match)b.match=d});
  for(let k=0;k<n;k++){const t=k*DT,B=RP().ballAt(S,t),hk=holder(S,t),car=hk?S.actors.find(a=>a.key===hk):null,cp=car?at(car,t):[B[0],B[1]],cpF=car?at(car,Math.min(dur,t+.45)):cp;
    const live=t<endT+.15,after=t>endT;
    for(const p of P){let tx=p.x,ty=p.y,v=SPEED[p.role]||6,eng=0;
      if(F.mode==="kickoff"){const kicked=t>=F.kick;if(p.role==="ST"){if(kicked){const land=S.ball.find(e=>e.k==="fly");const lx=land?land.to[0]:p.x+F.kd*40;tx=car?cp[0]-F.kd*1.6:lx;ty=car?p.lane+(cp[1]-p.lane)*clamp((t-F.kick)/2.4,0,1):p.lane;v=SPEED.ST}else{tx=p.sx;ty=p.sy}}
        else{if(kicked&&car){/* blockers set up in front of the returner, then meet the coverage */const cov=P.filter(q=>q.role==="ST");let nb=null,nd=1e9;cov.forEach(q=>{const d=hyp([q.x,q.y],[p.x,p.y]);if(d<nd){nd=d;nb=q}});if(nb&&nd<6){tx=nb.x-F.kd*.9;ty=nb.y;eng=nd<1.4}else{tx=cp[0]+F.kd*5;ty=p.y+(cp[1]-p.y)*.3}v=6}else if(kicked){tx=p.sx-F.kd*8;ty=p.sy;v=4}}}
      else if(t<F.snap){tx=p.sx;ty=p.sy}
      else if(F.mode==="punt"||F.mode==="fg"){const kicked=t>=F.kick;
        if(p.team===F.off){if(F.mode==="fg"||!kicked){if(p.role==="G"&&F.mode==="punt"){tx=p.sx+F.dir*30;ty=p.sy+(MID-p.sy)*.2;v=7.6}else if(p.role==="H"){tx=p.sx;ty=p.sy}else{tx=p.sx-F.dir*.6;ty=p.sy;eng=1;v=2}}
          else{const land=S.ball.find((e,i)=>e.k==="fly"&&i>1);const lx=land?land.to[0]:p.x+F.dir*35,ly=land?land.to[1]:MID;tx=car?cp[0]-F.dir*1.8:lx;ty=car?cp[1]+(p.sy-MID)*.25:ly+(p.sy-MID)*.6;v=7}}
        else{if(p.role==="PR"||p.role==="FR"){if(!kicked||F.mode==="fg"){tx=p.sx-F.dir*1.2;ty=p.sy+(MID-p.sy)*.3;eng=1;v=2.2}else{tx=p.sx+F.dir*14;ty=p.sy;v=5}}else if(p.role==="J"){const g=P.find(q=>q.role==="G"&&Math.abs(q.sy-p.sy)<8);tx=g?g.x+F.dir*1:p.x;ty=g?g.y:p.y;v=7.4}else if(p.role==="KR"&&car){tx=cp[0]+F.dir*4;ty=cp[1]+(p.sy-MID)*.2;v=6}}}
      else{const post=F.catchT!=null&&t>=F.catchT,defn=p.team===F.def,turn=S.kind==="interception"&&post;
        const pursuer=turn?!defn:defn;
        /* the line keeps blocking for a moment after the handoff or catch before everyone flows to the ball */
        const holdLine=(p.role==="OL"||p.role==="DL")&&t<F.catchT+.9+p.h*.5;
        if(post&&car&&!holdLine&&(pursuer||p.role==="WR"||p.role==="TE"||p.role==="RB"||p.role==="OL")){
          /* pursuit: aim where the carrier will be, but stop short of him: the named tackler makes the tackle */
          if(pursuer){const stand=1.7+(p.h*1.2);const d=hyp([p.x,p.y],cp);if(d>stand){tx=cpF[0];ty=cpF[1]}else{tx=p.x;ty=p.y}v=(SPEED[p.role]||6)*.95}
          else{/* the carrier's team flows with him, a few yards off */const off2=[(p.sy-MID)>0?2.5:-2.5];tx=cp[0]-F.dir*(2+p.h*2);ty=cp[1]+off2[0];v=(SPEED[p.role]||6)*.7}}
        else if(p.role==="OL"){const m=p.match;if(F.mode==="pass"){tx=p.sx-F.dir*1.4;ty=p.sy+(m?(m.y-p.y)*.4:0)}else{tx=p.sx+F.dir*1.6;ty=p.sy}eng=m&&hyp([m.x,m.y],[p.x,p.y])<1.6;v=3.4}
        else if(p.role==="DL"){const o=p.match,qb=S.actors.find(a=>a.role==="passer")||S.actors.find(a=>a.role==="snap"),qp=qb?at(qb,t):[F.los-F.dir*5,MID];
          if(o&&t<F.snap+1.6+p.h){/* engaged: pressed against the blocker, pushing slowly */const push=F.mode==="pass"?-1:1;tx=o.x+F.dir*.85;ty=o.y+(qp[1]-o.y)*.1+Math.sin(t*9+p.h*7)*.1;eng=1;v=push>0?2:3}else{tx=qp[0];ty=qp[1];v=SPEED.DL}}
        else if(p.role==="TE"){if(F.mode==="pass"&&p.route===0){tx=p.sx+F.dir*(t-F.snap)*5;ty=p.sy+(p.sy>MID?1:-1)*Math.max(0,(t-F.snap-.8)*4);v=6}else{tx=p.sx+F.dir*1.2;ty=p.sy;eng=1;v=3}}
        else if(p.role==="WR"){const tt=t-F.snap,depth=6+p.h*10,brk=depth/7;if(F.mode==="pass"){const out=p.h>.5?1:-1,s=p.sy>MID?1:-1;tx=p.sx+F.dir*Math.min(depth,tt*7.5);ty=tt<brk?p.sy:p.sy+out*s*(tt-brk)*6;if(p.h<.25&&tt>brk){tx=p.sx+F.dir*(depth-1.5);ty=p.sy}v=8}
          else{/* stalk block on the nearest defensive back */const db=P.filter(q=>q.team===F.def&&(q.role==="CB"||q.role==="S"));let nb=null,nd=1e9;db.forEach(q=>{const d=hyp([q.x,q.y],[p.x,p.y]);if(d<nd){nd=d;nb=q}});if(nb){tx=nb.x-F.dir*.9;ty=nb.y;eng=nd<1.5}v=6}}
        else if(p.role==="RB"){if(F.mode==="pass"){if(p.h>.5){tx=p.sx+F.dir*1;ty=p.sy+(p.sy>MID?1:-1)*1.5;eng=1}else{tx=p.sx+F.dir*(t-F.snap)*4;ty=p.sy+(p.sy>MID?1:-1)*(t-F.snap)*5}}else{tx=F.los-F.dir*1;ty=p.sy;eng=1}v=6}
        else if(p.role==="QB"){tx=p.sx-F.dir*(F.mode==="pass"?2.5:.5);ty=p.sy;v=4}
        else if(p.role==="LB"){if(F.mode==="pass"){tx=F.los+F.dir*(7+p.h*3);ty=p.sy+(p.sy>MID?2:-2);v=5.5}else{const hd=F.hand??F.snap+.6;if(t>hd){tx=cpF[0];ty=cpF[1];v=SPEED.LB}else{tx=p.sx;ty=p.sy}}}
        else if(p.role==="CB"){const w=p.mark&&P.find(q=>q.sx===p.mark.x&&q.sy===p.mark.y);const named=!w&&p.mark?S.actors.find(a=>a.role==="receiver"):null;const wp=w?[w.x,w.y]:named?at(named,t):[p.sx+F.dir*(t-F.snap)*4,p.sy];
          tx=wp[0]+F.dir*1.6;ty=wp[1]+(MID>wp[1]?1:-1)*.6;v=SPEED.CB}
        else if(p.role==="S"){tx=p.sx+F.dir*(F.mode==="pass"?(F.deep?8:4):-2)*Math.min(1,(t-F.snap)/1.4);ty=p.sy+(F.mode==="pass"?(p.sy>MID?3:-3):(MID-p.sy)*.5)*Math.min(1,(t-F.snap)/1.4);v=6.5}}
      if(after){/* the whistle: everyone eases up */v*=Math.max(0,1-(t-endT)/.8)}
      steer(p,tx,ty,v,DT,eng&&p.role!=="DL"?6:12);
      /* keep apart from everyone named and from each other (no two players in one spot) */
      for(const a of named){const q=at(a,t),d=hyp([p.x,p.y],q);if(d<1&&d>0){const u=(1-d)/d;p.x+=(p.x-q[0])*u;p.y+=(p.y-q[1])*u}}
      p.x=clamp(p.x,-11,111);p.y=clamp(p.y,.5,52.8);p.eng=eng?1:0}
    for(let i=0;i<P.length;i++)for(let j=i+1;j<P.length;j++){const a=P[i],b=P[j];if(a.eng&&b.eng&&a.team!==b.team)continue;const d=hyp([a.x,a.y],[b.x,b.y]);if(d<.9&&d>0){const u=(.9-d)/d*.5,dx=(a.x-b.x)*u,dy=(a.y-b.y)*u;a.x+=dx;a.y+=dy;b.x-=dx;b.y-=dy}}
    P.forEach(p=>{p.fr[k*2]=p.x;p.fr[k*2+1]=p.y;p.st[k]=(t<F.snap?1:0)|(p.eng?2:0)|(p.kneel?4:0)})}
  return{P,n,mode:F.mode,dir:F.dir}}

/* ---------- NBA ---------- */
function simNba(S){const sp=S.actors.find(a=>a.role==="shooter")||S.actors.find(a=>a.label),T=S.teams||{};const named=S.actors.filter(a=>a.label);
  const rim=S.rim||[88.75,25],side=rim[0]>47?1:-1,inw=-side;/* inw: toward midcourt */
  const offT=sp?String(sp.team||""):String(T.homeId||""),defT=offT===String(T.homeId)?String(T.awayId||""):String(T.homeId||"");
  const colOff=sp?sp.color:"#c9a227",colDef=(S.actors.find(a=>String(a.team)===defT)||{}).color||(offT===String(T.homeId)?T.awayColor:T.homeColor)||"#e8e8e8";
  const P=[];const add=(team,color,role,x,y,o)=>P.push({team,color,role,x,y,...(o||{})});
  const spot=(d,deg)=>{const a=deg*Math.PI/180;return[rim[0]+inw*Math.cos(a)*d,rim[1]+Math.sin(a)*d]};
  const nOff=5-named.filter(a=>String(a.team)===offT).length,nDef=5-named.filter(a=>String(a.team)===defT).length;
  if(S.kind==="freeThrow"){/* free throws: four on the lane lines, the rest behind the arc */
    const lane=[[7,-8.5],[11,-8.5],[7,8.5],[11,8.5]].map(([dx,dy])=>[rim[0]+inw*dx,rim[1]+dy]);
    let lo=0;for(let i=0;i<nDef;i++){const p=i<2?lane[i*2]:[rim[0]+inw*26,rim[1]+(i%2?14:-14)];add(defT,colDef,"D",p[0],p[1])}for(let i=0;i<nOff;i++){const p=i<2?lane[1+i*2]:[rim[0]+inw*(27+i),rim[1]+(i%2?-10:10)];add(offT,colOff,"O",p[0],p[1])}}
  else{const SP=[[23,-80],[23,80],[23.5,-45],[23.5,45],[25,0],[8,-55],[8,55],[12,0]].map(([d,a])=>spot(d,a));
    const taken=named.map(a=>at(a,0));const free=SP.filter(p=>!taken.some(q=>hyp(p,q)<7));
    const offs=[];for(let i=0;i<nOff;i++){const p=free[i]||spot(20,-60+i*30);offs.push(p);add(offT,colOff,i===nOff-1&&nOff>2?"BIG":"O",p[0],p[1])}
    /* each defender guards a man: between him and the rim, a few feet off */
    const marks=[...offs.map((p,i)=>({p,o:P[P.length-offs.length+i]})),...named.filter(a=>String(a.team)===offT).map(a=>({p:at(a,0),a}))];
    const guarded=named.filter(a=>String(a.team)===defT).map(a=>at(a,0));
    marks.filter(m=>!guarded.some(g=>hyp(g,m.p)<6)).slice(0,nDef).forEach(m=>{const v=[rim[0]-m.p[0],rim[1]-m.p[1]],d=Math.hypot(v[0],v[1])||1;add(defT,colDef,"D",m.p[0]+v[0]/d*3.5,m.p[1]+v[1]/d*3.5,{mark:m})})
    while(P.filter(p=>p.team===defT).length<nDef)add(defT,colDef,"D",rim[0]+inw*12,rim[1]+(P.length%2?6:-6))}
  const dur=S.dur,n=Math.ceil(dur/DT)+1,shootT=stepT(S,["shoot","free throw"]),reb=stepT(S,["rebound"]),fast=S.kind==="steal"||S.kind==="turnover";
  P.forEach((p,i)=>{p.key="bg"+i;p.sx=p.x;p.sy=p.y;p.vx=0;p.vy=0;p.fr=new Float32Array(n*2);p.st=new Uint8Array(n);p.h=hash(i+"|"+p.role+"|"+(S.caption&&S.caption.text))});
  for(let k=0;k<n;k++){const t=k*DT,B=RP().ballAt(S,t),hk=holder(S,t),car=hk?S.actors.find(a=>a.key===hk):null,cp=car?at(car,t):[B[0],B[1]];
    for(const p of P){let tx=p.sx,ty=p.sy,v=12;
      if(fast){/* transition: everyone runs the other way with the ball */tx=p.sx+(cp[0]-p.sx)*.5+(cp[0]<47?-12:12)*.3;ty=p.sy+(25-p.sy)*.2;v=18}
      else if(S.kind==="freeThrow"){tx=p.sx;ty=p.sy;if(shootT!=null&&t>shootT+.4&&p.role!=="O"){tx=rim[0]+inw*5;ty=rim[1]+(p.sy-rim[1])*.4;v=10}}
      else{const sway=Math.sin(t*1.7+p.h*6)*1.4;
        if(p.role==="D"){const m=p.mark;const mp=m?(m.o?[m.o.x,m.o.y]:m.a?at(m.a,t):m.p):[p.sx,p.sy];const v2=[rim[0]-mp[0],rim[1]-mp[1]],d=Math.hypot(v2[0],v2[1])||1;tx=mp[0]+v2[0]/d*3.2;ty=mp[1]+v2[1]/d*3.2;
          /* close out on the shooter at the release */if(shootT!=null&&t>shootT-.5&&t<shootT+.6&&sp){const s=at(sp,t);if(hyp(s,[p.x,p.y])<14){tx=s[0]+(rim[0]-s[0])*.08;ty=s[1]+(rim[1]-s[1])*.08}}v=14}
        else{tx=p.sx+sway*.5;ty=p.sy+sway;v=8}
        /* after the shot: bigs crash the glass, guards get back */
        if(shootT!=null&&t>shootT+.35){const crash=p.role==="BIG"||hyp([p.sx,p.sy],rim)<14||(p.role==="D"&&p.h<.5);if(crash){tx=rim[0]+inw*(5+p.h*4);ty=rim[1]+(p.sy-rim[1])*.35;v=15}else if(p.role==="O"){tx=47+inw*4;ty=p.sy;v=10}}}
      steer(p,tx,ty,v,DT,30);
      for(const a of named){const q=at(a,t),d=hyp([p.x,p.y],q);if(d<2.6&&d>0){const u=(2.6-d)/d*.5;p.x+=(p.x-q[0])*u;p.y+=(p.y-q[1])*u}}
      p.x=clamp(p.x,1,93);p.y=clamp(p.y,1,49)}
    for(let i=0;i<P.length;i++)for(let j=i+1;j<P.length;j++){const a=P[i],b=P[j],d=hyp([a.x,a.y],[b.x,b.y]);if(d<2.4&&d>0){const u=(2.4-d)/d*.5,dx=(a.x-b.x)*u,dy=(a.y-b.y)*u;a.x+=dx;a.y+=dy;b.x-=dx;b.y-=dy}}
    P.forEach(p=>{p.fr[k*2]=p.x;p.fr[k*2+1]=p.y;p.st[k]=0})}
  return{P,n,mode:"nba"}}

/* the simulation, built once per script and cached on it (not enumerable, so scripts still compare and serialize) */
Q.build=function(S){if(!S||!S.ok||S.kind==="caption")return null;if(S._sq!==undefined)return S._sq;let r=null;try{r=S.sport==="nfl"?simNfl(S):simNba(S)}catch(e){r=null}
  Object.defineProperty(S,"_sq",{value:r,enumerable:false,configurable:true,writable:true});return r};
/* positions at time t: [{key, team, color, role, x, y, vx, vy, set (pre-snap), eng (blocking), kneel}] */
Q.at=function(S,t,limit){const R=Q.build(S);if(!R)return[];const f=clamp(t/DT,0,R.n-1),i=Math.floor(f),u=f-i,j=Math.min(R.n-1,i+1);
  const L=limit!=null?R.P.slice(0,limit):R.P;return L.map(p=>{const x=p.fr[i*2]+(p.fr[j*2]-p.fr[i*2])*u,y=p.fr[i*2+1]+(p.fr[j*2+1]-p.fr[i*2+1])*u,vx=(p.fr[j*2]-p.fr[i*2])/DT,vy=(p.fr[j*2+1]-p.fr[i*2+1])/DT,s=p.st[i];
    return{key:p.key,team:p.team,color:p.color,role:p.role,x,y,vx,vy,set:!!(s&1),eng:!!(s&2),kneel:!!(s&4)}})};
/* how many players each team has on the field at time t (named ones included), for tests */
Q.count=function(S,t){const o={};Q.at(S,t).forEach(p=>o[p.team]=(o[p.team]||0)+1);S.actors.filter(a=>a.label||a.role==="snap").forEach(a=>{const k=String(a.team);o[k]=(o[k]||0)+1});return o};
root.Squads=Q;if(typeof module!=="undefined")module.exports=Q})(typeof window!=="undefined"?window:globalThis);
