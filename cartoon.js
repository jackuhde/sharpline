/* Sharpline cartoon replays (Dec 14 2026): a side-view arcade look for the play replays in replay.js. Original style,
   drawn in code: big-headed cartoon players on a 2D skeletal rig, faces built from parts, expressions that react to
   the play. It only draws; the scripts (actors, paths, ball, steps, marks) come from replay.js unchanged, so the
   timing and every result stay the same. window.Cartoon:
     drawFrame(g, W, H, S, t, o)   one frame of a script (o.dpr, o.quality 0 full, 1 lite)
     clipForStep(sport, type)       the animation clip for a script step
     exprForStep(sport, type)       the expression a step gives
     faceFor(key) / genFace(key)    a player's face (edited, or the default picked from the key)
     faces.save / reset / resetAll  edits, kept in localStorage "sl_faces" (synced by sync.js when signed in)
     side                           the side-view projection and its inverse (for tests)
     gallery(host)                  every clip and expression looping, for both sports
     openEditor(key, name, sport)   the face editor sheet
   No logos, photos or real likenesses: faces are generic cartoons picked from the player's id. */
(function(root){"use strict";
const C={};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),lerp=(a,b,u)=>a+(b-a)*u,ease=t=>t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2;
/* FNV-1a with a final mix, so faces made from similar ids don't move together */
const hash=s=>{let h=2166136261;for(const c of String(s))h=Math.imul(h^c.charCodeAt(0),16777619);h^=h>>>16;h=Math.imul(h,0x85ebca6b);h^=h>>>13;h=Math.imul(h,0xc2b2ae35);h^=h>>>16;return h>>>0};
const pick=(h,arr,salt)=>arr[(hash(h+"|"+salt))%arr.length];
const hasDoc=typeof document!=="undefined"&&!!document.createElement;
const shade=(hex,f)=>{const m=String(hex||"#888").replace("#","");const n=m.length===3?m.split("").map(x=>x+x).join(""):m.padEnd(6,"0").slice(0,6);
  const r=parseInt(n.slice(0,2),16),g=parseInt(n.slice(2,4),16),b=parseInt(n.slice(4,6),16),k=v=>clamp(Math.round(f>=0?v+(255-v)*f:v*(1+f)),0,255);return`rgb(${k(r)},${k(g)},${k(b)})`};
const lum=hex=>{const m=String(hex||"#888").replace("#","").padEnd(6,"0");const r=parseInt(m.slice(0,2),16),g=parseInt(m.slice(2,4),16),b=parseInt(m.slice(4,6),16);return(r*.299+g*.587+b*.114)/255};
const INK="#141414";

/* ======================= faces ======================= */
const PARTS={
  skin:["#f6d7c3","#eec1a0","#d9a27c","#c68a5f","#a86f48","#8a5636","#6b3f26","#4f2d1c"],
  shape:["round","oval","square","long"],
  hair:["buzz","fade","waves","twists","braids","locs","afro","bald","manbun","long","flattop","curly"],
  hairColor:["#151110","#3a2416","#6b4423","#a0642f","#d9b061","#8c8c8c","#b8412c"],
  facial:["none","stubble","goatee","beard","mustache"],
  brows:["straight","arched","thick","angled"],
  eyes:["round","almond","sleepy"],
  accessory:["none","headband","sleeve","goggles","mouthguard"]};
C.PARTS=PARTS;
const LABELS={skin:"Skin tone",shape:"Face shape",hair:"Hair",hairColor:"Hair color",facial:"Facial hair",brows:"Eyebrows",eyes:"Eyes",accessory:"Accessory"};
function genFace(key){key=String(key||"x");const f={};Object.keys(PARTS).forEach(k=>f[k]=pick(key,PARTS[k],k));
  /* mostly no accessory, mostly no beard: a varied but believable bench */
  if(hash(key+"acc")%10<6)f.accessory="none";if(hash(key+"fac")%10<5)f.facial="none";return f}
const LSK="sl_faces";
const store={get(){try{return JSON.parse(localStorage.getItem(LSK))||{}}catch(e){return{}}},set(o){try{localStorage.setItem(LSK,JSON.stringify(o))}catch(e){}}};
const faces={
  edited:k=>!!store.get()[k],
  save(k,f){const o=store.get();o[k]=clean(f);store.set(o);bump()},
  reset(k){const o=store.get();delete o[k];store.set(o);bump()},
  resetAll(){store.set({});bump()}};
/* skin and hair color may also be any exact color (matched from the player's photo) */
const HEXOK=new Set(["skin","hairColor"]),isHex=v=>/^#[0-9a-f]{6}$/i.test(String(v||""));
function clean(f){const o={};Object.keys(PARTS).forEach(k=>{const v=f&&f[k];o[k]=PARTS[k].includes(v)||(HEXOK.has(k)&&isHex(v))?v:PARTS[k][0]});return o}
let FACEV=0;function bump(){FACEV++;CACHE.clear();if(hasDoc&&typeof CustomEvent==="function")document.dispatchEvent(new CustomEvent("sl-faces"))}
/* real looks (data/faces/looks.json, built from ESPN headshots by scripts/build-face-looks.mjs): each player's skin tone and
   hair color, bald or long hair and a white headband when the photo shows them; no facial hair (a photo can't tell a beard from a shadow). The face shape, eyes, brows and hair
   style stay the generated cartoon (a photo can't tell those reliably). */
let LOOKS={};C.looksLoaded=false;
C.setLooks=o=>{LOOKS=o||{};C.looksLoaded=true;bump()};
C.loadLooks=async base=>{try{const r=await fetch((base||"")+"data/faces/looks.json");if(r.ok){const j=await r.json();C.setLooks(j.looks||{})}}catch(e){}};
const lookFor=key=>{if(LOOKS[key])return LOOKS[key];/* NFL plays and profiles name players slightly differently: match on team and last name */
  if(String(key).startsWith("nfl:")){const [,t,n]=key.split(":");const parts=String(n||"").split("."),last=parts.pop().toLowerCase(),ini=parts.length?parts[0].toLowerCase():"";
    const ks=Object.keys(LOOKS).filter(x=>x.startsWith("nfl:"+t+":")&&x.split(".").pop().toLowerCase()===last);const pick=ini?ks.filter(x=>x.split(":")[2].toLowerCase().startsWith(ini+".")):ks;
    /* two teammates with the same last name and no first initial to tell them apart: no guess */
    return pick.length===1?LOOKS[pick[0]]:null}return null};
C.lookFor=lookFor;
function withLook(f,key){const L=lookFor(key);if(!L)return f;const o={...f};o.facial=PARTS.facial.includes(L.facial)?L.facial:"none";/* never a made-up beard on a real player */if(L.accessory==="headband")o.accessory="headband";else if(o.accessory==="headband")o.accessory="none";if(isHex(L.skin))o.skin=L.skin;if(L.hair==="bald"){o.hair="bald"}else{if(isHex(L.hairColor))o.hairColor=L.hairColor;
    if(L.hair==="long"&&!["long","locs","braids","afro"].includes(o.hair))o.hair=lum(L.hairColor||"#222")<.25?"locs":"long";if(o.hair==="bald")o.hair=pick(key,["buzz","fade","waves","curly"],"hair2");
    /* the photo shows no long hair: no made-up locs, braids, ponytail or long hair hanging past the face */
    if(L.hair!=="long"&&["long","locs","braids","manbun","afro"].includes(o.hair))o.hair=pick(key,lum(o.skin)>.55?["buzz","fade","curly","flattop"]:["buzz","fade","waves","twists","curly"],"hair3")}return o}
function faceFor(key){const e=store.get()[key];return e?clean(e):withLook(genFace(key),key)}
C.defaultFace=key=>withLook(genFace(key),key);
C.genFace=genFace;C.faceFor=faceFor;C.faces=faces;
/* the face key: NBA by ESPN athlete id; NFL by team and "J.Goff" style name (plays name players that way) */
C.keyNba=id=>"nba:"+id;
C.keyNfl=(teamId,name)=>{const w=String(name||"").replace(/\s+(Jr\.?|Sr\.?|II|III|IV|V)$/i,"").trim();let short;
  if(/^[A-Z]\.\s*\S/.test(w))short=w.replace(/\s+/g,"");/* "J.Goff" */
  else if(/\s/.test(w)){const p=w.split(/\s+/);short=p[0][0]+"."+p[p.length-1]}/* "Jared Goff" */
  else short=w;/* a replay name tag holds the last name alone: "Goff" */
  return"nfl:"+(teamId||"")+":"+short};

/* expression parameters: brow angle (+ = angry, - = worried), brow lift, eye openness, smile (-1..1), mouth open, teeth */
const EX={neutral:{brow:0,lift:0,eye:1,smile:.15,open:0,teeth:0},focus:{brow:.4,lift:-.05,eye:.75,smile:0,open:0,teeth:0},
  happy:{brow:-.15,lift:.05,eye:.85,smile:1,open:.3,teeth:1},celebrate:{brow:-.25,lift:.15,eye:1,smile:1,open:.9,teeth:1},
  open:{brow:-.3,lift:.12,eye:1.15,smile:.25,open:.75,teeth:0},grimace:{brow:.55,lift:-.08,eye:.5,smile:-.85,open:.3,teeth:1},
  wide:{brow:-.45,lift:.2,eye:1.4,smile:0,open:.5,teeth:0},annoyed:{brow:.65,lift:-.1,eye:.6,smile:-.45,open:0,teeth:0},
  sad:{brow:-.55,lift:.08,eye:.8,smile:-.7,open:0,teeth:0}};
C.EXPRESSIONS=Object.keys(EX);
const exMix=(list)=>{const o={brow:0,lift:0,eye:0,smile:0,open:0,teeth:0};list.forEach(n=>{const e=EX[n]||EX.neutral;for(const k in o)o[k]+=e[k]/list.length});return o};

/* face shape outline (unit head radius 1, centered) */
function headPath(g,shape){g.beginPath();if(shape==="square"){rr(g,-.92,-1,1.84,1.95,.45)}else if(shape==="long"){g.ellipse(0,0,.82,1.06,0,0,7)}else if(shape==="oval"){g.ellipse(0,.02,.9,1.02,0,0,7)}else g.arc(0,0,1,0,7)}
function rr(g,x,y,w,h,r){g.moveTo(x+r,y);g.lineTo(x+w-r,y);g.quadraticCurveTo(x+w,y,x+w,y+r);g.lineTo(x+w,y+h-r);g.quadraticCurveTo(x+w,y+h,x+w-r,y+h);g.lineTo(x+r,y+h);g.quadraticCurveTo(x,y+h,x,y+h-r);g.lineTo(x,y+r);g.quadraticCurveTo(x,y,x+r,y);g.closePath()}
const stroke=(g,w)=>{g.lineWidth=w;g.strokeStyle=INK;g.stroke()};
/* the parts of a head that don't change with the expression: drawn once per face and cached */
function drawHeadBase(g,f,o){o=o||{};const sk=f.skin,hc=f.hairColor,lw=o.lw||.09,lite=o.lite;
  /* hair behind the head */
  g.fillStyle=hc;
  if(f.hair==="afro"){g.beginPath();g.arc(0,-.25,1.32,0,7);g.fill();stroke(g,lw)}
  if(f.hair==="locs"||f.hair==="long"||f.hair==="braids"){g.beginPath();g.moveTo(-1.02,-.4);g.lineTo(-1.08,f.hair==="braids"?.9:1.25);g.lineTo(1.08,f.hair==="braids"?.9:1.25);g.lineTo(1.02,-.4);g.arc(0,-.3,1.05,0,Math.PI,true);g.fill();stroke(g,lw)}
  if(f.hair==="manbun"){g.beginPath();g.arc(-.15,-1.12,.36,0,7);g.fill();stroke(g,lw)}
  /* ears */
  g.fillStyle=sk;for(const s of [-1,1]){g.beginPath();g.ellipse(s*.98,.08,.2,.27,0,0,7);g.fill();stroke(g,lw)}
  /* head */
  headPath(g,f.shape);g.fillStyle=sk;g.fill();if(!lite){g.save();headPath(g,f.shape);g.clip();g.fillStyle="rgba(0,0,0,.1)";g.beginPath();g.ellipse(.55,.35,.9,1.1,0,0,7);g.fill();g.fillStyle="rgba(255,255,255,.12)";g.beginPath();g.ellipse(-.35,-.45,.45,.32,-.4,0,7);g.fill();g.restore()}
  headPath(g,f.shape);stroke(g,lw);
  /* nose */
  g.beginPath();g.moveTo(.06,.05);g.quadraticCurveTo(.24,.32,.02,.36);g.strokeStyle=shade(sk,-.35);g.lineWidth=lw*.9;g.stroke();
  /* facial hair */
  const fh=shade(hc,.05);g.fillStyle=fh;
  if(f.facial==="stubble"){g.fillStyle="rgba(40,30,25,.28)";g.beginPath();g.ellipse(0,.62,.72,.36,0,0,Math.PI);g.fill()}
  if(f.facial==="beard"){g.beginPath();g.moveTo(-.86,.15);g.quadraticCurveTo(-.8,1.05,0,1.12);g.quadraticCurveTo(.8,1.05,.86,.15);g.quadraticCurveTo(.5,.62,0,.62);g.quadraticCurveTo(-.5,.62,-.86,.15);g.fill();stroke(g,lw*.8)}
  if(f.facial==="goatee"){g.beginPath();g.ellipse(0,.86,.24,.2,0,0,7);g.fill();stroke(g,lw*.7)}
  if(f.facial==="mustache"||f.facial==="goatee"||f.facial==="beard"){g.beginPath();g.moveTo(-.34,.5);g.quadraticCurveTo(0,.36,.34,.5);g.quadraticCurveTo(0,.46,-.34,.5);g.lineWidth=.1;g.strokeStyle=fh;g.stroke()}
  /* hair on top */
  g.fillStyle=hc;const top=(h)=>{g.beginPath();g.moveTo(-1,-.1);g.quadraticCurveTo(-1.05,-1.05-h,0,-1.08-h);g.quadraticCurveTo(1.05,-1.05-h,1,-.1);g.quadraticCurveTo(.8,-.55,0,-.62);g.quadraticCurveTo(-.8,-.55,-1,-.1);g.fill();stroke(g,lw*.8)};
  if(f.hair==="buzz"){g.globalAlpha=.75;top(-.02);g.globalAlpha=1}
  if(f.hair==="fade"){top(.05);g.fillStyle=shade(hc,.35);g.globalAlpha=.6;g.beginPath();g.ellipse(-.93,-.2,.1,.3,0,0,7);g.ellipse(.93,-.2,.1,.3,0,0,7);g.fill();g.globalAlpha=1}
  if(f.hair==="waves"){top(.04);g.strokeStyle=shade(hc,.3);g.lineWidth=.05;for(let i=0;i<3;i++){g.beginPath();for(let x=-.7;x<=.7;x+=.1)g.lineTo(x,-.95+i*.13+Math.sin(x*14)*.03);g.stroke()}}
  if(f.hair==="twists"||f.hair==="curly"){top(.06);for(let i=0;i<9;i++){const a=Math.PI*(1.05+i*.1);g.beginPath();g.arc(Math.cos(a)*1.02,Math.sin(a)*1.02-.06,f.hair==="curly"?.2:.16,0,7);g.fill();stroke(g,lw*.6)}}
  if(f.hair==="braids"){top(.05);g.strokeStyle=shade(hc,.3);g.lineWidth=.05;for(let x=-.6;x<=.61;x+=.3){g.beginPath();g.moveTo(x,-1.02);g.lineTo(x*1.15,-.55);g.stroke()}}
  if(f.hair==="locs"||f.hair==="long"){top(.08);if(f.hair==="locs"){g.strokeStyle=shade(hc,.25);g.lineWidth=.06;for(let x=-.9;x<=.91;x+=.3){g.beginPath();g.moveTo(x,-.6);g.lineTo(x*1.12,1.1);g.stroke()}}}
  if(f.hair==="afro"){g.beginPath();g.arc(0,-.5,1.05,Math.PI*.95,Math.PI*2.05);g.fill()}
  if(f.hair==="manbun"){top(.03)}
  if(f.hair==="flattop"){g.beginPath();g.moveTo(-.95,-.3);g.lineTo(-.95,-1.35);g.lineTo(.95,-1.35);g.lineTo(.95,-.3);g.quadraticCurveTo(0,-.65,-.95,-.3);g.fill();stroke(g,lw*.8)}
  if(f.hair==="bald"&&!lite){g.fillStyle="rgba(255,255,255,.35)";g.beginPath();g.ellipse(-.3,-.72,.22,.1,-.3,0,7);g.fill()}
  /* accessories on the head */
  if(f.accessory==="headband"){g.fillStyle="#f2efe6";g.beginPath();g.rect(-1.02,-.62,2.04,.2);g.fill();stroke(g,lw*.7)}}
/* the parts that move with the expression: eyes (tracking the look vector), brows, mouth */
function drawFeatures(g,f,e,look,blink,o){o=o||{};const lw=o.lw||.09,ey=-.02,ex=.38,sz=f.eyes==="almond"?.17:f.eyes==="sleepy"?.16:.19,open=clamp(e.eye*(blink?.08:1)*(f.eyes==="sleepy"?.8:1),.05,1.5);
  const lx=clamp(look[0],-1,1)*.07,ly=clamp(look[1],-1,1)*.05;
  for(const s of [-1,1]){const x=s*ex;g.fillStyle="#fff";g.beginPath();g.ellipse(x,ey,sz*(f.eyes==="almond"?1.25:1),sz*open,0,0,7);g.fill();stroke(g,lw*.8);
    if(open>.15){g.fillStyle="#2a1d14";g.beginPath();g.arc(x+lx,ey+ly,sz*.55*Math.min(1,open+.2),0,7);g.fill();g.fillStyle="#fff";g.beginPath();g.arc(x+lx-sz*.18,ey+ly-sz*.2,sz*.17,0,7);g.fill()}}
  if(f.accessory==="goggles"){g.strokeStyle="#2b2b2b";g.lineWidth=.1;for(const s of [-1,1]){g.beginPath();g.ellipse(s*ex,ey,sz*1.6,sz*1.45,0,0,7);g.stroke()}g.beginPath();g.moveTo(-ex+sz*1.6,ey);g.lineTo(ex-sz*1.6,ey);g.stroke();g.fillStyle="rgba(150,210,255,.18)";for(const s of [-1,1]){g.beginPath();g.ellipse(s*ex,ey,sz*1.55,sz*1.4,0,0,7);g.fill()}}
  /* brows */
  const bw={straight:.07,arched:.07,thick:.12,angled:.08}[f.brows]||.08;g.strokeStyle=shade(f.hairColor,-.2);g.lineWidth=bw;g.lineCap="round";
  for(const s of [-1,1]){const by=-.32-e.lift,inner=e.brow*.14,arch=f.brows==="arched"?-.07:0;g.beginPath();g.moveTo(s*.18,by+inner);g.quadraticCurveTo(s*.38,by-.05+arch-(f.brows==="angled"?.04:0),s*.58,by-inner*.35);g.stroke()}
  /* mouth */
  const my=.58,w=.3+e.open*.06,c=e.smile*.16;g.lineCap="round";
  if(e.open>.12){g.fillStyle="#5a1a1a";g.beginPath();g.moveTo(-w,my-c*.3);g.quadraticCurveTo(0,my+c+e.open*.28,w,my-c*.3);g.quadraticCurveTo(0,my-c*.6-e.open*.06,-w,my-c*.3);g.fill();stroke(g,lw*.8);
    if(e.teeth){g.fillStyle="#fff";g.beginPath();g.rect(-w*.7,my-c*.45-.02,w*1.4,.08);g.fill()}
    if(f.accessory==="mouthguard"){g.fillStyle="#3cd0ff";g.beginPath();g.rect(-w*.6,my-c*.4,w*1.2,.07);g.fill()}}
  else{g.beginPath();g.moveTo(-w,my-c*.2);g.quadraticCurveTo(0,my+c,w,my-c*.2);stroke(g,lw);if(f.accessory==="mouthguard"){g.fillStyle="#3cd0ff";g.beginPath();g.rect(-w*.5,my-.03,w,.06);g.fill()}}}
C.drawHeadBase=drawHeadBase;C.drawFeatures=drawFeatures;

/* offscreen cache: head base per face, drawn once at 96 px and reused (only transformed each frame) */
const CACHE=new Map();
function cachedHead(f,key,helmet){if(!hasDoc)return null;const k=key+"|"+JSON.stringify(f)+"|"+(helmet||"");if(CACHE.has(k))return CACHE.get(k);if(CACHE.size>300)CACHE.clear();
  const c=document.createElement("canvas");if(!c.getContext)return null;const R=48;c.width=c.height=R*4;const g=c.getContext("2d");if(!g||!g.setTransform)return null;g.setTransform(R,0,0,R,R*2,R*2.1);
  if(helmet)drawHelmetBack(g,helmet);drawHeadBase(g,f,{lw:.09});const v={c,R,ox:R*2,oy:R*2.1};CACHE.set(k,v);return v}

/* ======================= rig ======================= */
/* body units: feet on the ground at y=0, up is negative. Angles: 0 = straight down, + toward the way he faces. */
const L={thigh:.2,shin:.2,torso:.27,upper:.15,fore:.14,headR:.215};
const BASE={y:0,lean:.06,tilt:0,rot:0,sq:1,bh:.08,bk:.12,fh:-.06,fk:.1,bs:.15,be:.35,fs:-.08,fe:.35};
const P=o=>Object.assign({},BASE,o);
const limb=(x,y,a,b,l1,l2)=>{const k=[x+Math.sin(a)*l1,y+Math.cos(a)*l1];const a2=a-b;return[k,[k[0]+Math.sin(a2)*l2,k[1]+Math.cos(a2)*l2]]};
const armF=(x,y,a,b,l1,l2)=>{const k=[x+Math.sin(a)*l1,y+Math.cos(a)*l1];const a2=a+b;return[k,[k[0]+Math.sin(a2)*l2,k[1]+Math.cos(a2)*l2]]};
/* joint positions for a pose (body units, facing right) */
function joints(p){const hip=[0,-(L.thigh+L.shin)*.97-p.y];const neck=[hip[0]+Math.sin(p.lean)*L.torso,hip[1]-Math.cos(p.lean)*L.torso];
  const sh=[neck[0]-Math.sin(p.lean)*.03,neck[1]+Math.cos(p.lean)*.03];const head=[neck[0]+Math.sin(p.lean+p.tilt)*(L.headR*1.05),neck[1]-Math.cos(p.lean+p.tilt)*(L.headR*1.05)];
  const [bk,bf]=limb(hip[0]-.02,hip[1],p.bh,p.bk,L.thigh,L.shin),[fk,ff]=limb(hip[0]+.02,hip[1],p.fh,p.fk,L.thigh,L.shin);
  const [be,bhand]=armF(sh[0]-.03,sh[1],p.bs,p.be,L.upper,L.fore),[fe,fhand]=armF(sh[0]+.03,sh[1],p.fs,p.fe,L.upper,L.fore);
  return{hip,neck,sh,head,bk,bf,fk,ff,be,bhand,fe,fhand}}
C.joints=joints;

/* ======================= clips ======================= */
/* each clip: keyframes [phase, pose]; loop clips repeat at "rate" cycles a second; action clips span pre..post seconds
   around the step's moment (its phase is pre/(pre+post)). */
const RUN0=P({lean:.28,bh:.65,bk:.35,fh:-.55,fk:1.15,bs:-.7,be:.9,fs:.8,fe:.8,y:.03}),RUN1=P({lean:.28,bh:-.55,bk:1.15,fh:.65,fk:.35,bs:.8,be:.8,fs:-.7,fe:.9,y:.03});
const CR=P({y:-.06,lean:.18,bh:.35,bk:.75,fh:-.05,fk:.75,bs:.3,be:.6,fs:.5,fe:.6});
const CLIPS={
  /* NBA */
  idle:{loop:1,rate:1.6,keys:[[0,CR],[.5,P({...CR,y:-.035})],[1,CR]]},
  run:{loop:1,rate:2.4,keys:[[0,RUN0],[.5,RUN1],[1,RUN0]]},
  dribble:{loop:1,rate:2.4,hand:"f",keys:[[0,P({...RUN0,fs:.55,fe:.25})],[.5,P({...RUN1,fs:.85,fe:.2})],[1,P({...RUN0,fs:.55,fe:.25})]]},
  crossover:{loop:1,rate:1.4,hand:"f",keys:[[0,P({...CR,fs:.7,fe:.2})],[.5,P({...CR,lean:.3,fs:-.3,fe:.4,bs:.6})],[1,P({...CR,fs:.7,fe:.2})]]},
  jump:{pre:.35,post:.45,keys:[[0,CR],[.44,P({y:.5,sq:1.1,fs:3,fe:.1,bs:2.6,be:.3})],[1,P({...CR,sq:.86})]]},
  jumpshot:{pre:.42,post:.5,hand:"f",keys:[[0,P({...CR,fs:1.1,fe:1.9,bs:1,be:1.9})],[.3,P({y:-.08,lean:.05,bh:.3,bk:.9,fh:.1,fk:.9,fs:2.2,fe:1.9,bs:2,be:1.9,sq:.9})],[.46,P({y:.38,sq:1.1,lean:-.04,fs:2.9,fe:.35,bs:2.7,be:.7,bh:.1,bk:.2,fh:-.1,fk:.2})],[.68,P({y:.3,fs:2.6,fe:.6,bs:2.4,be:.6})],[1,P({...CR,sq:.86})]]},
  setshot:{pre:.4,post:.5,hand:"f",keys:[[0,P({...CR,fs:1.1,fe:1.9,bs:1,be:1.9})],[.44,P({y:.04,fs:2.8,fe:.3,bs:2.5,be:.7})],[1,P({fs:2.5,fe:.6})]]},
  layup:{pre:.5,post:.45,hand:"f",keys:[[0,RUN0],[.3,P({y:.1,bh:-.2,bk:.6,fh:1.2,fk:1.4,fs:1.5,fe:.6})],[.53,P({y:.55,sq:1.1,bh:-.3,bk:.4,fh:1.3,fk:1.6,fs:3,fe:.1,bs:.5,be:.8})],[1,P({...CR,sq:.86})]]},
  dunk:{pre:.55,post:.85,hand:"f",keys:[[0,RUN0],[.28,P({y:.15,fh:1.2,fk:1.3,fs:2,fe:.5})],[.4,P({y:.72,sq:1.12,fs:3.1,fe:0,bs:2.8,be:.2,bh:.1,bk:.9,fh:.4,fk:1.2})],[.75,P({y:.66,fs:3.1,fe:.1,bs:3,be:.1,bh:.2,bk:.8,fh:.2,fk:.9})],[1,P({...CR,sq:.84})]]},
  chestpass:{pre:.3,post:.3,hand:"f",keys:[[0,P({...CR,fs:1.2,fe:1.9,bs:1.1,be:1.9})],[.5,P({...CR,lean:.3,fs:1.6,fe:.1,bs:1.5,be:.2})],[1,CR]]},
  bouncepass:{pre:.3,post:.3,hand:"f",keys:[[0,P({...CR,fs:1.1,fe:1.8})],[.5,P({...CR,lean:.35,fs:.85,fe:.05,bs:.8,be:.1})],[1,CR]]},
  catch:{pre:.3,post:.25,hand:"f",keys:[[0,P({...CR,fs:1.4,fe:.4,bs:1.3,be:.5})],[.55,P({...CR,fs:1.45,fe:.6,bs:1.35,be:.7})],[1,P({...CR,fs:1.1,fe:1.6,bs:1,be:1.6})]]},
  rebound:{pre:.5,post:.4,hand:"f",keys:[[0,CR],[.56,P({y:.45,sq:1.1,fs:3,fe:.15,bs:2.9,be:.2})],[1,P({...CR,fs:1.1,fe:1.7,bs:1,be:1.7,sq:.88})]]},
  block:{pre:.4,post:.45,keys:[[0,CR],[.47,P({y:.55,sq:1.1,lean:.15,fs:2.6,fe:-.1,bs:2.2,be:.4})],[.65,P({y:.45,fs:1.6,fe:-.2})],[1,P({...CR,sq:.86})]]},
  steal:{pre:.35,post:.35,keys:[[0,CR],[.5,P({lean:.65,y:-.05,fh:.9,fk:.9,bh:-.5,bk:.4,fs:1.3,fe:.05,bs:.2,be:.5})],[1,CR]]},
  reach:{pre:.3,post:.4,keys:[[0,CR],[.45,P({lean:.4,fs:1.5,fe:.1})],[1,CR]]},
  celebrate:{loop:1,rate:2,keys:[[0,P({fs:2.9,fe:.2,bs:2.9,be:.2,y:.02})],[.5,P({fs:2.6,fe:.4,bs:2.6,be:.4,y:.14,sq:1.06})],[1,P({fs:2.9,fe:.2,bs:2.9,be:.2,y:.02})]]},
  sad:{loop:1,rate:.6,keys:[[0,P({tilt:.35,lean:-.02,fs:2.8,fe:2.6,bs:2.8,be:2.6})],[.5,P({tilt:.45,lean:0,fs:2.8,fe:2.7,bs:2.8,be:2.7,y:-.02})],[1,P({tilt:.35,lean:-.02,fs:2.8,fe:2.6,bs:2.8,be:2.6})]]},
  /* NFL */
  stance:{loop:1,rate:.8,keys:[[0,P({lean:1.05,y:-.14,bh:.9,bk:1.7,fh:.2,fk:1.3,fs:.15,fe:.05,bs:.6,be:.4})],[.5,P({lean:1.08,y:-.15,bh:.9,bk:1.7,fh:.2,fk:1.3,fs:.15,fe:.05,bs:.6,be:.4})],[1,P({lean:1.05,y:-.14,bh:.9,bk:1.7,fh:.2,fk:1.3,fs:.15,fe:.05,bs:.6,be:.4})]]},
  snap:{pre:.25,post:.35,hand:"f",keys:[[0,P({...CR,lean:.4,fs:.9,fe:.6,bs:.9,be:.6})],[.45,P({...CR,lean:.3,fs:1.2,fe:1.2})],[1,P({...CR,fs:1.1,fe:1.8})]]},
  dropback:{loop:1,rate:2.2,hand:"f",keys:[[0,P({lean:-.08,bh:-.4,bk:.5,fh:.4,fk:.2,fs:1.1,fe:1.8,bs:1,be:1.8})],[.5,P({lean:-.08,bh:.4,bk:.2,fh:-.4,fk:.5,fs:1.1,fe:1.8,bs:1,be:1.8})],[1,P({lean:-.08,bh:-.4,bk:.5,fh:.4,fk:.2,fs:1.1,fe:1.8,bs:1,be:1.8})]]},
  throw:{pre:.4,post:.35,hand:"f",keys:[[0,P({lean:-.05,fs:1.1,fe:1.8})],[.35,P({lean:-.2,fs:2.5,fe:2.2,bs:1.2,be:.4,fh:.5,fk:.2})],[.53,P({lean:.25,fs:2,fe:.2,bs:.4,be:.6,fh:.4,fk:.3})],[1,P({lean:.3,fs:.6,fe:.3,bs:-.2,be:.5})]]},
  catchHigh:{pre:.35,post:.3,hand:"f",keys:[[0,RUN0],[.53,P({y:.25,fs:2.7,fe:.2,bs:2.6,be:.3,sq:1.06})],[1,P({...RUN1,fs:.6,fe:1.8})]]},
  dive:{pre:.4,post:.55,hand:"f",keys:[[0,RUN0],[.42,P({rot:1.1,y:.25,lean:.3,fs:1.6,fe:.1,bs:1.5,be:.2,bh:-.6,bk:.4,fh:-.8,fk:.3})],[1,P({rot:1.5,y:-.05,fs:1.5,fe:.3,bs:1.4,be:.3,bh:-.4,bk:.3,fh:-.5,fk:.3})]]},
  carry:{loop:1,rate:2.6,hand:"b",keys:[[0,P({...RUN0,bs:.9,be:2})],[.5,P({...RUN1,bs:.9,be:2})],[1,P({...RUN0,bs:.9,be:2})]]},
  juke:{loop:1,rate:1.6,hand:"b",keys:[[0,P({...RUN0,bs:.9,be:2})],[.5,P({lean:.1,rot:-.12,bh:.6,bk:.5,fh:-.4,fk:.8,bs:.9,be:2,fs:-.6,fe:.5})],[1,P({...RUN0,bs:.9,be:2})]]},
  stiffarm:{loop:1,rate:2.4,hand:"b",keys:[[0,P({...RUN0,bs:.9,be:2,fs:1.55,fe:0})],[.5,P({...RUN1,bs:.9,be:2,fs:1.6,fe:0})],[1,P({...RUN0,bs:.9,be:2,fs:1.55,fe:0})]]},
  tackle:{pre:.45,post:.85,keys:[[0,RUN0],[.35,P({lean:1,fs:1.5,fe:.3,bs:1.4,be:.3,fh:-.6,fk:.3})],[.7,P({rot:1.35,y:-.1,lean:.4,fs:1.5,fe:.5,bs:1.4,be:.5,bh:-.4,bk:.5,fh:-.5,fk:.4})],[1,P({rot:1.45,y:-.12,fs:1.4,fe:.6,bs:1.3,be:.6})]]},
  down:{pre:.25,post:.85,keys:[[0,RUN0],[.5,P({rot:-1.1,y:-.05,fs:2.2,fe:.4,bs:1.6,be:.5,fh:.8,fk:.4,bh:.4,bk:.5})],[1,P({rot:-1.45,y:-.12,fs:2.4,fe:.3,bs:1.8,be:.4,fh:.6,fk:.3})]]},
  kick:{pre:.45,post:.5,keys:[[0,P({lean:.1,bh:.3,bk:.3})],[.35,P({lean:-.05,fh:-.8,fk:1.4,bs:-.5,fs:.8})],[.5,P({lean:-.25,fh:1.7,fk:0,bs:-.9,be:.2,fs:1.2,fe:.2,sq:1.04})],[1,P({lean:-.1,fh:1.1,fk:.3,bs:-.6,fs:.8})]]},
  punt:{pre:.45,post:.5,hand:"f",keys:[[0,P({fs:1.3,fe:.3,bs:1.2,be:.3})],[.35,P({fs:1.2,fe:.1,fh:-.4,fk:.8})],[.5,P({lean:-.3,fh:2,fk:0,fs:2.2,fe:.2,bs:-.6,be:.3,y:.06})],[1,P({lean:-.15,fh:1.2,fk:.3,fs:1.6,fe:.3})]]},
  flag:{pre:.35,post:.45,keys:[[0,P({fs:.2,fe:.6})],[.4,P({fs:2.6,fe:1.4,lean:-.05})],[.6,P({fs:1.6,fe:.1,lean:.15})],[1,P({fs:1.3,fe:.3})]]},
  kneel:{pre:.2,post:.8,hand:"f",keys:[[0,CR],[.4,P({y:-.18,lean:.1,bh:-.2,bk:2.2,fh:1.5,fk:1.6,fs:1.1,fe:1.6})],[1,P({y:-.18,lean:.1,bh:-.2,bk:2.2,fh:1.5,fk:1.6,fs:1.1,fe:1.6})]]}};
C.CLIPS=CLIPS;
/* every step type replay.js makes, per sport, and its clip (null = no player moves for it; the ball or a mark carries it) */
const STEP_CLIPS={nba:{pass:"chestpass",catch:"catch",shoot:"jumpshot",make:"celebrate",miss:"sad",rebound:"rebound",block:"block",steal:"steal",drive:"dribble",dribble:"dribble",
    "free throw":"setshot",foul:"reach",turnover:"sad",jump:"jump",caption:"idle"},
  nfl:{snap:"snap",drop:"dropback",throw:"throw",catch:"catchHigh",run:"carry",touchdown:"celebrate",handoff:"catch",tackle:"tackle",sack:"tackle",kick:"kick",return:"carry",
    "fair catch":"catch",touchback:"idle",downed:"idle","out of bounds":"idle",intercept:"dive",incomplete:"sad",fumble:"down",recover:"dive",penalty:"flag",march:"idle",
    hold:"stance",good:"celebrate","no good":"sad",kneel:"kneel",spike:"throw",scramble:"carry",spot:"idle",caption:"idle"}};
C.STEP_CLIPS=STEP_CLIPS;
C.clipForStep=(sport,type)=>{const c=(STEP_CLIPS[sport]||{})[type];return c&&CLIPS[c]?c:null};
const STEP_EXPR={make:"happy",miss:"grimace",sack:"grimace",touchdown:"celebrate",block:"wide",intercept:"wide",penalty:"annoyed",tackle:"grimace",steal:"wide",
  dribble:"focus",drive:"focus",snap:"focus",drop:"focus",rebound:"focus","free throw":"focus",shoot:"focus",throw:"focus",catch:"open",dunk:"open",good:"happy","no good":"grimace",
  incomplete:"grimace",fumble:"wide",recover:"happy",turnover:"grimace",foul:"annoyed",kick:"focus",return:"focus",run:"focus",scramble:"focus",handoff:"focus",pass:"focus",jump:"focus",kneel:"neutral",spike:"neutral"};
C.exprForStep=(sport,type)=>STEP_EXPR[type]||"neutral";
function clipPose(name,ph){const c=CLIPS[name]||CLIPS.idle,K=c.keys;ph=c.loop?((ph%1)+1)%1:clamp(ph,0,1);
  for(let i=1;i<K.length;i++){if(ph<=K[i][0]){const a=K[i-1],b=K[i],u=ease((ph-a[0])/((b[0]-a[0])||1)),o={};for(const k in BASE)o[k]=lerp(a[1][k],b[1][k],u);return o}}return Object.assign({},K[K.length-1][1])}
C.clipPose=clipPose;

/* ======================= side view ======================= */
/* world: NBA feet (x 0..94 along the court, y 0..50 across); NFL yards (x -10..110, y 0..53.3). Depth d = y / width:
   0 is the near sideline (bottom), 1 the far one (higher up and smaller). Exact inverse for the tests. */
const SPORT={nba:{W:94,D:50,h:6.6,minW:26,maxW:96,ball:.78,back:.5,big:1.22},nfl:{W:120,x0:-10,D:53.3,h:2.25,minW:14,maxW:44,ball:.45,back:.3,big:2.35}};
const PERSP=.38;
function cam(W,H,cx,width,sp){return{W,H,cx,k:W/width,near:H*.96,back:H*((SPORT[sp]||SPORT.nba).back)}}
const side={
  scale:(c,d)=>1-PERSP*d,
  project(c,sport,x,y,z){const d=clamp(y/SPORT[sport].D,0,1),s=1-PERSP*d,gy=c.near-(c.near-c.back)*d;return[c.W/2+(x-c.cx)*c.k*s,gy-(z||0)*c.k*s,s]},
  unproject(c,sport,X,Y){const d=(c.near-Y)/(c.near-c.back),s=1-PERSP*d;return[c.cx+(X-c.W/2)/(c.k*s),d*SPORT[sport].D]}};
C.side=side;C.cam=cam;
const at=(path,t)=>root.Replay?root.Replay.actorAt({path},t):[path[0].x,path[0].y];
/* the camera at time t: frame the ball and the named players, zoom in around catches, tackles and scores, smoothed */
const ZOOM_STEPS=new Set(["catch","tackle","touchdown","make","intercept","sack","dunk","block","rebound","steal"]);
function camAt(S,t,W,H){const sp=S.sport,Q=SPORT[sp];let cx=0,wid=0,n=0;
  for(const dt of [0,-.1,-.2,-.3,-.4]){const tt=Math.max(0,t+dt),b=root.Replay.ballAt(S,tt),xs=[b[0],...S.actors.map(a=>at(a.path,tt)[0])];const lo=Math.min(...xs),hi=Math.max(...xs);
    /* with both full teams on (squads.js) the shot stays wider, like a broadcast camera */
    const mw=root.Squads?Q.minW*(sp==="nfl"?2.2:1.3):Q.minW;let w=clamp((hi-lo)*1.25+(sp==="nba"?16:12),mw,Q.maxW);if(S.steps.some(s=>ZOOM_STEPS.has(s.type)&&Math.abs(s.t-tt)<.45))w=Math.max(Q.minW,w*.8);cx+=(lo+hi)/2;wid+=w;n++}
  cx/=n;wid/=n;wid=Math.max(wid,(W/H)*(sp==="nba"?22:6.5));const x0=sp==="nba"?-2:-12,x1=sp==="nba"?96:112;cx=clamp(cx,x0+wid/2,x1-wid/2);if(x1-x0<wid)cx=(x0+x1)/2;return cam(W,H,cx,wid,sp)}
C.camAt=camAt;

/* ======================= actor state at time t ======================= */
function holderAt(S,t){let h=null;for(const e of S.ball){if(e.t0>t)break;h=e.k==="hold"?e.key:null}return h}
function actorState(S,a,t){const sp=S.sport,steps=S.steps,mine=steps.filter(s=>s.actor===a.key);let clip=null,ph=0,exprN=null;
  /* an action step of this player is underway */
  for(const s of mine){let c=C.clipForStep(sp,s.type);if(!c)continue;if(sp==="nba"&&s.type==="shoot")c=S.kind==="freeThrow"?"setshot":shotClip(S);if(sp==="nfl"&&s.type==="kick"&&a.role==="punter")c="punt";if(sp==="nfl"&&s.type==="catch"&&s.actor&&S.kind==="interception")c="dive";
    const k=CLIPS[c];if(k.loop)continue;if(t>=s.t-k.pre&&t<=s.t+k.post){clip=c;ph=(t-(s.t-k.pre))/(k.pre+k.post);exprN=s.type==="shoot"&&(c==="dunk"||c==="layup")?"open":C.exprForStep(sp,s.type);break}}
  /* reactions: the shooter after a make or miss, the ball carrier on a touchdown or tackle, the quarterback on a sack */
  if(!clip){const R=(type,role,cl,dur)=>{const s=steps.find(x=>x.type===type);if(s&&(!role||role.includes(a.role))&&t>=s.t&&t<=s.t+dur){clip=cl;ph=(t-s.t);exprN=C.exprForStep(sp,type);return true}return false};
    if(sp==="nba"){R("make",["shooter"],"celebrate",2)||R("miss",["shooter"],"sad",2)||R("block",["shooter"],"sad",2)||R("steal",["handler"],"sad",2)}
    else{R("touchdown",["receiver","rusher","returner","interceptor"],"celebrate",2)||R("sack",["passer"],"down",2)||R("incomplete",["receiver"],"sad",2)||R("good",["kicker"],"celebrate",2)||R("no good",["kicker"],"sad",2);
      const tk=steps.find(x=>x.type==="tackle");if(!clip&&tk&&t>=tk.t-.25&&a.role!=="tackler"&&holderAt(S,tk.t)===a.key){clip="down";ph=(t-(tk.t-.25))/1.1;exprN="grimace"}}
    if(clip&&CLIPS[clip].loop)ph*=CLIPS[clip].rate}
  const p0=at(a.path,Math.max(0,t-.06)),p1=at(a.path,t+.06),vx=(p1[0]-p0[0])/.12,vy=(p1[1]-p0[1])/.12,v=Math.hypot(vx,vy),hold=holderAt(S,t)===a.key;
  if(!clip){const runV=sp==="nba"?4:2.2;
    if(sp==="nba"&&hold){clip=v>runV?"dribble":"crossover";ph=t*CLIPS[clip].rate;exprN="focus"}
    else if(v>runV){clip=sp==="nfl"&&hold?(a.role==="passer"&&S.steps.some(s=>s.type==="drop"&&t>=s.t&&t<=s.t+.9)?"dropback":"carry"):sp==="nfl"&&a.role==="passer"&&S.steps.some(s=>s.type==="drop"&&t>=s.t&&t<=s.t+.9)?"dropback":"run";ph=t*CLIPS[clip].rate;exprN=hold?"focus":"neutral"}
    else{const pre=sp==="nfl"&&!S.steps.some(s=>s.type==="snap"&&t>=s.t-.05);clip=pre&&["passer","rusher","receiver","snap"].includes(a.role)?"stance":"idle";ph=t*CLIPS[clip].rate;exprN=hold?"focus":"neutral"}}
  /* facing: the way he moves, else toward the ball, else the way his team attacks */
  const b=root.Replay.ballAt(S,t),dirTeam=sp==="nba"?(S.side==="L"?-1:1)*(a.team&&S.actors[0]&&a.team!==S.actors[0].team?-1:1):(a.team===S.offense?S.dir:-(S.dir||1));
  let face=Math.abs(vx)>(sp==="nba"?2:1)?Math.sign(vx):Math.abs(b[0]-at(a.path,t)[0])>(sp==="nba"?2:1.2)&&!hold?Math.sign(b[0]-at(a.path,t)[0]):(dirTeam||1);
  if(clip==="dropback")face=S.dir||face;
  return{clip,ph,expr:exprN||"neutral",face,hold,v}}
function shotClip(S){const r=S.rim,s=S.shotSpot;if(!r||!s)return"jumpshot";const d=Math.hypot(r[0]-s[0],r[1]-s[1]);if(d<3.5)return/dunk/i.test(S.caption&&S.caption.text||"")?"dunk":"layup";return"jumpshot"}
C.actorState=actorState;
/* expression with a ~150 ms blend: the average of the last few moments */
function exprAt(S,a,t){const L=[0,.05,.1,.15].map(d=>actorState(S,a,Math.max(0,t-d)).expr);return exMix(L)}

/* ======================= drawing a character ======================= */
function drawCharacter(g,x,y,u,pose,o){/* x,y ground point (screen), u = screen px per body unit, o: face, colors, number, sport, facing, expr, look, blink, lite, name */
  const J=joints(pose),f=o.face,face=o.facing||1,sp=o.sport,c1=o.color||"#c9a227",c2=o.trim||(lum(c1)>.6?"#222":"#f2efe6"),sk=f.skin,lw=Math.max(1,u*.012);
  g.save();g.translate(x,y);g.rotate((pose.rot||0)*face*.9);g.scale(face*u,u*(pose.sq||1));
  const line=(a,b,w,col)=>{g.beginPath();g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1]);g.lineCap="round";g.strokeStyle=INK;g.lineWidth=w+lw*2/u;g.stroke();g.strokeStyle=col;g.lineWidth=w;g.stroke()};
  const shoe=(p,col)=>{g.fillStyle=col;g.beginPath();g.ellipse(p[0]+.035,p[1]-.012,.058,.03,0,0,7);g.fill();g.lineWidth=lw/u;g.strokeStyle=INK;g.stroke()};
  const pants=sp==="nfl"?(o.pants||"#e9e4d8"):c1,sock=sp==="nfl"?c1:"#f2efe6";
  /* back limbs (a shade darker) */
  line(J.hip,J.bk,.085,shade(pants,-.18));line(J.bk,J.bf,.065,shade(sp==="nfl"?sock:sk,-.18));shoe(J.bf,sp==="nfl"?"#222":"#f2efe6");
  line(J.sh,J.be,.06,shade(sp==="nfl"?c1:sk,-.18));line(J.be,J.bhand,.052,shade(sk,-.18));if(f.accessory==="sleeve"&&sp==="nba")line(J.be,J.bhand,.052,shade(c2,-.1));
  g.fillStyle=shade(sk,-.18);g.beginPath();g.arc(J.bhand[0],J.bhand[1],.035,0,7);g.fill();
  /* torso: jersey (tank top for NBA, pads for NFL) and shorts or pants */
  const hw=sp==="nfl"?.13:.1,hipW=.09;g.save();g.translate(J.hip[0],J.hip[1]);g.rotate(pose.lean);
  g.fillStyle=pants;g.beginPath();g.moveTo(-hipW,.0);g.lineTo(hipW,0);g.lineTo(hipW+.02,sp==="nba"?.16:.08);g.lineTo(-hipW-.02,sp==="nba"?.16:.08);g.closePath();g.fill();g.lineWidth=lw/u;g.strokeStyle=INK;g.stroke();
  if(sp==="nba"){g.fillStyle=c2;g.fillRect(-hipW-.02,.13,(hipW+.02)*2,.025)}
  g.fillStyle=c1;g.beginPath();g.moveTo(-hipW,.02);g.lineTo(-hw,-L.torso+.06);g.quadraticCurveTo(0,-L.torso-(sp==="nfl"?.05:0),hw,-L.torso+.06);g.lineTo(hipW,.02);g.closePath();g.fill();g.stroke();
  if(sp==="nba"){g.fillStyle=sk;g.beginPath();g.moveTo(-.05,-L.torso+.01);g.quadraticCurveTo(0,-L.torso+.08,.05,-L.torso+.01);g.fill();g.strokeStyle=c2;g.lineWidth=.012;g.beginPath();g.moveTo(-hw+.01,-L.torso+.07);g.lineTo(-hipW+.005,.0);g.moveTo(hw-.01,-L.torso+.07);g.lineTo(hipW-.005,0);g.stroke()}
  else{g.fillStyle=shade(c1,.12);g.beginPath();g.ellipse(0,-L.torso+.05,hw+.05,.06,0,Math.PI,0);g.fill();g.lineWidth=lw/u;g.strokeStyle=INK;g.stroke()}
  if(!o.lite){g.fillStyle="rgba(0,0,0,.14)";g.fillRect(.02,-L.torso+.08,hipW-.02,L.torso-.08)}
  if(o.number!=null&&o.number!==""){g.save();g.scale(1,1);g.fillStyle=c2;g.font="900 0.11px Archivo, system-ui, sans-serif";g.textAlign="center";g.textBaseline="middle";g.fillText(String(o.number),0,-L.torso/2+.01);g.restore()}
  g.restore();
  /* front leg and arm */
  line(J.hip,J.fk,.09,pants);line(J.fk,J.ff,.068,sp==="nfl"?sock:sk);shoe(J.ff,sp==="nfl"?"#111":"#fafafa");
  line(J.sh,J.fe,.064,sp==="nfl"?c1:sk);line(J.fe,J.fhand,.055,sk);if(f.accessory==="sleeve"&&sp==="nba")line(J.fe,J.fhand,.055,c2);
  g.fillStyle=sk;g.beginPath();g.arc(J.fhand[0],J.fhand[1],.038,0,7);g.fill();g.lineWidth=lw/u;g.strokeStyle=INK;g.stroke();
  /* head: cached base (skin, hair, ears, nose, beard), then live eyes, brows and mouth; NFL helmet over it */
  const hr=L.headR,bob=o.bob||0;g.save();g.translate(J.head[0],J.head[1]+bob);g.rotate(pose.tilt*.5);
  const cached=!o.nocache&&cachedHead(f,o.faceKey||"",sp==="nfl"?c1:"");
  g.save();g.scale(hr,hr);
  if(cached){g.save();g.scale(1/cached.R,1/cached.R);g.translate(-cached.ox,-cached.oy);g.drawImage(cached.c,0,0);g.restore()}
  else{if(sp==="nfl")drawHelmetBack(g,c1);drawHeadBase(g,f,{lw:.09,lite:o.lite})}
  /* features shift a little toward where he faces (three-quarter look) */
  g.save();g.translate(.12,0);drawFeatures(g,f,o.expr||EX.neutral,o.look||[0,0],o.blink,{lw:.09});g.restore();
  if(sp==="nfl")drawHelmetFront(g,c1,c2);
  g.restore();g.restore();
  g.restore();
  /* hand positions in screen space, for the ball */
  const tr=(p)=>{const r=(pose.rot||0)*face*.9,sx=p[0]*face*u,sy=p[1]*u*(pose.sq||1);return[x+sx*Math.cos(r)-sy*Math.sin(r),y+sx*Math.sin(r)+sy*Math.cos(r)]};
  return{f:tr(J.fhand),b:tr(J.bhand),head:tr([J.head[0],J.head[1]-L.headR*1.3])}}
function drawHelmetBack(g,c){g.fillStyle=c;g.beginPath();g.arc(0,-.05,1.18,Math.PI*.82,Math.PI*2.18);g.closePath();g.fill();stroke(g,.1)}
function drawHelmetFront(g,c,c2){g.fillStyle=c;g.beginPath();g.arc(0,-.05,1.18,Math.PI*1.08,Math.PI*1.92);g.quadraticCurveTo(0,-.55,-1.1,-.42);g.fill();stroke(g,.1);
  g.strokeStyle=c2||"#ddd";g.lineWidth=.12;g.beginPath();g.moveTo(-1.15,-.3);g.lineTo(1.15,-.3);g.stroke();
  g.strokeStyle="#9a9a9a";g.lineWidth=.08;g.beginPath();g.moveTo(-.85,.3);g.quadraticCurveTo(0,.42,.85,.3);g.moveTo(-.7,.78);g.quadraticCurveTo(0,.95,.7,.78);g.moveTo(0,.34);g.lineTo(0,.9);g.stroke()}
C.drawCharacter=drawCharacter;

/* ======================= scene ======================= */
let crowdC=null,crowdKey="";
function crowd(g,W,H,top,bot,sp,lite){if(lite)return;const k=W+"x"+H+sp;if(!crowdC||crowdKey!==k){crowdKey=k;if(hasDoc){crowdC=document.createElement("canvas");crowdC.width=Math.max(1,Math.round(W));crowdC.height=Math.max(1,Math.round(bot-top));const c=crowdC.getContext&&crowdC.getContext("2d");if(c&&c.fillRect)paintCrowd(c,W,bot-top,sp);else crowdC=null}}
  if(crowdC&&g.drawImage)g.drawImage(crowdC,0,top);else paintCrowd(g,W,bot-top,sp,top)}
function paintCrowd(g,W,h,sp,oy){oy=oy||0;g.fillStyle=sp==="nba"?"#17120a":"#0e130c";g.fillRect(0,oy,W,h);const cols=["#3a3226","#5a4a2e","#2e3a4a","#4a2e2e","#6b5a3a","#2f2f2f"];
  for(let r=0;r<4;r++){const y=oy+h*(.2+r*.22),s=Math.max(3,h*.08);for(let x=(r%2)*s;x<W+s;x+=s*1.6){const c=cols[(hash(x+"|"+r)%cols.length)];g.fillStyle=c;g.beginPath();g.arc(x,y,s*.55,0,7);g.fill();g.fillRect(x-s*.7,y+s*.4,s*1.4,s*.9)}}
  g.fillStyle="rgba(201,162,39,.55)";g.fillRect(0,oy+h-3,W,3)}
function poly(g,c,sp,pts,z){g.beginPath();pts.forEach((p,i)=>{const q=side.project(c,sp,p[0],p[1],z||0);i?g.lineTo(q[0],q[1]):g.moveTo(q[0],q[1])})}
function drawCourt(g,c,o){const sp="nba";g.fillStyle="#b9844a";poly(g,c,sp,[[-6,0],[100,0],[100,50],[-6,50]]);g.fill();
  if(!o.lite){/* wood planks */g.strokeStyle="rgba(90,50,20,.22)";g.lineWidth=1;for(let y=2;y<50;y+=2.5){poly(g,c,sp,[[-6,y],[100,y]]);g.stroke()}const gr=g.createLinearGradient?g.createLinearGradient(0,c.back,0,c.near):null;if(gr&&gr.addColorStop){gr.addColorStop(0,"rgba(0,0,0,.25)");gr.addColorStop(1,"rgba(255,220,160,.08)");g.fillStyle=gr;poly(g,c,sp,[[-6,0],[100,0],[100,50],[-6,50]]);g.fill()}}
  g.strokeStyle="rgba(255,255,255,.85)";g.lineWidth=Math.max(1.2,c.k*.12);const ln=pts=>{poly(g,c,sp,pts);g.stroke()};
  ln([[0,0],[94,0],[94,50],[0,50],[0,0]]);ln([[47,0],[47,50]]);
  const circ=(cx,cy,r,a0,a1)=>{const P=[];for(let i=0;i<=28;i++){const a=a0+(a1-a0)*i/28;P.push([cx+Math.cos(a)*r,cy+Math.sin(a)*r])}return P};ln(circ(47,25,6,0,Math.PI*2));
  for(const [bx,d] of [[5.25,1],[88.75,-1]]){const base=d>0?0:94;g.fillStyle="rgba(201,162,39,.35)";poly(g,c,sp,[[base,17],[base+d*19,17],[base+d*19,33],[base,33]]);g.fill();ln([[base,17],[base+d*19,17],[base+d*19,33],[base,33]]);
    ln(circ(base+d*19,25,6,-Math.PI/2,Math.PI/2).map(p=>[base+d*19+(p[0]-(base+d*19))*d,p[1]]));
    const a0=Math.atan2(22,Math.sqrt(23.75**2-22**2)),cx=bx+d*Math.sqrt(23.75**2-22**2);ln([[base,3],[cx,3]]);ln([[base,47],[cx,47]]);
    const arc=[];for(let i=0;i<=30;i++){const a=-a0+2*a0*i/30;arc.push([bx+d*Math.cos(a)*23.75,25+Math.sin(a)*23.75])}ln(arc)}}
/* hoop at one end: stanchion, backboard, rim (ellipse), net that swishes */
function drawHoop(g,c,bx,d,o){const sp="nba",p=(x,y,z)=>side.project(c,sp,x,y,z);const base=p(bx-d*4.5,25,0),top=p(bx-d*4.5,25,12.5),bb0=p(bx-d*1.25,22,9),bb1=p(bx-d*1.25,28,13.5);
  g.strokeStyle="#333";g.lineWidth=Math.max(2,c.k*.5);g.beginPath();g.moveTo(base[0],base[1]);g.lineTo(top[0],top[1]);g.lineTo(bb0[0],top[1]);g.stroke();
  const bw=Math.abs(bb1[0]-bb0[0])+c.k*1.2,bh=Math.abs(bb1[1]-bb0[1]);g.fillStyle="rgba(240,240,240,.85)";g.fillRect(bb0[0]-bw/2,bb1[1],bw,bh);g.strokeStyle=INK;g.lineWidth=1.5;g.strokeRect(bb0[0]-bw/2,bb1[1],bw,bh);
  g.strokeStyle="#c0392b";g.strokeRect(bb0[0]-bw*.22,bb1[1]+bh*.45,bw*.44,bh*.38);
  const r=p(bx,25,10),rw=c.k*.75*r[2]*1.5,shake=o.shake||0;g.strokeStyle="rgba(255,255,255,.75)";g.lineWidth=1;const sw=o.swish||0;
  for(let i=0;i<=6;i++){const u=i/6,x0=r[0]-rw+2*rw*u;g.beginPath();g.moveTo(x0,r[1]+shake);g.quadraticCurveTo(lerp(x0,r[0],.5)+Math.sin(sw*9+i)*rw*.25*sw,r[1]+c.k*1.1+shake,lerp(x0,r[0],.45),r[1]+c.k*1.7*(1-sw*.25)+shake);g.stroke()}
  g.strokeStyle="#e8742a";g.lineWidth=Math.max(2,c.k*.22);g.beginPath();g.ellipse(r[0],r[1]+shake,rw,rw*.28,0,0,7);g.stroke();return r}
function drawField(g,c,S,o){const sp="nfl",T=S.teams||{},p=(x,y,z)=>side.project(c,sp,x,y,z);g.fillStyle="#2f6b2a";poly(g,c,sp,[[-12,0],[112,0],[112,53.3],[-12,53.3]]);g.fill();
  if(!o.lite)for(let x=0;x<100;x+=10){g.fillStyle="rgba(255,255,255,.05)";poly(g,c,sp,[[x,0],[x+5,0],[x+5,53.3],[x,53.3]]);g.fill()}
  g.fillStyle=T.homeColor||"#7a1f1f";poly(g,c,sp,[[-10,0],[0,0],[0,53.3],[-10,53.3]]);g.fill();g.fillStyle=T.awayColor||"#1f4f7a";poly(g,c,sp,[[100,0],[110,0],[110,53.3],[100,53.3]]);g.fill();
  g.fillStyle="rgba(255,255,255,.85)";g.textAlign="center";g.textBaseline="middle";const ez=(x,txt)=>{const q=p(x,26.65,0);g.font=`900 ${Math.max(10,c.k*3.2)}px Archivo, system-ui, sans-serif`;g.fillText(txt||"",q[0],q[1])};ez(-5,T.homeAb);ez(105,T.awayAb);
  g.strokeStyle="rgba(255,255,255,.8)";g.lineWidth=Math.max(1,c.k*.12);for(let x=0;x<=100;x+=5){poly(g,c,sp,[[x,0],[x,53.3]]);g.stroke()}poly(g,c,sp,[[-10,0],[110,0],[110,53.3],[-10,53.3],[-10,0]]);g.stroke();
  g.fillStyle="rgba(255,255,255,.85)";g.font=`800 ${Math.max(9,c.k*1.8)}px Archivo, system-ui, sans-serif`;for(let x=10;x<100;x+=10){const q=p(x,7,0);g.fillText(String(x<=50?x:100-x),q[0],q[1])}
  const stripe=(x,col)=>{if(x==null||x<=0||x>=100)return;g.strokeStyle=col;g.lineWidth=Math.max(2.5,c.k*.45);poly(g,c,sp,[[x,0],[x,53.3]]);g.stroke()};stripe(S.los,"#3d7bff");stripe(S.firstDown,"#f5c518");
  for(const gx of [-10,110]){const b=p(gx,26.65,0),cb=p(gx,26.65,3.3),u0=p(gx,23.6,3.3),u1=p(gx,29.7,3.3),t0=p(gx,23.6,10),t1=p(gx,29.7,10);g.strokeStyle="#f5c518";g.lineWidth=Math.max(2,c.k*.35);
    g.beginPath();g.moveTo(b[0],b[1]);g.lineTo(cb[0],cb[1]);g.moveTo(u0[0],u0[1]);g.lineTo(u1[0],u1[1]);g.moveTo(u0[0],u0[1]);g.lineTo(t0[0],t0[1]);g.moveTo(u1[0],u1[1]);g.lineTo(t1[0],t1[1]);g.stroke()}}

/* ======================= one frame ======================= */
const QUAL={level:0};C.quality=QUAL;
function drawFrame(g,W,H,S,t,o){o=o||{};const pr=o.dpr||1,lite=(o.quality!=null?o.quality:QUAL.level)>=1;g.setTransform(pr,0,0,pr,0,0);if(g.clearRect)g.clearRect(0,0,W,H);
  /* o.reserve: pixels kept free at the bottom for the scorebug; the scene is framed above them */
  const sp=S.sport==="nfl"?"nfl":"nba",res=o.reserve||0,c=camAt(S,t,W,H-res),Q=SPORT[sp];if(res)c.near=H-res-2;g.fillStyle="#0b0906";g.fillRect(0,0,W,H);crowd(g,W,H,0,c.back,sp,lite);
  if(sp==="nba")drawCourt(g,c,{lite});else drawField(g,c,S,{lite});
  /* marks that change the scene: swish on makes, rim shake on misses */
  const mk=S.marks.find(m=>m.type==="make"&&t>=m.t0&&t<=m.t0+.8),ms=S.marks.find(m=>m.type==="miss"&&t>=m.t0&&t<=m.t0+.5);
  const rims={};if(sp==="nba")for(const [bx,d] of [[5.25,1],[88.75,-1]])rims[bx]=drawHoop(g,c,bx,d,{swish:mk&&Math.abs(mk.x-bx)<5?Math.sin((t-mk.t0)/.8*Math.PI):0,shake:ms&&Math.abs(ms.x-bx)<5?Math.sin((t-ms.t0)*40)*c.k*.15*(1-(t-ms.t0)/.5):0});
  /* players and ball, far ones first */
  /* with both full teams on, players are drawn a little smaller so 22 fit */
  const u0=c.k*Q.h*Q.big*(root.Squads&&!o.noSquads?(sp==="nfl"?.74:.88):1),items=[];
  const states=S.actors.map(a=>{const w=at(a.path,t),st=actorState(S,a,t),pose=clipPose(st.clip,st.ph),q=side.project(c,sp,w[0],w[1],0);return{a,w,st,pose,q}});
  states.forEach(x=>items.push({d:x.w[1],draw:()=>drawActor(g,c,S,x,t,u0,lite)}));
  /* the rest of both teams (squads.js): generic faces, no name tags; cheaper far from the ball; fewer on slow devices */
  if(root.Squads&&!o.noSquads){const bw=root.Replay.ballAt(S,t),cap=(o.quality!=null?o.quality:QUAL.level)>=1?(sp==="nfl"?10:6):99;let bg=root.Squads.at(S,t);
    if(cap<bg.length)bg=bg.map(p=>({p,d:Math.hypot(p.x-bw[0],p.y-bw[1])})).sort((a,b)=>a.d-b.d).slice(0,cap).map(x=>x.p);
    const far=sp==="nfl"?15:30;bg.forEach(p=>{const q=side.project(c,sp,p.x,p.y,0);if(q[0]<-60||q[0]>W+60)return;items.push({d:p.y,draw:()=>drawBg(g,c,S,p,q,t,u0,Math.hypot(p.x-bw[0],p.y-bw[1])>far||lite,bw)})});C.lastBg=bg.length}
  const ballW=root.Replay.ballAt(S,t);items.push({d:ballW[1]-.01,draw:()=>drawBall(g,c,S,t,states,u0,lite)});
  items.sort((a,b)=>b.d-a.d).forEach(it=>it.draw());
  /* dust on tackles and sacks */
  const tk=S.steps.find(s=>(s.type==="tackle"||s.type==="sack")&&t>=s.t&&t<=s.t+.7);if(tk&&!lite){const who=S.actors.find(a=>a.key===tk.actor);if(who){const w=at(who.path,t),q=side.project(c,sp,w[0],w[1],0),u=(t-tk.t)/.7;g.fillStyle=`rgba(200,180,140,${.5*(1-u)})`;for(let i=0;i<7;i++){const a=i/7*Math.PI;g.beginPath();g.arc(q[0]+Math.cos(a)*c.k*(1+u*2.5)*(i%2?1:-1),q[1]-Math.sin(a)*c.k*u*1.2,c.k*.35*(1-u*.5),0,7);g.fill()}}}
  /* thrown flag on penalties */
  const fl=S.marks.find(m=>m.type==="flag"&&t>=m.t0&&t<=m.t1);if(fl){const u=clamp((t-fl.t0)/.6,0,1),q=side.project(c,sp,fl.x,fl.y,lerp(4,0,u)+Math.sin(u*Math.PI)*2);g.fillStyle="#f5d90a";g.save();g.translate(q[0],q[1]);g.rotate(u*8);g.fillRect(-c.k*.5,-c.k*.3,c.k,c.k*.6);g.restore()}
  /* text flashes from the script (+3, Blocked, Touchdown ...) */
  S.marks.forEach(m=>{if(t<m.t0||t>m.t1||!m.label)return;const u=(t-m.t0)/((m.t1-m.t0)||1),q=side.project(c,sp,m.x,m.y,(sp==="nba"?14:4));g.globalAlpha=1-u*.7;
    g.fillStyle=m.type==="make"||m.type==="touchdown"||m.type==="good"?"#f5c518":m.type==="flag"?"#f5d90a":"#f2efe6";g.font=`900 ${Math.max(14,Math.min(30,c.k*(sp==="nba"?2.2:3.2)))}px Archivo, system-ui, sans-serif`;g.textAlign="center";g.textBaseline="bottom";
    g.lineWidth=3;g.strokeStyle=INK;if(g.strokeText)g.strokeText(m.label,q[0],q[1]-u*14);g.fillText(m.label,q[0],q[1]-u*14);g.globalAlpha=1});
  C.lastTags=states.filter(x=>x.tag).map(x=>({rect:x.tag,key:faceKey(S,x.a),label:x.a.label,sport:sp}));
  /* screen points the scorebug must not cover: each named player's feet and the ball */
  const pts=states.filter(x=>x.a.label).map(x=>[x.q[0],x.q[1]]);const bs=ballScreen(c,S,t,states,u0);if(bs&&bs.p)pts.push([bs.p[0],bs.p[1]]);
  return{cam:c,states,pts}}
/* a background player: the rig with a plain pose (set, blocking, running or standing), a generic face, no expressions.
   Far from the ball he comes from a cached sprite (one per team color, pose frame, facing and size). */
const SPR=new Map();
function bgPose(S,p,t){const sp=S.sport,spd=Math.hypot(p.vx,p.vy),h=hash(p.key)%1000/1000;
  if(p.kneel)return["kneel",0];if(p.set&&sp==="nfl")return["stance",0];if(p.eng)return["stiffarm",.45+Math.sin(t*6+h*9)*.08];
  if(spd>(sp==="nfl"?1.2:3))return["run",((t*(sp==="nfl"?1.6:1.3)*Math.min(1.6,spd/(sp==="nfl"?6:12))+h)%1+1)%1];return["idle",((t*.5+h)%1)]}
function drawBg(g,c,S,p,q,t,u0,cheap,bw){const sp=S.sport,u=u0*q[2],[clip,ph]=bgPose(S,p,t),pose=clipPose(clip,ph),face=Math.abs(p.vx)>.6?Math.sign(p.vx):(bw[0]>=p.x?1:-1);
  g.fillStyle="rgba(0,0,0,.3)";g.beginPath();g.ellipse(q[0],q[1],u*.18,u*.045,0,0,7);g.fill();
  const f=genFace("bg|"+p.team+"|"+p.key);f.facial="none";
  if(cheap&&hasDoc){const fr=clip==="run"?Math.floor(ph*8)%8:clip==="idle"?0:Math.round(ph*4),uB=Math.max(8,Math.round(u/6)*6),k=[p.color,clip,fr,face,uB,sp,f.skin,f.hair,f.hairColor].join("|");let sprt=SPR.get(k);
    if(!sprt){if(SPR.size>400)SPR.clear();const cv=document.createElement("canvas");const Wd=Math.ceil(uB*1.3),Hd=Math.ceil(uB*1.7);cv.width=Wd;cv.height=Hd;const gg=cv.getContext&&cv.getContext("2d");
      if(gg&&gg.setTransform){drawCharacter(gg,Wd/2,Hd-2,uB,clipPose(clip,clip==="run"?(fr+.5)/8:ph),{face:f,faceKey:"bg|"+p.team,color:p.color,sport:sp,facing:face,expr:EX.neutral,look:[0,0],blink:false,lite:true,nocache:false});sprt={cv,Wd,Hd,uB};SPR.set(k,sprt)}}
    if(sprt){const sc=u/sprt.uB;g.drawImage(sprt.cv,q[0]-sprt.Wd/2*sc,q[1]-(sprt.Hd-2)*sc,sprt.Wd*sc,sprt.Hd*sc);return}}
  drawCharacter(g,q[0],q[1],u,pose,{face:f,faceKey:"bg|"+p.team,color:p.color,sport:sp,facing:face,expr:EX.neutral,look:[0,0],blink:false,lite:true})}
function drawActor(g,c,S,x,t,u0,lite){const sp=S.sport,a=x.a,q=x.q,u=u0*q[2],f=faceFor(faceKey(S,a));
  /* named players: a soft gold glow at the feet, then the shadow */
  if(a.label&&!lite&&g.createRadialGradient){const gr=g.createRadialGradient(q[0],q[1],0,q[0],q[1],u*.34);if(gr&&gr.addColorStop){gr.addColorStop(0,"rgba(245,215,122,.42)");gr.addColorStop(1,"rgba(245,215,122,0)");g.fillStyle=gr;g.beginPath();g.ellipse(q[0],q[1],u*.34,u*.1,0,0,7);g.fill()}}
  /* shadow */g.fillStyle="rgba(0,0,0,.35)";g.beginPath();g.ellipse(q[0],q[1],u*.2*(1-Math.min(.5,x.pose.y*.6)),u*.05,0,0,7);g.fill();
  const b=root.Replay.ballAt(S,t),bq=side.project(c,sp,b[0],b[1],b[2]),hq=[q[0],q[1]-u*.85],look=[(bq[0]-hq[0])/(u*2)*(x.st.face||1),(bq[1]-hq[1])/(u*2)];
  const blink=(t+hash(a.key)%400/100)%3.7<.12,bob=x.st.clip==="run"||x.st.clip==="carry"||x.st.clip==="dribble"?Math.sin(x.st.ph*Math.PI*4)*.015:0;
  const r=drawCharacter(g,q[0],q[1],u,x.pose,{face:f,faceKey:faceKey(S,a),color:a.color,sport:sp,facing:x.st.face,expr:exprAt(S,a,t),look,blink,bob,number:a.jersey,lite});x.hands=r;
  /* name tag above the head */
  const tag=(a.label||"")+(a.jersey?" #"+a.jersey:"");if(tag){g.font=`800 ${Math.max(9,Math.min(13,u*.085))}px Archivo, system-ui, sans-serif`;g.textAlign="center";g.textBaseline="bottom";const w=(g.measureText?g.measureText(tag).width:tag.length*6)+8,hh=Math.max(12,Math.min(17,u*.12));
    g.fillStyle="rgba(0,0,0,.65)";g.fillRect(r.head[0]-w/2,r.head[1]-hh-2,w,hh);g.fillStyle="#f2efe6";g.fillText(tag,r.head[0],r.head[1]-3);x.tag=[r.head[0]-w/2,r.head[1]-hh-2,w,hh]}}
function faceKey(S,a){return S.sport==="nba"?(a.id?C.keyNba(a.id):"nba:"+a.label):C.keyNfl(a.team,a.label)}
C.faceKeyOf=faceKey;
/* the ball: in the holder's hand (bouncing on a dribble), or flying from the hand that released it to its target */
function handOf(x){if(!x||!x.hands)return null;const c=CLIPS[x.st.clip],h=c&&c.hand==="b"?x.hands.b:x.hands.f;return h}
function ballScreen(c,S,t,states,u0){const sp=S.sport,Q=SPORT[sp];let i=-1;for(let k=0;k<S.ball.length;k++){if(S.ball[k].t0<=t)i=k;else break}
  const E=S.ball[i],byKey=k=>states.find(x=>x.a.key===k);
  if(E&&E.k==="hold"){const x=byKey(E.key),h=handOf(x);if(h){/* dribble: the ball goes floor to hand in time with the arm */if(sp==="nba"&&(x.st.clip==="dribble"||x.st.clip==="crossover")){const ph=(x.st.ph%1+1)%1,bounce=Math.abs(Math.cos(ph*Math.PI)),fy=x.q[1];return{p:[h[0]+u0*x.q[2]*.03,lerp(fy-u0*x.q[2]*.02,h[1],bounce)],held:E.key,dribble:true}}return{p:h,held:E.key}}}
  if(E&&E.k==="fly"){const u=E.t1>E.t0?clamp((t-E.t0)/(E.t1-E.t0),0,1):1;let A=side.project(c,sp,E.from[0],E.from[1],E.from[2]),B=side.project(c,sp,E.to[0],E.to[1],E.to[2]);
    const prev=S.ball[i-1],next=S.ball[i+1];if(prev&&prev.k==="hold"){const x=byKey(prev.key);const hx=x&&handAtTime(c,S,x.a,E.t0,u0);if(hx)A=hx}
    if(next&&next.k==="hold"&&Math.abs(next.t0-E.t1)<.06){const x=byKey(next.key);const hx=x&&handAtTime(c,S,x.a,E.t1,u0);if(hx)B=hx}
    const s=lerp(A[2]||1,B[2]||1,u),arc=4*E.z*u*(1-u)*c.k*s;return{p:[lerp(A[0],B[0],u),lerp(A[1],B[1],u)-arc],fly:true,u}}
  const w=root.Replay.ballAt(S,t);return{p:side.project(c,sp,w[0],w[1],w[2])}}
/* where a player's ball hand is at time t (draws nothing) */
function handAtTime(c,S,a,t,u0){const w=at(a.path,t),st=actorState(S,a,t),pose=clipPose(st.clip,st.ph),q=side.project(c,S.sport,w[0],w[1],0),u=u0*q[2],J=joints(pose),cl=CLIPS[st.clip],hp=cl&&cl.hand==="b"?J.bhand:J.fhand,r=(pose.rot||0)*st.face*.9,sx=hp[0]*st.face*u,sy=hp[1]*u*(pose.sq||1);
  return[q[0]+sx*Math.cos(r)-sy*Math.sin(r),q[1]+sx*Math.sin(r)+sy*Math.cos(r),q[2]]}
C.handAtTime=handAtTime;C.ballScreen=ballScreen;
function drawBall(g,c,S,t,states,u0,lite){const sp=S.sport,Q=SPORT[sp],w=root.Replay.ballAt(S,t),gq=side.project(c,sp,w[0],w[1],0),B=ballScreen(c,S,t,states,u0),r=Math.max(3,c.k*Q.ball*.5*gq[2]*(sp==="nba"?1.3:1.6));
  g.fillStyle="rgba(0,0,0,.3)";g.beginPath();g.ellipse(gq[0],gq[1],r*1.1,r*.35,0,0,7);g.fill();
  if(B.fly&&!lite){/* motion trail */for(let k=1;k<=4;k++){const tt=t-k*.035;if(tt<0)break;const p=ballScreen(c,S,tt,states,u0).p;g.globalAlpha=.25-k*.05;g.fillStyle=sp==="nba"?"#e87a1e":"#8a4b1f";g.beginPath();g.arc(p[0],p[1],r*(1-k*.12),0,7);g.fill()}g.globalAlpha=1}
  g.fillStyle=sp==="nba"?"#e87a1e":"#8a4b1f";g.beginPath();if(sp==="nba")g.arc(B.p[0],B.p[1],r,0,7);else g.ellipse(B.p[0],B.p[1],r*1.35,r*.85,-.3,0,7);g.fill();g.lineWidth=1.2;g.strokeStyle=INK;g.stroke();
  if(sp==="nba"&&!lite){g.beginPath();g.moveTo(B.p[0]-r,B.p[1]);g.lineTo(B.p[0]+r,B.p[1]);g.moveTo(B.p[0],B.p[1]-r);g.lineTo(B.p[0],B.p[1]+r);g.stroke()}
  if(sp==="nfl"){g.strokeStyle="#fff";g.lineWidth=1;g.beginPath();g.moveTo(B.p[0]-r*.4,B.p[1]);g.lineTo(B.p[0]+r*.4,B.p[1]);g.stroke()}}
C.drawFrame=drawFrame;
/* for tests: draw a frame on a no-op canvas and report where the ball and each player's hands are on screen */
const NOOP=()=>{let n=0;const o=new Proxy({},{get:(t,k)=>k==="_calls"?n:k in t?t[k]:(typeof k==="string"?(...a)=>{n++;return k==="measureText"?{width:20}:k==="createLinearGradient"?{addColorStop(){}}:undefined}:undefined),set:(t,k,v)=>(t[k]=v,true)});return o};
C.noopCtx=NOOP;
C.inspect=(S,t,W,H)=>{W=W||390;H=H||219;const g=NOOP(),r=drawFrame(g,W,H,S,t,{}),sp=S.sport==="nfl"?"nfl":"nba",u0=r.cam.k*SPORT[sp].h*SPORT[sp].big,b=ballScreen(r.cam,S,t,r.states,u0);
  const hands={};r.states.forEach(x=>{hands[x.a.key]={f:x.hands&&x.hands.f,b:x.hands&&x.hands.b,hold:handOf(x),clip:x.st.clip,expr:x.st.expr}});return{ball:b,hands,cam:r.cam,calls:g._calls,u0}};

/* ======================= gallery: every clip and expression ======================= */
const GCLIPS={nba:["idle","run","dribble","crossover","jump","jumpshot","setshot","layup","dunk","chestpass","bouncepass","catch","rebound","block","steal","reach","celebrate","sad"],
  nfl:["stance","snap","dropback","throw","catchHigh","dive","juke","stiffarm","carry","tackle","down","kick","punt","celebrate","flag","kneel"]};
C.GALLERY_CLIPS=GCLIPS;
const CLIP_NAMES={reach:"reach (foul)",catchHigh:"catch (reaching)",dive:"catch (diving)",carry:"run with the ball",down:"tackled",chestpass:"chest pass",bouncepass:"bounce pass",jumpshot:"jump shot",setshot:"set shot"};
/* one gallery tile frame: a player doing a clip in place, the ball in his hand where the clip has one */
function galleryFrame(g,W,H,sp,clip,t,o){o=o||{};g.setTransform(o.dpr||1,0,0,o.dpr||1,0,0);g.fillStyle=sp==="nba"?"#2a1d10":"#14301a";g.fillRect(0,0,W,H);g.fillStyle=sp==="nba"?"#b9844a":"#2f6b2a";g.fillRect(0,H*.84,W,H*.16);
  /* sized so a dunk or a jump stays inside the tile */
  const c=CLIPS[clip],ph=c.loop?t*c.rate:(t%1.6)/1.6,pose=clipPose(clip,ph),u=Math.min(H*.44,W*.62),key=o.faceKey||(sp+":gallery:"+clip),f=faceFor(key);
  g.fillStyle="rgba(0,0,0,.35)";g.beginPath();g.ellipse(W/2,H*.86,u*.2,u*.05,0,0,7);g.fill();
  const ex=o.expr?EX[o.expr]:EX[STEP_EXPR[Object.keys(STEP_CLIPS[sp]).find(k=>STEP_CLIPS[sp][k]===clip)]||"neutral"]||EX.neutral;
  const r=drawCharacter(g,W/2,H*.86,u,pose,{face:f,faceKey:key,color:o.color||(sp==="nba"?"#c9a227":"#7a1f1f"),sport:sp,facing:1,expr:ex,look:[.5,0],blink:(t%3.4)<.12,number:o.number||"7",lite:o.lite});
  if(c.hand&&!/celebrate|sad/.test(clip)){const h=c.hand==="b"?r.b:r.f;g.fillStyle=sp==="nba"?"#e87a1e":"#8a4b1f";g.beginPath();if(sp==="nba")g.arc(h[0],h[1],u*.05,0,7);else g.ellipse(h[0],h[1],u*.065,u*.04,-.3,0,7);g.fill();g.strokeStyle=INK;g.lineWidth=1;g.stroke()}
  return r}
C.galleryFrame=galleryFrame;
function exprFrame(g,W,H,expr,t,o){o=o||{};g.setTransform(o.dpr||1,0,0,o.dpr||1,0,0);g.fillStyle="#141210";g.fillRect(0,0,W,H);const f=faceFor(o.faceKey||"gallery:face"),s=Math.min(W,H)*.34;
  g.save();g.translate(W/2,H*.52);g.scale(s,s);drawHeadBase(g,f,{lw:.07});g.save();g.translate(.1,0);drawFeatures(g,f,EX[expr],[Math.sin(t*1.3)*.8,0],(t%3.1)<.12,{lw:.07});g.restore();g.restore()}
C.exprFrame=exprFrame;
const escH=s=>String(s==null?"":s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
function gallery(host){host.innerHTML=`<div class="cg"><p class="hint">Every animation and expression the replays use, looping. Tap Edit face to change how a player looks.</p>
    ${["nba","nfl"].map(sp=>`<div class="cg-h">${sp.toUpperCase()} clips</div><div class="cg-grid">${GCLIPS[sp].map(cl=>`<div class="cg-t"><canvas data-cg="${sp}|${cl}"></canvas><span>${escH(CLIP_NAMES[cl]||cl)}</span><button class="cg-e" data-faceedit="${sp}:gallery:${cl}|${escH(CLIP_NAMES[cl]||cl)} player|${sp}">Edit face</button></div>`).join("")}</div>`).join("")}
    <div class="cg-h">Expressions</div><div class="cg-grid">${Object.keys(EX).map(e=>`<div class="cg-t"><canvas data-ce="${e}"></canvas><span>${e}</span></div>`).join("")}</div></div>`;
  const cvs=[...host.querySelectorAll("canvas")],dpr=Math.min(2,(typeof devicePixelRatio!=="undefined"&&devicePixelRatio)||1);
  cvs.forEach(cv=>{const w=cv.parentNode.clientWidth||110,h=Math.round(w*1.05);cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr);cv.style.width="100%";cv.style.aspectRatio=w+"/"+h;cv._w=w;cv._h=h;cv._g=cv.getContext&&cv.getContext("2d")});
  let raf=null,dead=false,t0=null,last=0;const stats={frames:0,sum:0,worst:0};
  const frame=ts=>{raf=null;if(dead)return;if(t0==null)t0=ts;const t=(ts-t0)/1000;
    if(typeof document==="undefined"||!document.hidden){const a=(typeof performance!=="undefined"?performance.now():Date.now());
      cvs.forEach(cv=>{if(!cv._g||!cv.isConnected)return;const r=cv.getBoundingClientRect?cv.getBoundingClientRect():{bottom:1,top:0};if(r.bottom<0||r.top>((typeof innerHeight!=="undefined"&&innerHeight)||2000))return;
        try{if(cv.dataset.cg){const [sp,cl]=cv.dataset.cg.split("|");galleryFrame(cv._g,cv._w,cv._h,sp,cl,t,{dpr})}else exprFrame(cv._g,cv._w,cv._h,cv.dataset.ce,t,{dpr})}catch(e){}});
      const d=(typeof performance!=="undefined"?performance.now():Date.now())-a;stats.frames++;stats.sum+=d;stats.worst=Math.max(stats.worst,d)}
    if(typeof requestAnimationFrame==="function")raf=requestAnimationFrame(frame)};
  if(typeof requestAnimationFrame==="function")raf=requestAnimationFrame(frame);
  return{stats,stop(){dead=true;if(raf&&typeof cancelAnimationFrame==="function")cancelAnimationFrame(raf)}}}
C.gallery=gallery;

/* ======================= face editor ======================= */
function openEditor(key,name,sport){if(!hasDoc)return null;let sh=document.getElementById("faceSheet");
  if(!sh){sh=document.createElement("div");sh.className="sheet";sh.id="faceSheet";document.body.appendChild(sh)}
  let f=faceFor(key);const orig=JSON.stringify(f);
  const draw=()=>{const cv=sh.querySelector("canvas.fe-cv");if(!cv||!cv.getContext)return;const g=cv.getContext("2d");if(!g||!g.setTransform)return;const dpr=Math.min(2,devicePixelRatio||1),W=cv.clientWidth||300,H=Math.round(W*.75);cv.width=W*dpr;cv.height=H*dpr;cv.style.height=H+"px";
    g.setTransform(dpr,0,0,dpr,0,0);g.fillStyle="#141210";g.fillRect(0,0,W,H);g.fillStyle="#b9844a";g.fillRect(0,H*.85,W,H*.15);
    drawCharacter(g,W*.28,H*.92,H*.62,clipPose("idle",0),{face:f,nocache:true,color:"#c9a227",sport:sport==="nfl"?"nfl":"nba",facing:1,expr:EX.happy,look:[.3,0],number:""});
    g.save();g.translate(W*.72,H*.45);const s=H*.27;g.scale(s,s);drawHeadBase(g,f,{lw:.07});g.save();g.translate(.1,0);drawFeatures(g,f,EX.neutral,[0,0],false,{lw:.07});g.restore();g.restore()};
  const L0=lookFor(key),opts=k=>{const base=PARTS[k].slice();const m=L0&&(k==="skin"?L0.skin:k==="hairColor"?L0.hairColor:null);if(isHex(m))base.unshift(m);if(HEXOK.has(k)&&isHex(f[k])&&!base.includes(f[k]))base.unshift(f[k]);return base};
  const row=k=>`<div class="fe-r"><b>${LABELS[k]}${L0&&(k==="skin"&&L0.skin||k==="hairColor"&&L0.hairColor)?" (first: matched to his photo)":""}</b><div class="fe-o">${opts(k).map(v=>/^#/.test(v)?`<button class="fe-c${f[k]===v?" on":""}" data-fe="${k}|${v}" style="background:${v}" aria-label="${LABELS[k]} ${v}"></button>`:`<button class="fe-b${f[k]===v?" on":""}" data-fe="${k}|${v}">${escH(v==="manbun"?"man bun":v)}</button>`).join("")}</div></div>`;
  const render=()=>{sh.innerHTML=`<div class="sheet-bg" data-feclose="1"></div><div class="sheet-in"><div class="sheet-h"><div><div class="eyebrow">Edit face</div><h2>${escH(name||"Player")}</h2></div><button class="x" data-feclose="1">×</button></div>
    <canvas class="fe-cv" style="width:100%"></canvas><div class="fe-act"><button class="addbtn" data-fesave="1">Save</button><button class="act-b" data-ferand="1">Randomize</button><button class="act-b" data-fereset="1">Reset to default</button></div>
    ${Object.keys(PARTS).map(row).join("")}<p class="hint">Saved on this phone and synced to your account when you're signed in. Edited faces show everywhere this player appears.</p></div>`;draw()};
  sh.onclick=e=>{const b=e.target.closest("[data-fe]");if(b){const [k,v]=b.dataset.fe.split("|");f={...f,[k]:v};render();return}
    if(e.target.closest("[data-ferand]")){f=genFace(key+":"+Math.random());render();return}
    if(e.target.closest("[data-fereset]")){faces.reset(key);f=faceFor(key);render();if(typeof toast==="function")toast("Back to the default face");return}
    if(e.target.closest("[data-fesave]")){faces.save(key,f);sh.classList.remove("on");if(typeof toast==="function")toast("Face saved");return}
    if(e.target.closest("[data-feclose]"))sh.classList.remove("on")};
  render();sh.classList.add("on");return{sheet:sh,get face(){return f},key}}
C.openEditor=openEditor;
if(hasDoc)document.addEventListener("click",e=>{const b=e.target.closest("[data-faceedit]");if(!b)return;e.preventDefault();const [k,n,s]=b.dataset.faceedit.split("|");openEditor(k,n,s||"nba")});

root.Cartoon=C;if(typeof module!=="undefined")module.exports=C})(typeof window!=="undefined"?window:globalThis);
