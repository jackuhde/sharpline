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
  hair:["buzz","fade","taper","waves","twists","braids","cornrows","locs","afro","hightop","mohawk","ponytail","shaggy","curly","curlytop","manbun","long","flattop","receding","bald","baldstubble",
    "crew","caesar","sidepart","slickback","quiff","spiky","crop","frohawk","design","freeform","shortlocs","locsup","coils","minifro","bleached","dyedtips","mullet","surfer","curtains","messy","combover","undercut","topknot","braidsup","twisttop","dreadhawk","horseshoe","bowl","pompadour","shortwavy","centertwists"],
  hairColor:["#151110","#3a2416","#6b4423","#a0642f","#d9b061","#8c8c8c","#b8412c"],
  facial:["none","stubble","chinstrap","beard","beardLong","goatee","mustache","soulpatch"],
  brows:["straight","arched","thick","angled"],
  eyes:["round","almond","sleepy"],
  accessory:["none","headband","sleeve","goggles","mouthguard"]};
C.PARTS=PARTS;
/* sliders and the beard's own color (kept apart from PARTS: they are numbers 0 to 1 and a color) */
const SLIDE={hairLen:"Hair length",beardDensity:"Beard density",browThick:"Eyebrow thickness"};C.SLIDE=SLIDE;
const LABELS={centertwists:"center-part twists",sidepart:"side part",slickback:"slicked back",frohawk:"fro-hawk",design:"fade with design",freeform:"freeform locs",shortlocs:"short locs",locsup:"locs tied up",minifro:"short afro",bleached:"bleached",dyedtips:"dyed tips",combover:"comb-over",undercut:"undercut",topknot:"top knot",braidsup:"braids tied up",twisttop:"twists, faded sides",dreadhawk:"loc-hawk",horseshoe:"balding",bowl:"bowl cut",shortwavy:"short wavy",beardColor:"Beard color",hightop:"high-top",baldstubble:"bald, stubble",curlytop:"curly top",beardLong:"long beard",chinstrap:"chin strap",soulpatch:"soul patch",skin:"Skin tone",shape:"Face shape",hair:"Hair",hairColor:"Hair color",facial:"Facial hair",brows:"Eyebrows",eyes:"Eyes",accessory:"Accessory"};
function genFace(key){key=String(key||"x");const f={};Object.keys(PARTS).forEach(k=>f[k]=pick(key,PARTS[k],k));
  /* random faces (background players, anyone without photos) use everyday cuts and mostly dark hair: the showy styles and
     colors stay in the editor */
  f.hair=pick(key,["buzz","fade","taper","waves","twists","curly","braids","cornrows","locs","afro","bald","shaggy"],"hair");f.hairColor=pick(key,["#151110","#151110","#151110","#3a2416","#3a2416","#6b4423","#a0642f"],"hairColor");
  /* mostly no accessory, mostly no beard: a varied but believable bench */
  if(hash(key+"acc")%10<6)f.accessory="none";if(hash(key+"fac")%10<5)f.facial="none";
  f.hairLen=.3+(hash(key+"len")%50)/100;f.beardDensity=.6+(hash(key+"bd")%40)/100;f.browThick=.35+(hash(key+"bt")%40)/100;f.beardColor="same";return f}
const LSK="sl_faces";
const store={get(){try{return JSON.parse(localStorage.getItem(LSK))||{}}catch(e){return{}}},set(o){try{localStorage.setItem(LSK,JSON.stringify(o))}catch(e){}}};
const faces={
  edited:k=>!!store.get()[k],
  save(k,f){const o=store.get();o[k]=clean(f);store.set(o);bump()},
  reset(k){const o=store.get();delete o[k];store.set(o);bump()},
  resetAll(){store.set({});bump()}};
/* skin and hair color may also be any exact color (matched from the player's photo) */
const HEXOK=new Set(["skin","hairColor"]),isHex=v=>/^#[0-9a-f]{6}$/i.test(String(v||""));
function clean(f){const o={};Object.keys(PARTS).forEach(k=>{const v=f&&f[k];o[k]=PARTS[k].includes(v)||(HEXOK.has(k)&&isHex(v))?v:PARTS[k][0]});
  Object.keys(SLIDE).forEach(k=>{const v=f&&+f[k];o[k]=isFinite(v)&&f[k]!==""&&f[k]!=null?clamp(v,0,1):{hairLen:.5,beardDensity:.8,browThick:.5}[k]});o.beardColor=f&&isHex(f.beardColor)?f.beardColor:"same";if(f&&f._n)o._n=String(f._n).slice(0,40);return o}
let FACEV=0;function bump(){FACEV++;CACHE.clear();if(hasDoc&&typeof CustomEvent==="function")document.dispatchEvent(new CustomEvent("sl-faces"))}
/* real looks (data/faces/looks.json, built by scripts/build-face-looks.mjs from 2 to 5 photos per player with local
   landmark and CLIP models): skin and hair color, and only the traits the build was confident about (hairstyle or its
   family, facial hair, face shape, eyes, brows, accessory, sliders). data/faces/overrides.json holds hand fixes and wins
   over looks.json; a user's own edits (sl_faces) win over both. Anything unknown stays the generated cartoon, steered by
   what is known, and never adds a beard, long hair or a headband the photos didn't show. */
let LOOKS={},OVR={};C.looksLoaded=false;
C.setLooks=(o,ov)=>{LOOKS=o||{};if(ov!==undefined)OVR=ov||{};C.looksLoaded=true;bump()};
C.setOverrides=o=>{OVR=o||{};bump()};
C.loadLooks=async base=>{const J=async f=>{try{const r=await fetch((base||"")+"data/faces/"+f);return r.ok?await r.json():null}catch(e){return null}};
  const[l,o]=await Promise.all([J("looks.json"),J("overrides.json")]);C.setLooks(l&&l.looks||{},o&&(o.players||o)||{})};
const lookIn=(M,key)=>{if(M[key])return M[key];/* NFL plays and profiles name players slightly differently: match on team and last name */
  if(String(key).startsWith("nfl:")){const [,t,n]=key.split(":");const parts=String(n||"").split("."),last=parts.pop().toLowerCase(),ini=parts.length?parts[0].toLowerCase():"";
    const ks=Object.keys(M).filter(x=>x.startsWith("nfl:"+t+":")&&x.split(".").pop().toLowerCase()===last);const pick=ini?ks.filter(x=>x.split(":")[2].toLowerCase().startsWith(ini+".")):ks;
    /* two teammates with the same last name and no first initial to tell them apart: no guess */
    return pick.length===1?M[pick[0]]:null}return null};
const lookFor=key=>{const L=lookIn(LOOKS,key),O=lookIn(OVR,key);if(!L&&!O)return null;const o={...(L||{})};
  if(O)Object.keys(O).forEach(k=>{if(k[0]!=="_"&&O[k]!=null&&O[k]!=="")o[k]=O[k]});return o};
C.lookFor=lookFor;
const HAIRFAM={bald:["bald","baldstubble","horseshoe"],short:["buzz","fade","taper","waves","flattop","receding","hightop","crew","caesar","sidepart","slickback","quiff","spiky","crop","design","bleached","combover","pompadour","bowl","shortwavy","undercut"],textured:["twists","curly","curlytop","cornrows","coils","minifro","frohawk","shortlocs","twisttop","dyedtips","afro"],long:["locs","braids","long","ponytail","manbun","shaggy","freeform","locsup","mullet","surfer","curtains","messy","braidsup","dreadhawk","topknot","mohawk","centertwists"]};C.HAIRFAM=HAIRFAM;
const LONGHAIR=["centertwists","long","locs","braids","manbun","afro","ponytail","shaggy","freeform","locsup","mullet","surfer","braidsup","dreadhawk","topknot"];
/* best guesses within a family are drawn only from common cuts */
const SAFEPICK=new Set(["buzz","crew","fade","taper","waves","caesar","crop","shortwavy","twists","curly","curlytop","coils","minifro","twisttop","shortlocs","cornrows","locs","braids","long","locsup","braidsup","ponytail","manbun","curtains","messy","surfer","bald","baldstubble","horseshoe"]);
const STEER={bald:["bald","baldstubble"],short:["buzz","fade","taper","waves"],textured:["twists","curly","curlytop"],long:["long"]};
function withLook(f,key){const L=lookFor(key);if(!L)return f;const o={...f},ok=k=>PARTS[k].includes(L[k]);
  if(isHex(L.skin)||ok("skin"))o.skin=L.skin;if(isHex(L.hairColor)||ok("hairColor"))o.hairColor=L.hairColor;
  /* no hair color from the photos (a bald player): a dark brown, not a random gray, blond or red that would also color his beard */
  else o.hairColor="#2a1e17";
  /* hair: the detected style, else a style from the detected family, else a short style (never made-up long hair) */
  if(ok("hair"))o.hair=L.hair;
  /* a family only (the exact style wasn't clear): the plain, common cuts of that family, never a flat-top, high-top or mohawk */
  else if(HAIRFAM[L.hairFam])o.hair=HAIRFAM[L.hairFam].includes(L.famPick)&&SAFEPICK.has(L.famPick)?L.famPick:pick(key,STEER[L.hairFam],"hairfam");
  /* nothing known: a plain everyday cut, not a showy or unusual one the photos never suggested */
  else{if(["bald","baldstubble","receding","flattop","hightop","mohawk","shaggy","curlytop"].includes(o.hair))o.hair=pick(key,lum(o.skin)>.55?["buzz","fade","taper"]:["buzz","fade","waves","taper"],"hair2");
    if(LONGHAIR.includes(o.hair)||["flattop","hightop","mohawk"].includes(o.hair))o.hair=pick(key,lum(o.skin)>.55?["buzz","fade","taper","curly"]:["buzz","fade","waves","twists","curly"],"hair3")}
  /* facial hair only when the photos showed it */
  o.facial=ok("facial")?L.facial:"none";
  ["shape","eyes","brows"].forEach(k=>{if(ok(k))o[k]=L[k]});
  /* accessories you can see in a photo (headband, goggles) only when detected; sleeves and mouthguards stay generated */
  if(ok("accessory"))o.accessory=L.accessory;else if(o.accessory==="headband"||o.accessory==="goggles")o.accessory="none";
  Object.keys(SLIDE).forEach(k=>{const v=+L[k];if(L[k]!=null&&isFinite(v))o[k]=clamp(v,0,1)});
  if(L.calm===true)o.calm=true;
  if(isHex(L.beardColor)){const b=L.beardColor.slice(1).match(/../g).map(h=>parseInt(h,16)),gray=Math.max(...b)-Math.min(...b)<22&&lum(L.beardColor)>.2;
    if(!gray&&lum(L.beardColor)<lum(o.skin)-.15)o.beardColor=L.beardColor}
  return o}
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
const EX={neutral:{brow:0,lift:0,eye:1,smile:.4,open:0,teeth:0},focus:{brow:.4,lift:-.05,eye:.75,smile:0,open:0,teeth:0},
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
/* lighter texture on hair and beards: on dark hair, lift toward a warm brown (lightening black toward white reads as gray lines) */
const WARM="#7a4a2a";
function hi(c,a){if(!/^#[0-9a-f]{6}$/i.test(String(c||"")))return shade(c,a);return lum(c)<.4?mix(c,WARM,Math.min(.85,a*1.6)):shade(c,a)}
function bz(p0,p1,p2,p3,n){const o=[];for(let i=0;i<=n;i++){const t=i/n,u=1-t;o.push([u*u*u*p0[0]+3*u*u*t*p1[0]+3*u*t*t*p2[0]+t*t*t*p3[0],u*u*u*p0[1]+3*u*u*t*p1[1]+3*u*t*t*p2[1]+t*t*t*p3[1]])}return o}
const rnd=(s,i)=>(hash(s+":"+i)%10000)/10000;
function polyP(g,pts){g.beginPath();pts.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath()}
/* a twist or braid: a chain of small tilted ovals along a path, outlined */
function rope(g,pts,w,base,lw,dense){g.save();g.strokeStyle=INK;g.lineWidth=w*2+lw;g.lineCap="round";g.lineJoin="round";g.beginPath();pts.forEach(([x,y],j)=>j?g.lineTo(x,y):g.moveTo(x,y));g.stroke();
  for(let i=0;i<pts.length-1;i++){const[x0,y0]=pts[i],[x1,y1]=pts[i+1],a=Math.atan2(y1-y0,x1-x0),len=Math.hypot(x1-x0,y1-y0);g.save();g.translate((x0+x1)/2,(y0+y1)/2);g.rotate(a+(i%2?.5:-.5));
    g.fillStyle=base;g.beginPath();g.ellipse(0,0,len*.62,w,0,0,7);g.fill();if(dense){g.fillStyle=hi(base,.3);g.beginPath();g.ellipse(-len*.1,-w*.35,len*.32,w*.3,0,0,7);g.fill();g.strokeStyle="#050303";g.lineWidth=w*.25;g.beginPath();g.ellipse(0,0,len*.62,w,0,.2,2.8);g.stroke()}g.restore()}g.restore()}
function fine(pts,step){const o=[pts[0]];for(let i=1;i<pts.length;i++){const[a,b]=pts[i-1],[c,d]=pts[i],n=Math.max(1,Math.round(Math.hypot(c-a,d-b)/step));for(let j=1;j<=n;j++)o.push([a+(c-a)*j/n,b+(d-b)*j/n])}return o}
/* the parts of a head that don't change with the expression: drawn once per face and cached */
/* ---- hair: layered fills with shading and a highlight, texture strokes per style; hanging hair is drawn live (it sways) ---- */
const HANG=new Set(["locs","braids","long","ponytail","freeform","mullet","surfer"]);
const hairFill=(g,hc)=>{if(!g.createLinearGradient)return hc;const gr=g.createLinearGradient(0,-1.5,0,.2);if(!gr||!gr.addColorStop)return hc;gr.addColorStop(0,hi(hc,.22));gr.addColorStop(.45,hc);gr.addColorStop(1,shade(hc,-.3));return gr};
function capPath(g,h,hl){/* hair covering the top of the head; h raises the crown, hl lowers (or raises) the front hairline */
  g.beginPath();g.moveTo(-1.01,-.05);g.quadraticCurveTo(-1.08,-1.02-h,0,-1.1-h);g.quadraticCurveTo(1.08,-1.02-h,1.01,-.05);g.quadraticCurveTo(.86,-.5+hl*.3,.42,-.6+hl);g.quadraticCurveTo(0,-.7+hl,-.42,-.6+hl);g.quadraticCurveTo(-.86,-.5+hl*.3,-1.01,-.05);g.closePath()}
function shine(g,x,y,rx,ry,a){g.fillStyle=`rgba(255,226,196,${a*.45})`;g.beginPath();g.ellipse(x,y,rx,ry,-.35,0,7);g.fill()}
function drawHang(g,f,sway,lw){if(!HANG.has(f.hair))return;
  if(f.hair==="mullet"||f.hair==="surfer"){const hc0=f.hairColor,sw0=sway*.5,l0=f.hair==="mullet"?.55:.35;g.fillStyle=hairFill(g,hc0);g.beginPath();g.moveTo(-.95,-.2);g.quadraticCurveTo(-1.08+sw0,.3,-.9+sw0,.15+l0);g.quadraticCurveTo(0,.4+l0*.6,.9+sw0,.15+l0);g.quadraticCurveTo(1.08+sw0,.3,.95,-.2);g.closePath();g.fill();g.lineWidth=lw;g.strokeStyle=INK;g.stroke();return}
  if(f.hair==="freeform"){f={...f,hair:"locs"}}const hc=f.hairColor,len=.45+(f.hairLen!=null?f.hairLen:.5)*.75,sw=clamp(sway||0,-.35,.35);g.save();g.fillStyle=hairFill(g,hc);g.strokeStyle=INK;g.lineWidth=lw;
  if(f.hair==="ponytail"){g.beginPath();g.moveTo(-.95,-.5);g.quadraticCurveTo(-1.45+sw,.2,-1.15+sw*1.6,.35+len*.6);g.quadraticCurveTo(-.95+sw,.1,-.7,-.55);g.closePath();g.fill();g.stroke();
    g.fillStyle=shade(hc,-.35);g.fillRect(-1.02,-.62,.22,.16);g.restore();return}
  if(f.hair==="long"){g.beginPath();g.moveTo(-1.02,-.45);g.quadraticCurveTo(-1.16+sw,.25,-.98+sw*1.3,.15+len);g.quadraticCurveTo(-.55+sw,.35+len*.8,-.3,.2);g.lineTo(.3,.2);g.quadraticCurveTo(.55+sw,.35+len*.8,.98+sw*1.3,.15+len);g.quadraticCurveTo(1.16+sw,.25,1.02,-.45);g.closePath();g.fill();g.stroke();
    g.strokeStyle=hi(hc,.25);g.lineWidth=.035;for(let x=-.9;x<=.9;x+=.22){g.beginPath();g.moveTo(x,-.3);g.quadraticCurveTo(x*1.08+sw*.8,.4,x*1.12+sw*1.4,.25+len);g.stroke()}g.restore();return}
  /* locs or braids: ropes with segments, swinging */
  const n=f.hair==="locs"?8:7,thick=f.hair==="locs"?.11:.08;for(let i=0;i<n;i++){const u=i/(n-1),x=-1+u*2,x2=x*1.3+sw*(1.1+Math.abs(x)*.5),y2=-.25+len*(.75+.25*(1-Math.abs(x)))+(i%2?.06:0);
    g.strokeStyle=INK;g.lineWidth=thick+lw*2;g.lineCap="round";g.beginPath();g.moveTo(x*.98,-.4);g.quadraticCurveTo(x*1.15+sw*.4,.3,x2,y2);g.stroke();g.strokeStyle=hc;g.lineWidth=thick;g.stroke();
    g.strokeStyle=shade(hc,f.hair==="braids"?.35:-.3);g.lineWidth=.025;const segs=Math.round(len*6);for(let k=1;k<segs;k++){const t=k/segs,px=x*.98+(x2-x*.98)*t,py=-.4+(y2+.4)*t;g.beginPath();g.moveTo(px-thick*.5,py-.03);g.lineTo(px+thick*.5,py+.03);if(f.hair==="braids"){g.moveTo(px-thick*.5,py+.03);g.lineTo(px+thick*.5,py-.03)}g.stroke()}}
  g.restore()}
C.drawHang=drawHang;
function drawHeadBase(g,f,o){o=o||{};const sk=f.skin,hc=f.hairColor,lw=o.lw||.09,lite=o.lite,len=f.hairLen!=null?f.hairLen:.5;
  /* hair behind the head (hanging hair is drawn live by drawHang unless this is a still) */
  if(!o.noHang)drawHang(g,f,0,lw*.8);
  g.fillStyle=hairFill(g,hc);
  if(f.hair==="afro"){const R=1.12+len*.42;g.beginPath();for(let i=0;i<=36;i++){const a=i/36*Math.PI*2,r=R+(i%2?.05:-.02);g.lineTo(Math.cos(a)*r,-.28+Math.sin(a)*r*.96)}g.closePath();g.fill();stroke(g,lw)}
  if(f.hair==="manbun"){g.beginPath();g.arc(-.15,-1.14,.36,0,7);g.fill();stroke(g,lw);g.strokeStyle=hi(hc,.3);g.lineWidth=.04;g.beginPath();g.arc(-.15,-1.14,.2,.5,3.6);g.stroke()}
  if(f.hair==="centertwists"){const ln=.2+len*.8;for(const sd of[-1,1])for(let k=0;k<2;k++){const x=sd*(.8+k*.09);rope(g,fine(bz([x*.7,-.95],[x,-.9],[sd*(1.04+k*.05),-.2],[sd*(1.08+k*.06),ln-.05+.1*k],10),.085),.055,hc,.035,!lite)}}
  /* ears */
  g.fillStyle=sk;for(const s of [-1,1]){g.beginPath();g.ellipse(s*.98,.08,.2,.27,0,0,7);g.fill();stroke(g,lw)}
  /* head */
  headPath(g,f.shape);g.fillStyle=sk;g.fill();if(!lite){g.save();headPath(g,f.shape);g.clip();g.fillStyle="rgba(0,0,0,.1)";g.beginPath();g.ellipse(.55,.35,.9,1.1,0,0,7);g.fill();g.fillStyle="rgba(255,255,255,.12)";g.beginPath();g.ellipse(-.35,-.45,.45,.32,-.4,0,7);g.fill();g.restore()}
  headPath(g,f.shape);stroke(g,lw);
  /* nose */
  g.beginPath();g.moveTo(.06,.05);g.quadraticCurveTo(.24,.32,.02,.36);g.strokeStyle=shade(sk,-.35);g.lineWidth=lw*.9;g.stroke();
  drawFacial(g,f,lw,lite);
  /* hair on top */
  const H=f.hair,fill=()=>{g.fillStyle=hairFill(g,hc);g.fill();stroke(g,lw*.8)};
  const onHead=["buzz","baldstubble","crew","caesar","crop","horseshoe","design","mohawk","frohawk","dreadhawk","undercut"].includes(H);const stip=(n,a,col,y0,y1,xw)=>{if(lite)return;g.fillStyle=col;g.globalAlpha=a;for(let i=0;i<n;i++){const x=((hash(i+"x"+H)%1000)/1000*2-1)*xw,y=y0+(hash(i+"y"+H)%1000)/1000*(y1-y0);if(onHead&&x*x+(y+.03)*(y+.03)>.93)continue;g.fillRect(x,y,.035,.035)}g.globalAlpha=1};
  const fadeSides=(top)=>{if(!g.createLinearGradient)return;for(const s of [-1,1]){const gr=g.createLinearGradient(0,top,0,.05);if(!gr||!gr.addColorStop)return;gr.addColorStop(0,hc);gr.addColorStop(1,"rgba(0,0,0,0)");g.fillStyle=gr;g.globalAlpha=.85;g.beginPath();g.ellipse(s*.9,-.32,.16,.42,0,0,7);g.fill();g.globalAlpha=1}};
  if(H==="buzz"){capPath(g,-.03,.04);g.globalAlpha=.8;fill();g.globalAlpha=1;stip(60,.35,shade(hc,-.4),-1,-.55,.8)}
  if(H==="fade"||H==="taper"){capPath(g,H==="fade"?.04:.1,0);g.fillStyle=hairFill(g,hc);g.fill();fadeSides(H==="fade"?-.9:-.6);capPath(g,H==="fade"?.04:.1,0);stroke(g,lw*.7);if(!lite)shine(g,-.35,-.95,.25,.07,.25)}
  if(H==="waves"){capPath(g,.04,0);fill();if(!lite){g.strokeStyle=hi(hc,.35);g.lineWidth=.04;for(let i=0;i<4;i++){g.beginPath();g.arc(0,-.2,.55+i*.17,Math.PI*1.18,Math.PI*1.82);g.stroke()}}}
  if(H==="twists"){capPath(g,.16+len*.15,0);fill();if(!lite){g.save();capPath(g,.16+len*.15,0);g.clip();for(let i=0;i<12;i++){const x=-.8+i*.145,y=-1-(.16+len*.15)*Math.cos(x*1.4)*.9;g.strokeStyle=hi(hc,.3);g.lineWidth=.04;g.beginPath();g.moveTo(x-.04,y+.32);for(let k=0;k<5;k++)g.lineTo(x+(k%2?.05:-.05),y+.32-k*.08);g.stroke()}g.restore()}}
  if(H==="curly"||H==="curlytop"){const up=H==="curlytop"?.3+len*.35:.08;capPath(g,up*.8,.02);fill();if(H==="curlytop")fadeSides(-.7);
    for(let i=0;i<(H==="curlytop"?16:11);i++){const a=Math.PI*(1.06+i*(.88/(H==="curlytop"?15:10))),r=1.02+(H==="curlytop"?up*Math.sin(a-Math.PI)*-1:0);g.fillStyle=i%2?hc:hi(hc,.12);g.beginPath();g.arc(Math.cos(a)*1,Math.sin(a)*r-.08,.2,0,7);g.fill();stroke(g,lw*.5)}}
  if(H==="hightop"){const h=.08+len*.22;/* kept short and rounded: a tall flat block reads as a crown */g.beginPath();g.moveTo(-.93,-.35);g.lineTo(-.97,-.98-h*.8);g.quadraticCurveTo(-.96,-1.12-h,-.7,-1.13-h);g.lineTo(.7,-1.13-h);g.quadraticCurveTo(.96,-1.12-h,.97,-.98-h*.8);g.lineTo(.93,-.35);g.quadraticCurveTo(0,-.62,-.93,-.35);g.closePath();fill();fadeSides(-.75);stip(80,.3,hi(hc,.3),-1.05-h,-.7,.8)}
  if(H==="flattop"){g.beginPath();g.moveTo(-.98,-.3);g.quadraticCurveTo(-1.04,-.85,-.92,-1.08);g.quadraticCurveTo(-.86,-1.2,-.62,-1.2);g.lineTo(.62,-1.2);g.quadraticCurveTo(.86,-1.2,.92,-1.08);g.quadraticCurveTo(1.04,-.85,.98,-.3);g.quadraticCurveTo(0,-.65,-.98,-.3);fill()}
  if(H==="mohawk"){stip(70,.45,shade(hc,-.2),-1,-.5,.85);const h=.3+len*.7;g.beginPath();g.moveTo(-.24,-.68);g.quadraticCurveTo(-.3,-1.1-h,0,-1.15-h);g.quadraticCurveTo(.3,-1.1-h,.24,-.68);g.closePath();fill();if(!lite)shine(g,-.08,-1-h*.6,.06,.2,.3)}
  if(H==="cornrows"||H==="braids"){capPath(g,.02,.02);fill();if(!lite){g.save();capPath(g,.02,.02);g.clip();for(let r=-3;r<=3;r++){const x0=r*.25;g.strokeStyle=hi(hc,.4);g.lineWidth=.035;for(let k=0;k<6;k++){const y=-.66-k*.08,x=x0*(1+k*.03);g.beginPath();g.moveTo(x-.07,y+.03);g.lineTo(x,y-.03);g.lineTo(x+.07,y+.03);g.stroke()}}g.restore()}}
  if(H==="locs"){capPath(g,.1,.02);fill();if(!lite){g.strokeStyle=hi(hc,.25);g.lineWidth=.05;for(let x=-.75;x<=.76;x+=.25){g.beginPath();g.moveTo(x*.4,-1.05);g.quadraticCurveTo(x,-.8,x*1.25,-.3);g.stroke()}}}
  if(H==="long"||H==="ponytail"){capPath(g,.06,.04);fill();if(!lite){g.strokeStyle=hi(hc,.3);g.lineWidth=.03;for(let x=-.7;x<=.71;x+=.2){g.beginPath();g.moveTo(x*.3,-1.08);g.quadraticCurveTo(x*1.1,-.9,x*1.25,-.35);g.stroke()}shine(g,-.3,-.92,.28,.07,.22)}}
  if(H==="shaggy"){capPath(g,.12+len*.1,.18);fill();g.fillStyle=hairFill(g,hc);for(let i=0;i<7;i++){const x=-.75+i*.25,l=.22+len*.25+(i%2)*.08;g.beginPath();g.moveTo(x-.13,-.66);g.lineTo(x+.02,-.62+l);g.lineTo(x+.13,-.66);g.closePath();g.fill();stroke(g,lw*.4)}
    for(const s of [-1,1]){g.beginPath();g.moveTo(s*1.02,-.4);g.lineTo(s*1.1,.1+len*.25);g.lineTo(s*.86,-.2);g.closePath();g.fill()}}
  if(H==="manbun"){capPath(g,.02,.04);fill()}
  if(H==="receding"){g.beginPath();g.moveTo(-1.01,-.05);g.quadraticCurveTo(-1.08,-1.02,0,-1.1);g.quadraticCurveTo(1.08,-1.02,1.01,-.05);g.quadraticCurveTo(.92,-.55,.6,-.78);g.quadraticCurveTo(.3,-.95,0,-.82);g.quadraticCurveTo(-.3,-.95,-.6,-.78);g.quadraticCurveTo(-.92,-.55,-1.01,-.05);g.closePath();fill()}
  if(H==="afro"){g.beginPath();g.arc(0,-.5,1.05,Math.PI*.95,Math.PI*2.05);g.fillStyle=hairFill(g,hc);g.fill();stip(110,.35,hi(hc,.35),-1.4,-.6,1.1)}
  if((H==="bald"||H==="baldstubble")&&!lite){if(H==="baldstubble")stip(90,.4,shade(hc,-.1),-1,-.45,.85);shine(g,-.3,-.72,.22,.1,.35)}

  /* ---- more styles (Dec 2026) ---- */
  const strands=(n,x0,x1,y0,y1,col,w,bend)=>{if(lite)return;g.strokeStyle=col;g.lineWidth=w;for(let i=0;i<n;i++){const u=n>1?i/(n-1):.5,x=x0+(x1-x0)*u;g.beginPath();g.moveTo(x*.35,y0);g.quadraticCurveTo(x+(bend||0),(y0+y1)/2,x*1.1+(bend||0)*1.5,y1);g.stroke()}};
  /* small tight curls: short comma strokes, not circles */
  const knots=(n,y0,y1,xw,r,col)=>{if(lite)return;g.lineCap="round";for(let i=0;i<n;i++){const x=((hash(i+"k"+H)%1000)/1000*2-1)*xw,y=y0+(hash(i+"q"+H)%1000)/1000*(y1-y0);if(x*x/(xw*xw)+((y+.8)*(y+.8))/.3>1.15)continue;g.strokeStyle=i%3?col:hi(col,.2);g.lineWidth=r*.9;g.beginPath();g.arc(x,y,r*.7,Math.PI*(.2+(i%4)*.4),Math.PI*(1.3+(i%4)*.4));g.stroke()}};
  if(H==="crew"){capPath(g,.07,.02);fill();fadeSides(-.85);stip(50,.3,hi(hc,.3),-1.05,-.7,.7)}
  if(H==="caesar"){capPath(g,.05,-.08);fill();g.fillStyle=hairFill(g,hc);g.fillRect(-.62,-.74,1.24,.12);stip(60,.3,hi(hc,.3),-1.02,-.66,.75)}
  if(H==="sidepart"){capPath(g,.12,.02);fill();if(!lite){g.strokeStyle=shade(sk,-.15);g.lineWidth=.05;g.beginPath();g.moveTo(-.42,-.78);g.quadraticCurveTo(-.4,-1,-.32,-1.12);g.stroke();strands(5,-.2,.8,-1.12,-.72,hi(hc,.3),.03,.06);shine(g,.2,-1.0,.28,.07,.22)}}
  if(H==="slickback"){capPath(g,.1,.06);fill();if(!lite){g.strokeStyle=hi(hc,.35);g.lineWidth=.03;for(let x=-.7;x<=.71;x+=.18){g.beginPath();g.moveTo(x,-.72);g.quadraticCurveTo(x*.9,-1.02,x*.6,-1.15);g.stroke()}shine(g,-.25,-.95,.3,.08,.3)}}
  if(H==="quiff"||H==="pompadour"){const h=H==="pompadour"?.42+len*.2:.26+len*.15;capPath(g,.06,.02);fill();fadeSides(-.8);g.beginPath();g.moveTo(-.7,-.72);g.quadraticCurveTo(-.75,-1.05-h,.05,-1.12-h);g.quadraticCurveTo(.75,-1.1-h*.8,.72,-.82);g.quadraticCurveTo(0,-1.0,-.7,-.72);g.closePath();fill();if(!lite){strands(4,-.4,.5,-1.08-h,-.8,hi(hc,.3),.03,.08);shine(g,-.1,-1.05-h*.7,.25,.07,.25)}}
  if(H==="spiky"){capPath(g,.05,.02);fill();g.fillStyle=hairFill(g,hc);for(let i=0;i<9;i++){const x=-.72+i*.18,b=-1.0+Math.abs(x)*.28,t=b-.22-(i%2)*.1;g.beginPath();g.moveTo(x-.1,b+.08);g.lineTo(x+.03,t);g.lineTo(x+.1,b+.08);g.closePath();g.fill();stroke(g,lw*.4)}}
  if(H==="crop"){capPath(g,.08,-.1);fill();fadeSides(-.85);g.fillStyle=hairFill(g,hc);for(let i=0;i<7;i++){const x=-.55+i*.18;g.beginPath();g.moveTo(x-.1,-.8);g.lineTo(x+.02,-.62);g.lineTo(x+.1,-.8);g.closePath();g.fill()}stip(70,.35,hi(hc,.3),-1.08,-.7,.7)}
  if(H==="frohawk"||H==="dreadhawk"){stip(70,.45,shade(hc,-.2),-1,-.5,.85);const h=.28+len*.4;g.beginPath();g.moveTo(-.38,-.62);g.quadraticCurveTo(-.48,-1.12-h,0,-1.18-h);g.quadraticCurveTo(.48,-1.12-h,.38,-.62);g.closePath();fill();
    if(H==="frohawk")stip(90,.45,hi(hc,.35),-1.15-h,-.7,.3);else if(!lite){g.strokeStyle=hi(hc,.3);g.lineWidth=.05;for(let x=-.3;x<=.31;x+=.15){g.beginPath();g.moveTo(x*.5,-1.12-h);g.quadraticCurveTo(x,-.95-h*.4,x*1.2,-.68);g.stroke()}}}
  if(H==="design"){capPath(g,.04,0);g.fillStyle=hairFill(g,hc);g.fill();fadeSides(-.9);capPath(g,.04,0);stroke(g,lw*.7);if(!lite){g.strokeStyle=shade(sk,.05);g.lineWidth=.045;g.beginPath();g.moveTo(-.95,-.55);g.quadraticCurveTo(-.7,-.95,-.3,-.98);g.moveTo(-.88,-.4);g.lineTo(-.62,-.7);g.stroke()}}
  if(H==="freeform"){capPath(g,.16,.02);fill();if(!lite){g.lineCap="round";for(let x=-.78;x<=.79;x+=.2){g.strokeStyle=hi(hc,.18);g.lineWidth=.12;g.beginPath();g.moveTo(x*.4,-1.05);g.quadraticCurveTo(x*1.05,-.75,x*1.3,-.25);g.stroke();g.strokeStyle=INK;g.lineWidth=.02;g.stroke()}}}
  if(H==="shortlocs"||H==="twisttop"){capPath(g,.18+len*.12,.0);fill();fadeSides(-.7);if(!lite){for(let i=0;i<11;i++){const x=-.68+i*.136,y=-1.02-(.18+len*.12)*Math.cos(x*1.5)*.85;g.strokeStyle=hi(hc,.3);g.lineWidth=H==="shortlocs"?.075:.045;g.lineCap="round";g.beginPath();g.moveTo(x,y+.36);g.lineTo(x+(x<0?-.04:.04),y-.02);g.stroke()}}}
  if(H==="locsup"||H==="braidsup"){capPath(g,.06,.02);fill();g.fillStyle=hairFill(g,hc);g.beginPath();g.ellipse(0,-1.28,.42,.3,0,0,7);g.fill();stroke(g,lw*.6);if(!lite){g.strokeStyle=hi(hc,.35);g.lineWidth=.035;for(let x=-.7;x<=.71;x+=.2){g.beginPath();g.moveTo(x,-.7);g.quadraticCurveTo(x*.7,-1.0,x*.25,-1.15);g.stroke()}for(let i=0;i<5;i++){g.beginPath();g.arc(-.25+i*.12,-1.3,.12,Math.PI,0);g.stroke()}}}
  if(H==="coils"||H==="dyedtips"){capPath(g,.12+len*.12,.02);fill();fadeSides(-.75);knots(60,-1.18-len*.12,-.74,.74,.08,hi(hc,.25));if(H==="dyedtips")knots(30,-1.2-len*.12,-.9,.66,.07,"#e0bd62")}
  if(H==="minifro"){const h=.16+len*.16;g.beginPath();g.moveTo(-1.0,-.32);g.quadraticCurveTo(-1.12,-1.08-h,0,-1.14-h);g.quadraticCurveTo(1.12,-1.08-h,1.0,-.32);g.quadraticCurveTo(.92,-.62,.6,-.74);g.quadraticCurveTo(0,-.86,-.6,-.74);g.quadraticCurveTo(-.92,-.62,-1.0,-.32);g.closePath();fill();stip(110,.4,hi(hc,.35),-1.2-h,-.78,.9)}
  if(H==="bleached"){capPath(g,.06,.02);g.fillStyle="#e3c27a";g.fill();stroke(g,lw*.8);fadeSides(-.85);stip(70,.35,"#b8913f",-1.05,-.7,.7)}
  if(H==="mullet"){capPath(g,.1,.04);fill();if(!lite)strands(5,-.6,.6,-1.1,-.72,hi(hc,.3),.03,0)}
  if(H==="surfer"||H==="curtains"||H==="messy"){capPath(g,.12+len*.08,H==="curtains"?.12:.08);fill();g.fillStyle=hairFill(g,hc);
    if(H==="curtains"){for(const sd of[-1,1]){g.beginPath();g.moveTo(sd*.05,-1.05);g.quadraticCurveTo(sd*.55,-.95,sd*1.0,-.38);g.quadraticCurveTo(sd*.6,-.62,sd*.05,-.82);g.closePath();g.fill();stroke(g,lw*.4)}}
    else{for(let i=0;i<7;i++){const x=-.7+i*.23,l=.12+(i%3)*.08;g.beginPath();g.moveTo(x-.13,-.72);g.quadraticCurveTo(x+.1,-.6+l,x+.16,-.55+l);g.lineTo(x+.12,-.74);g.closePath();g.fill()}}
    for(const sd of[-1,1]){g.beginPath();g.moveTo(sd*1.0,-.5);g.quadraticCurveTo(sd*1.12,-.1,sd*1.02,H==="surfer"?.22:.0);g.lineTo(sd*.86,-.28);g.closePath();g.fill()}if(!lite)strands(5,-.6,.6,-1.12,-.75,hi(hc,.3),.028,.05)}
  if(H==="combover"){capPath(g,.12,.02);fill();fadeSides(-.85);if(!lite){g.strokeStyle=hi(hc,.35);g.lineWidth=.03;for(let i=0;i<6;i++){g.beginPath();g.moveTo(-.55+i*.05,-1.08+i*.05);g.quadraticCurveTo(.1,-1.15+i*.06,.75,-.85+i*.03);g.stroke()}shine(g,.15,-1.02,.28,.07,.22)}}
  if(H==="undercut"){stip(70,.45,shade(hc,-.2),-.95,-.45,.9);g.beginPath();g.moveTo(-.78,-.72);g.quadraticCurveTo(-.85,-1.25,.0,-1.3);g.quadraticCurveTo(.9,-1.25,.82,-.7);g.quadraticCurveTo(.4,-.92,0,-.9);g.quadraticCurveTo(-.4,-.92,-.78,-.72);g.closePath();fill();if(!lite)strands(5,-.55,.6,-1.25,-.78,hi(hc,.3),.03,.1)}
  if(H==="topknot"){capPath(g,.04,.04);fill();fadeSides(-.8);g.fillStyle=hairFill(g,hc);g.beginPath();g.arc(0,-1.26,.22,0,7);g.fill();stroke(g,lw*.6)}
  if(H==="horseshoe"){g.save();g.beginPath();g.rect(-1.2,-.85,2.4,1);g.clip();capPath(g,.02,.02);fill();g.restore();if(!lite){stip(40,.3,shade(hc,-.1),-1.0,-.82,.55);shine(g,-.3,-.82,.22,.1,.3)}}
  if(H==="bowl"){g.beginPath();g.moveTo(-1.04,-.3);g.quadraticCurveTo(-1.08,-1.2,0,-1.18);g.quadraticCurveTo(1.08,-1.2,1.04,-.3);g.lineTo(.92,-.42);g.quadraticCurveTo(0,-.6,-.92,-.42);g.closePath();fill();if(!lite)strands(7,-.75,.75,-1.12,-.56,hi(hc,.3),.028,0)}
  if(H==="shortwavy"){capPath(g,.1,.02);fill();if(!lite){g.strokeStyle=hi(hc,.3);g.lineWidth=.035;for(let r=0;r<3;r++){g.beginPath();for(let i=0;i<=10;i++){const x=-.7+i*.14,y=-.85-r*.1+Math.sin(i*1.3+r)*.035;i?g.lineTo(x,y):g.moveTo(x,y)}g.stroke()}shine(g,-.3,-.98,.24,.07,.22)}}
  if(H==="centertwists"){const front=-.86,ln=.2+len*.8,w=.055;g.save();
    g.beginPath();g.moveTo(-1.0,-.3);g.quadraticCurveTo(-1.06,-1.04,0,-1.08);g.quadraticCurveTo(1.06,-1.04,1.0,-.3);g.quadraticCurveTo(.82,-.66,.4,front+.06);g.quadraticCurveTo(0,front-.02,-.4,front+.06);g.quadraticCurveTo(-.82,-.66,-1.0,-.3);g.closePath();g.fillStyle=hc;g.fill();stroke(g,lw*.8);
    for(const sd of[-1,1])for(let k=0;k<5;k++){const t=k/4,u=1-t,y0=-1.04+t*(front+.06+1.04),hx=sd*(.92+u*.26),hy=-.52+.08*u,j=rnd("ct"+sd,k),sw=sd*.18*(.4+j);
      const top=bz([sd*.06,y0],[sd*.5,y0-.04],[hx,y0+.08],[hx,hy],8),hang=bz([hx,hy],[hx+sd*.02,hy+.35],[hx+sw*.4,ln-.25],[hx+sw,ln+(j-.5)*.34],8);
      rope(g,fine([...top,...hang.slice(1)],.085),w,hc,.035,!lite)}
    g.strokeStyle=shade(sk,-.08);g.lineWidth=.055;g.lineCap="round";g.beginPath();g.moveTo(0,-1.06);g.lineTo(0,front+.02);g.stroke();g.restore()}
  /* accessories on the head */
  if(f.accessory==="headband"){g.fillStyle="#f2efe6";g.beginPath();g.moveTo(-.99,-.47);g.quadraticCurveTo(0,-.8,.99,-.47);g.lineTo(.97,-.33);g.quadraticCurveTo(0,-.65,-.97,-.33);g.closePath();g.fill();stroke(g,lw*.7)}}
/* ---- facial hair: its own color (or the hair's), density, texture ---- */
function drawFacial(g,f,lw,lite){const F=f.facial;if(!F||F==="none")return;const bc=isHex(f.beardColor)?f.beardColor:(f.hair==="bald"||f.hair==="baldstubble")?shade(f.hairColor,-.1):f.hairColor,d=clamp(f.beardDensity!=null?f.beardDensity:.8,.15,1);
  const dots=(n,y0,y1,xw,a)=>{if(lite)return;g.fillStyle=bc;g.globalAlpha=a*d;for(let i=0;i<n;i++){const u=(hash(i+"bx")%1000)/1000,v=(hash(i+"by")%1000)/1000,x=(u*2-1)*xw,y=y0+v*(y1-y0);if(x*x/(xw*xw)+((y-.5)*(y-.5))/.6>1.1)continue;g.fillRect(x,y,.04,.04)}g.globalAlpha=1};
  const mus=()=>{g.fillStyle=bc;g.globalAlpha=.55+d*.45;g.beginPath();g.moveTo(-.36,.52);g.quadraticCurveTo(-.2,.36,0,.43);g.quadraticCurveTo(.2,.36,.36,.52);g.quadraticCurveTo(.15,.47,0,.5);g.quadraticCurveTo(-.15,.47,-.36,.52);g.fill();g.globalAlpha=1;stroke(g,lw*.45)};
  if(F==="stubble"){g.save();headPath(g,f.shape);g.clip();if(!lite){g.fillStyle=bc;g.globalAlpha=.16+d*.12;g.beginPath();g.moveTo(-.86,.15);g.quadraticCurveTo(-.78,.98,0,1.04);g.quadraticCurveTo(.78,.98,.86,.15);g.quadraticCurveTo(.5,.62,0,.66);g.quadraticCurveTo(-.5,.62,-.86,.15);g.fill();g.globalAlpha=1}g.save();const bc0=bc;g.restore();(()=>{if(lite)return;g.fillStyle=shade(bc0,-.35);g.globalAlpha=.75*d;for(let i=0;i<170;i++){const u=(hash(i+"bx")%1000)/1000,v=(hash(i+"by")%1000)/1000,x=(u*2-1)*.8,y=.3+v*.72;if(x*x/.64+((y-.5)*(y-.5))/.6>1.1||(y<.62&&Math.abs(x)<.45))continue;g.fillRect(x,y,.035,.035)}g.globalAlpha=1})();g.restore();return}
  if(F==="chinstrap"){g.strokeStyle=bc;g.globalAlpha=.6+d*.4;g.lineWidth=.12;g.lineCap="round";g.beginPath();g.moveTo(-.92,.05);g.quadraticCurveTo(-.78,.98,0,1.06);g.quadraticCurveTo(.78,.98,.92,.05);g.stroke();g.globalAlpha=1;return}
  if(F==="beard"||F==="beardLong"){const seed=f.skin+f.hair+f.hairColor+(f.beardDensity||0),J=i=>rnd(seed,i)-.5,long=F==="beardLong",curl=(HAIRFAM.textured||[]).includes(f.hair)||f.hair==="afro",trim=!long&&d<.75;
    const k=long?.22+J(1)*.1:.62-d*.3+J(1)*.16,L=long?1.62+J(2)*.2:1.12+J(2)*.12,b=long?1.06+J(3)*.06:.9+J(3)*.12,rag=long?.05:trim?.012:.035+J(4)*.03,w=b;
    const outL=bz([-.99,-.1],[-w*1.14,.74],[-.72*b,L-.08],[0,L],16),outR=bz([0,L],[.72*b,L-.08],[w*1.14,.74],[.99,-.1],16).slice(1);
    const inR=[[.86,-.08],...bz([.86,-.08],[.84,k],[.68,k+.14],[.46,.52],8).slice(1),...bz([.46,.52],[.28,.4],[.1,.41],[0,.43],5).slice(1)],inL=inR.slice().reverse().map(([x,y])=>[-x,y]).slice(1);
    const out=[...outL,...outR].map(([x,y],i)=>{const r=(rnd(seed+"r",i)-.5)*rag*2;return[x*(1+r),y+r]});
    const build=q=>{out.concat(inR,inL).forEach(([x,y],i)=>i?q.lineTo(x,y):q.moveTo(x,y));q.closePath();q.moveTo(.44,.6);q.ellipse(.12,.6,.32,.14,0,0,7)};
    const P=typeof Path2D!=="undefined"?new Path2D():null,use=(fn)=>{if(P)return fn(P);g.beginPath();build(g);return fn()};if(P)build(P);
    g.fillStyle=bc;g.globalAlpha=.78+d*.22;use(p=>p?g.fill(p,"evenodd"):g.fill("evenodd"));g.globalAlpha=1;
    if(!lite){g.save();use(p=>p?g.clip(p,"evenodd"):g.clip("evenodd"));const n=long?150:curl?110:80;for(let i=0;i<n;i++){const x=(rnd(seed+"x",i)*2-1)*1.05,y=-.1+rnd(seed+"y",i)*(L+.1);
        if(curl){g.strokeStyle=i%3?hi(bc,.2):"#050303";g.lineWidth=.03;g.beginPath();g.arc(x,y,.055,rnd(seed,i)*6,rnd(seed,i)*6+3.8);g.stroke()}
        else{const an=Math.PI/2+x*.45,l=trim?.05:.1;g.strokeStyle=i%3?hi(bc,.2):"#050303";g.lineWidth=trim?.02:.028;g.beginPath();g.moveTo(x,y);g.lineTo(x+Math.cos(an)*l,y+Math.sin(an)*l);g.stroke()}}
      /* a trimmed beard thins at its cheek edge, so skin shows through */
      if(trim){g.fillStyle=f.skin;g.globalAlpha=.4;for(let i=0;i<120;i++){const t=rnd(seed+"t",i),sd=i%2?1:-1;g.fillRect(sd*(.86-.32*t)+(rnd(seed+"u",i)-.5)*.14,-.08+t*(k+.1),.035,.035)}g.globalAlpha=1}
      g.restore()}
    g.lineWidth=lw*.6;g.strokeStyle=INK;g.beginPath();out.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.stroke();return}
  if(F==="goatee"){g.fillStyle=bc;g.globalAlpha=.55+d*.45;g.beginPath();g.ellipse(0,.88,.25,.22,0,0,7);g.fill();g.globalAlpha=1;stroke(g,lw*.5);mus();return}
  if(F==="mustache"){mus();return}
  if(F==="soulpatch"){g.fillStyle=bc;g.globalAlpha=.6+d*.4;g.beginPath();g.moveTo(-.08,.7);g.lineTo(.08,.7);g.lineTo(0,.86);g.closePath();g.fill();g.globalAlpha=1}}
/* the parts that move with the expression: eyes (tracking the look vector), brows, mouth */
function drawFeatures(g,f,e,look,blink,o){o=o||{};const lw=o.lw||.09,ey=-.02,ex=.38,sz=f.eyes==="almond"?.17:f.eyes==="sleepy"?.16:.19,open=clamp(e.eye*(blink?.08:1)*(f.eyes==="sleepy"?.8:1),.05,1.5);
  const lx=clamp(look[0],-1,1)*.07,ly=clamp(look[1],-1,1)*.05;
  for(const s of [-1,1]){const x=s*ex;g.fillStyle="#fff";g.beginPath();g.ellipse(x,ey,sz*(f.eyes==="almond"?1.25:1),sz*open,0,0,7);g.fill();stroke(g,lw*.8);
    if(open>.15){g.fillStyle="#2a1d14";g.beginPath();g.arc(x+lx,ey+ly,sz*.55*Math.min(1,open+.2),0,7);g.fill();g.fillStyle="#fff";g.beginPath();g.arc(x+lx-sz*.18,ey+ly-sz*.2,sz*.17,0,7);g.fill()}}
  if(f.accessory==="goggles"){g.strokeStyle="#2b2b2b";g.lineWidth=.1;for(const s of [-1,1]){g.beginPath();g.ellipse(s*ex,ey,sz*1.6,sz*1.45,0,0,7);g.stroke()}g.beginPath();g.moveTo(-ex+sz*1.6,ey);g.lineTo(ex-sz*1.6,ey);g.stroke();g.fillStyle="rgba(150,210,255,.18)";for(const s of [-1,1]){g.beginPath();g.ellipse(s*ex,ey,sz*1.55,sz*1.4,0,0,7);g.fill()}}
  /* brows */
  const bw=({straight:.07,arched:.07,thick:.12,angled:.08}[f.brows]||.08)*(.65+(f.browThick!=null?f.browThick:.5)*.7);g.strokeStyle=shade(f.hairColor,-.2);g.lineWidth=bw;g.lineCap="round";
  for(const s of [-1,1]){const by=-.32-e.lift,inner=e.brow*.14,arch=f.brows==="arched"?-.07:0;g.beginPath();g.moveTo(s*.18,by+inner);g.quadraticCurveTo(s*.38,by-.05+arch-(f.brows==="angled"?.04:0),s*.58,by-inner*.35);g.stroke()}
  /* mouth */
  const my=.58,w=.3+e.open*.06,c=(f.calm?Math.min(e.smile,.05):e.smile)*.16;g.lineCap="round";
  if(e.open>.12){g.fillStyle="#5a1a1a";g.beginPath();g.moveTo(-w,my-c*.3);g.quadraticCurveTo(0,my+c+e.open*.28,w,my-c*.3);g.quadraticCurveTo(0,my-c*.6-e.open*.06,-w,my-c*.3);g.fill();stroke(g,lw*.8);
    if(e.teeth){g.fillStyle="#fff";g.beginPath();g.rect(-w*.7,my-c*.45-.02,w*1.4,.08);g.fill()}
    if(f.accessory==="mouthguard"){g.fillStyle="#3cd0ff";g.beginPath();g.rect(-w*.6,my-c*.4,w*1.2,.07);g.fill()}}
  else{g.beginPath();g.moveTo(-w,my-c*.2);g.quadraticCurveTo(0,my+c,w,my-c*.2);stroke(g,lw);if(f.accessory==="mouthguard"){g.fillStyle="#3cd0ff";g.beginPath();g.rect(-w*.5,my-.03,w,.06);g.fill()}}}
C.drawHeadBase=drawHeadBase;C.drawFeatures=drawFeatures;

/* offscreen cache: head base per face, drawn once at 96 px and reused (only transformed each frame) */
const CACHE=new Map();
/* the head is cached at the size it is drawn (in device pixels, in steps) so hair and beard edges stay sharp on phones */
function cachedHead(f,key,helmet,px){if(!hasDoc)return null;const R=px>80?128:px>48?84:48,k=key+"|s"+(STICKER.on?1:0)+"|"+JSON.stringify(f)+"|"+(helmet||"")+"|"+R;if(CACHE.has(k))return CACHE.get(k);if(CACHE.size>300)CACHE.clear();
  const c=document.createElement("canvas");if(!c.getContext)return null;c.width=c.height=R*4;const g=c.getContext("2d");if(!g||!g.setTransform)return null;g.setTransform(R,0,0,R,R*2,R*2.1);
  /* under a helmet the face is mostly skin and beard: draw a detected beard a little fuller so it reads */
  if(helmet&&f.facial&&f.facial!=="none")f={...f,beardDensity:Math.max(.75,f.beardDensity??.8)};
  if(helmet)drawHelmetBack(g,helmet);drawHeadBase(g,f,{lw:.09,noHang:!STICKER.on});const v={c:STICKER.on?sticker(c,R):c,R,ox:R*2,oy:R*2.1};CACHE.set(k,v);return v}
/* sticker: a white border around the whole head, built as one solid shape and shadowed once (no gray ridges) */
const STICKER={on:true};C.STICKER=STICKER;
function sticker(c,R){try{const W=c.width,mk=()=>{const x=document.createElement("canvas");x.width=x.height=W;return[x,x.getContext("2d")]};
  const[w,wg]=mk();wg.drawImage(c,0,0);wg.globalCompositeOperation="source-in";wg.fillStyle="#fff";wg.fillRect(0,0,W,W);
  const[u,ug]=mk(),r=R*.11;for(let a=0;a<16;a++)ug.drawImage(w,Math.cos(a/16*6.283)*r,Math.sin(a/16*6.283)*r);ug.drawImage(w,0,0);
  const[o,og]=mk();og.save();og.shadowColor="rgba(0,0,0,.4)";og.shadowBlur=R*.08;og.shadowOffsetY=R*.05;og.drawImage(u,0,0);og.restore();og.drawImage(c,0,0);return o}catch(e){return c}}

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
  const sig=sigOf(o.faceKey),J=joints(pose),f=sig?sigFace(o.face,sig):o.face,face=o.facing||1,sp=o.sport,c1=o.color||"#c9a227",c2=o.trim||(lum(c1)>.6?"#222":"#f2efe6"),sk=f.skin,lw=Math.max(1,u*.012);
  g.save();g.translate(x,y);g.rotate((pose.rot||0)*face*.9);g.scale(face*u,u*(pose.sq||1));
  const line=(a,b,w,col)=>{g.beginPath();g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1]);g.lineCap="round";g.strokeStyle=INK;g.lineWidth=w+lw*2/u;g.stroke();g.strokeStyle=col;g.lineWidth=w;g.stroke()};
  const shoe=(p,col)=>{g.fillStyle=col;g.beginPath();g.ellipse(p[0]+.035,p[1]-.012,.058,.03,0,0,7);g.fill();g.lineWidth=lw/u;g.strokeStyle=INK;g.stroke()};
  const pants=sp==="nfl"?(o.pants||"#e9e4d8"):c1,sock=sp==="nfl"?c1:"#f2efe6";
  if(sig)sigBack(g,sig,J,o,lw/u);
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
  if(sig)sigTorso(g,sig,L.torso);
  if(o.number!=null&&o.number!==""){g.save();g.scale(1,1);g.fillStyle=c2;g.font="900 0.11px Archivo, system-ui, sans-serif";g.textAlign="center";g.textBaseline="middle";g.fillText(String(o.number),0,-L.torso/2+.01);g.restore()}
  g.restore();
  /* front leg and arm */
  line(J.hip,J.fk,.09,pants);line(J.fk,J.ff,.068,sp==="nfl"?sock:sk);shoe(J.ff,sp==="nfl"?"#111":"#fafafa");
  line(J.sh,J.fe,.064,sp==="nfl"?c1:sk);line(J.fe,J.fhand,.055,sk);if(f.accessory==="sleeve"&&sp==="nba")line(J.fe,J.fhand,.055,c2);
  g.fillStyle=sk;g.beginPath();g.arc(J.fhand[0],J.fhand[1],.038,0,7);g.fill();g.lineWidth=lw/u;g.strokeStyle=INK;g.stroke();
  if(sig)sigLimbs(g,sig,J,sp,lw/u);
  /* head: cached base (skin, hair, ears, nose, beard), then live eyes, brows and mouth; NFL helmet over it */
  const hr=L.headR*(o.headScale||1),bob=o.bob||0;g.save();g.translate(J.head[0],J.head[1]+bob);g.rotate(pose.tilt*.5);
  const cached=!o.nocache&&cachedHead(f,o.faceKey||"",sp==="nfl"?c1:"",hr*u*((typeof root!=="undefined"&&root.devicePixelRatio)||1));
  g.save();g.scale(hr,hr);
  /* hanging hair (locs, braids, long, ponytail) swings with jumps and runs; it shows below the helmet in the NFL */
  if(sig)sigHeadBack(g,sig,o);
  if(HANG.has(f.hair)&&!(cached&&STICKER.on))drawHang(g,f,clamp((pose.y||0)*1.6+(o.bob||0)*14+(pose.lean||0)*-.4,-.35,.35),.07);
  if(cached){g.save();g.scale(1/cached.R,1/cached.R);g.translate(-cached.ox,-cached.oy);g.drawImage(cached.c,0,0);g.restore()}
  else{if(sp==="nfl")drawHelmetBack(g,c1);drawHeadBase(g,f,{lw:.09,lite:o.lite,noHang:true})}
  /* features shift a little toward where he faces (three-quarter look) */
  g.save();g.translate(.12,0);drawFeatures(g,f,o.expr||EX.neutral,o.look||[0,0],o.blink,{lw:.09});g.restore();
  if(sp==="nfl")drawHelmetFront(g,c1,c2);
  if(sig)sigHead(g,sig,o);
  g.restore();g.restore();
  g.restore();
  /* hand positions in screen space, for the ball */
  const tr=(p)=>{const r=(pose.rot||0)*face*.9,sx=p[0]*face*u,sy=p[1]*u*(pose.sq||1);return[x+sx*Math.cos(r)-sy*Math.sin(r),y+sx*Math.sin(r)+sy*Math.cos(r)]};
  return{f:tr(J.fhand),b:tr(J.bhand),head:tr([J.head[0],J.head[1]-L.headR*(o.headScale||1)*1.3])}}
function drawHelmetBack(g,c){g.fillStyle=c;g.beginPath();g.arc(0,-.05,1.18,Math.PI*.82,Math.PI*2.18);g.closePath();g.fill();stroke(g,.1)}
function drawHelmetFront(g,c,c2){g.fillStyle=c;g.beginPath();g.arc(0,-.05,1.18,Math.PI*1.08,Math.PI*1.92);g.quadraticCurveTo(0,-.55,-1.1,-.42);g.fill();stroke(g,.1);
  g.strokeStyle=c2||"#ddd";g.lineWidth=.12;g.beginPath();g.moveTo(-1.15,-.3);g.lineTo(1.15,-.3);g.stroke();
  g.strokeStyle="#9a9a9a";g.lineWidth=.08;g.beginPath();g.moveTo(-.85,.3);g.quadraticCurveTo(0,.42,.85,.3);g.moveTo(-.7,.78);g.quadraticCurveTo(0,.95,.7,.78);g.moveTo(0,.34);g.lineTo(0,.9);g.stroke()}
C.drawCharacter=drawCharacter;

/* ======================= nickname looks =======================
   A few players with famous nicknames wear a costume over their own cartoon (Chef Curry's chef hat, the Slim Reaper's hood
   and scythe...). Drawn on top of the normal body and poses, so every player keeps his own face and stays upright.
   Original drawings only: no other company's characters. Setting: "Nickname looks" (on by default). */
const SIG={"nba:3975":"chef","nba:3202":"reaper","nba:1966":"crown","nba:4594268":"ant","nba:5104157":"alien","nba:3032977":"laurel",
  "nba:3945274":"wizard","nba:3992":"beard","nba:6583":"brow","nba:3102531":"unicorn","nba:4277905":"ice","nba:6450":"klaw","nba:3908809":"spida",
  "nba:3149673":"flames","nba:6430":"bucket","nba:6606":"watch","nba:3936299":"arrow",
  "nfl:33:D.Henry":"crown","nfl:12:T.Kelce":"yeti","nfl:8:A.Brown":"sun","nfl:8:S.Brown":"sun","nfl:12:P.Mahomes":"spotlight","nfl:4:J.Burrow":"shades","nfl:33:L.Jackson":"action"};
C.SIG=SIG;C.sigOn=true;C.setSig=on=>{C.sigOn=!!on;bump()};
const sigOf=key=>C.sigOn&&key?lookIn(SIG,key):null;C.sigOf=sigOf;
/* face changes that belong in the cached head */
function sigFace(f,sig){if(sig==="alien")return{...f,skin:mix(f.skin,"#5fe08a",.5)};if(sig==="beard")return{...f,facial:"beardLong",beardDensity:1};if(sig==="brow")return{...f,brows:"thick",browThick:1};return f}
function mix(a,b,t){const A=hexRgb(a),B=hexRgb(b);if(!A||!B)return a;return"#"+A.map((v,i)=>Math.round(v+(B[i]-v)*t).toString(16).padStart(2,"0")).join("")}
function hexRgb(h){const m=String(h||"").match(/^#([0-9a-f]{6})$/i);return m?m[1].match(/../g).map(x=>parseInt(x,16)):null}
/* behind the whole player (body space, u units; J = joints) */
function sigBack(g,sig,J,o,lw){const t=o.t||0,run=o.clip==="run"||o.clip==="carry"||o.clip==="dribble";
  if(sig==="reaper"){/* a dark cape from the shoulders to the knees */g.fillStyle="#1b1622";g.beginPath();g.moveTo(J.sh[0]-.12,J.sh[1]-.02);g.quadraticCurveTo(J.hip[0]-.24,J.hip[1]+.05,J.bk[0]-.16,J.bk[1]+.06);g.lineTo(J.fk[0]+.05,J.fk[1]+.08);g.quadraticCurveTo(J.hip[0]+.05,J.hip[1],J.sh[0]+.1,J.sh[1]-.02);g.closePath();g.fill();g.lineWidth=lw;g.strokeStyle=INK;g.stroke()}
  if(sig==="spotlight"&&(o.clip==="throw"||o.clip==="dropback")){g.save();g.globalAlpha=.22;g.fillStyle="#fff3c4";g.beginPath();g.moveTo(-.08,-2.6);g.lineTo(.08,-2.6);g.lineTo(.42,.05);g.lineTo(-.42,.05);g.closePath();g.fill();g.globalAlpha=.35;g.beginPath();g.ellipse(0,.02,.42,.07,0,0,7);g.fill();g.restore()}
  if((sig==="arrow"||sig==="action")&&run){g.save();g.lineCap="round";const col=sig==="arrow"?"#4aa8ff":"#f5d77a";
    for(let i=0;i<3;i++){const y=J.hip[1]-.25+i*.16,len=.35+((t*3+i)%1)*.15;g.globalAlpha=.55-i*.12;g.strokeStyle=col;g.lineWidth=.035-i*.006;g.beginPath();g.moveTo(-.18,y);g.lineTo(-.18-len,y);g.stroke()}
    if(sig==="arrow"){g.globalAlpha=.8;g.fillStyle=col;g.beginPath();g.moveTo(-.2,J.hip[1]-.09);g.lineTo(-.34,J.hip[1]-.17);g.lineTo(-.34,J.hip[1]-.01);g.closePath();g.fill()}g.restore()}}
/* on the jersey, inside the torso's frame */
function sigTorso(g,sig,L0){if(sig==="spida"){g.save();g.fillStyle="#111";g.strokeStyle="#111";g.lineWidth=.008;g.beginPath();g.ellipse(0,-L0*.86,.026,.034,0,0,7);g.fill();g.beginPath();g.arc(0,-L0*.94,.016,0,7);g.fill();
    for(const s of[-1,1])for(let i=0;i<4;i++){const a=-.6+i*.4;g.beginPath();g.moveTo(0,-L0*.86);g.quadraticCurveTo(s*.05,-L0*.86+a*.05-.02,s*.065,-L0*.86+a*.06+.02);g.stroke()}g.restore()}}
/* over the arms and hands (body space) */
function sigLimbs(g,sig,J,sp,lw){
  if(sig==="klaw"){for(const h of[J.fhand,J.bhand]){g.fillStyle=h===J.bhand?"#8a5a3c":"#a06a46";g.beginPath();g.arc(h[0],h[1],.06,0,7);g.fill();g.lineWidth=lw;g.strokeStyle=INK;g.stroke();g.fillStyle="#f2efe6";
    for(let i=-1;i<=1;i++){g.beginPath();g.moveTo(h[0]+i*.03-.01,h[1]-.04);g.lineTo(h[0]+i*.035,h[1]-.095);g.lineTo(h[0]+i*.03+.012,h[1]-.04);g.closePath();g.fill();g.stroke()}}}
  if(sig==="watch"){const a=J.fe,b=J.fhand,w=[a[0]+(b[0]-a[0])*.72,a[1]+(b[1]-a[1])*.72];g.fillStyle="#222";g.fillRect(w[0]-.05,w[1]-.032,.1,.064);g.fillStyle="#f5d77a";g.beginPath();g.arc(w[0],w[1],.034,0,7);g.fill();g.strokeStyle=INK;g.lineWidth=lw;g.stroke()}
  if(sig==="spida"){g.save();g.strokeStyle="rgba(20,20,20,.65)";g.lineWidth=.006;for(const[a,b]of[[J.sh,J.fe],[J.fe,J.fhand]]){for(let i=1;i<4;i++){const p=[a[0]+(b[0]-a[0])*i/4,a[1]+(b[1]-a[1])*i/4];g.beginPath();g.moveTo(p[0]-.03,p[1]-.02);g.lineTo(p[0]+.03,p[1]+.02);g.moveTo(p[0]-.03,p[1]+.02);g.lineTo(p[0]+.03,p[1]-.02);g.stroke()}}g.restore()}
  if(sig==="yeti"){g.fillStyle="#f4f1ea";for(const p of[J.sh,J.fe,J.be,[J.hip[0],J.hip[1]-.02]])for(let i=0;i<4;i++){g.beginPath();g.arc(p[0]+(i-1.5)*.03,p[1]+((i%2)?.015:-.01),.028,0,7);g.fill()}}
  if(sig==="reaper"){/* scythe in the back hand */const h=J.bhand;g.lineCap="round";g.strokeStyle=INK;g.lineWidth=.04;g.beginPath();g.moveTo(h[0]+.02,h[1]+.25);g.lineTo(h[0]-.03,h[1]-.62);g.stroke();g.strokeStyle="#7a5a3a";g.lineWidth=.024;g.stroke();
    g.fillStyle="#d8dde3";g.beginPath();g.moveTo(h[0]-.03,h[1]-.62);g.quadraticCurveTo(h[0]+.3,h[1]-.78,h[0]+.48,h[1]-.42);g.quadraticCurveTo(h[0]+.24,h[1]-.6,h[0]-.02,h[1]-.53);g.closePath();g.fill();g.lineWidth=lw;g.stroke()}}
/* behind the head (head space: radius 1, top of hair about -1.1; NFL helmet radius 1.18) */
function sigHeadBack(g,sig,o){const t=o.t||0;
  if(sig==="sun"){g.save();g.fillStyle="#ffcf4a";g.globalAlpha=.85;for(let i=0;i<14;i++){const a=i/14*Math.PI*2+t*.4;g.beginPath();g.moveTo(Math.cos(a-.09)*1.3,-.05+Math.sin(a-.09)*1.3);g.lineTo(Math.cos(a)*(1.95+(i%2)*.25),-.05+Math.sin(a)*(1.95+(i%2)*.25));g.lineTo(Math.cos(a+.09)*1.3,-.05+Math.sin(a+.09)*1.3);g.closePath();g.fill()}
    g.globalAlpha=.5;g.beginPath();g.arc(0,-.05,1.45,0,7);g.fill();g.restore()}
  if(sig==="reaper"){g.fillStyle="#1b1622";g.beginPath();g.ellipse(0,0,1.34,1.42,0,0,7);g.fill();stroke(g,.1)}
  if(sig==="flames"){g.save();for(let i=0;i<7;i++){const x=-.8+i*.27,h=.55+((Math.sin(t*9+i*1.7)+1)/2)*.35+(i===3?.25:0);g.fillStyle=i%2?"#ff7a1a":"#ffb02e";g.beginPath();g.moveTo(x-.16,-.85);g.quadraticCurveTo(x-.12,-1-h*.6,x,-1.05-h);g.quadraticCurveTo(x+.12,-1-h*.6,x+.16,-.85);g.closePath();g.fill()}
    g.fillStyle="#ffe07a";for(let i=0;i<4;i++){const x=-.55+i*.37,h=.3+((Math.sin(t*11+i)+1)/2)*.2;g.beginPath();g.moveTo(x-.09,-.9);g.quadraticCurveTo(x,-1-h*.8,x,-1.02-h);g.quadraticCurveTo(x,-1-h*.8,x+.09,-.9);g.fill()}g.restore()}}
/* over the head, after the face (and the NFL helmet) */
function sigHead(g,sig,o){const nfl=o.sport==="nfl",top=nfl?-1.2:-1.02,t=o.t||0;
  if(sig==="chef"){g.fillStyle="#ffffff";g.beginPath();g.moveTo(-.78,top+.32);g.lineTo(-.7,top-.12);g.lineTo(.7,top-.12);g.lineTo(.78,top+.32);g.quadraticCurveTo(0,top+.42,-.78,top+.32);g.fill();stroke(g,.08);
    for(const[x,y,r]of[[-.5,top-.42,.42],[.5,top-.42,.42],[0,top-.68,.5]]){g.beginPath();g.arc(x,y,r,0,7);g.fill();stroke(g,.08)}g.fillStyle="#ffffff";g.fillRect(-.66,top-.5,1.32,.42)}
  if(sig==="crown"){const y=top+.08;g.fillStyle="#f2c230";g.beginPath();g.moveTo(-.72,y);g.lineTo(-.78,y-.55);g.lineTo(-.42,y-.28);g.lineTo(0,y-.72);g.lineTo(.42,y-.28);g.lineTo(.78,y-.55);g.lineTo(.72,y);g.closePath();g.fill();stroke(g,.08);
    g.fillStyle="#d6303b";g.beginPath();g.arc(0,y-.18,.1,0,7);g.fill();g.fillStyle="#2e8bd6";g.beginPath();g.arc(-.42,y-.12,.07,0,7);g.arc(.42,y-.12,.07,0,7);g.fill();
    g.fillStyle="#fff6c4";for(const[x,yy]of[[-.78,y-.55],[0,y-.72],[.78,y-.55]]){g.beginPath();g.arc(x,yy,.07,0,7);g.fill()}}
  if(sig==="ant"){/* an original bug helmet: a shell over the hair with a center ridge, plus antennae */g.fillStyle="#b3262e";g.beginPath();g.arc(0,-.12,1.08,Math.PI*1.04,Math.PI*1.96);g.quadraticCurveTo(0,-.62,-1.06,-.32);g.fill();stroke(g,.09);
    g.strokeStyle="rgba(0,0,0,.35)";g.lineWidth=.07;g.beginPath();g.moveTo(0,-1.18);g.lineTo(0,-.55);g.moveTo(-.55,-1.03);g.quadraticCurveTo(-.3,-.7,-.28,-.6);g.moveTo(.55,-1.03);g.quadraticCurveTo(.3,-.7,.28,-.6);g.stroke();
    g.fillStyle="rgba(255,255,255,.35)";g.beginPath();g.ellipse(-.38,-.92,.22,.08,-.4,0,7);g.fill();antenna(g,-.32,-1.12,-.75,-1.95,t,"#2a1d16");antenna(g,.32,-1.12,.78,-1.92,t+.5,"#2a1d16")}
  if(sig==="alien"){antenna(g,-.38,top+.05,-.7,top-.75,t,"#4caf50",true);antenna(g,.38,top+.05,.72,top-.72,t+.5,"#4caf50",true)}
  if(sig==="laurel"){g.save();for(const s of[-1,1])for(let i=0;i<6;i++){const a=Math.PI*(1.02+i*.085),x=Math.cos(a)*1.0*s*-1,y=-.1+Math.sin(a)*1.0;g.fillStyle=i%2?"#4f8a3a":"#6aa84f";g.beginPath();g.ellipse(s*Math.abs(x),y,.2,.09,s*(-.9+i*.3),0,7);g.fill();g.lineWidth=.05;g.strokeStyle="#2e5a22";g.stroke()}g.restore()}
  if(sig==="wizard"){const y=top+.18;g.fillStyle="#3b2a7a";g.beginPath();g.moveTo(-.85,y);g.quadraticCurveTo(-.2,y-.6,.15,y-1.75);g.quadraticCurveTo(.25,y-.6,.85,y);g.closePath();g.fill();stroke(g,.08);
    g.beginPath();g.ellipse(0,y,1.12,.22,0,0,7);g.fill();stroke(g,.08);g.fillStyle="#f5d77a";for(const[x,yy,r]of[[-.25,y-.5,.1],[.12,y-1.05,.08],[.3,y-.35,.07]])star(g,x,yy,r)}
  if(sig==="brow"){g.strokeStyle="#1a1410";g.lineWidth=.13;g.lineCap="round";g.beginPath();g.moveTo(-.1,-.36);g.quadraticCurveTo(.12,-.42,.34,-.36);g.stroke()}
  if(sig==="beard"){g.fillStyle="#1d1411";g.beginPath();g.moveTo(-.8,.3);g.quadraticCurveTo(-.85,1.25,0,1.55);g.quadraticCurveTo(.85,1.25,.8,.3);g.quadraticCurveTo(.4,.95,0,.98);g.quadraticCurveTo(-.4,.95,-.8,.3);g.fill()}
  if(sig==="unicorn"){g.fillStyle="#f6e7b0";g.beginPath();g.moveTo(-.22,top+.4);g.lineTo(.06,top-1.05);g.lineTo(.3,top+.4);g.closePath();g.fill();stroke(g,.07);g.strokeStyle="#c9a227";g.lineWidth=.05;for(let i=1;i<5;i++){const y=top+.4-i*.28;g.beginPath();g.moveTo(-.2+i*.055,y+.07);g.lineTo(.27-i*.05,y-.05);g.stroke()}}
  if(sig==="ice"){g.fillStyle="#bfeaff";for(let i=0;i<7;i++){const x=-.78+i*.26;g.beginPath();g.moveTo(x-.1,top+.08);g.lineTo(x,top-.28-(i%2)*.12);g.lineTo(x+.1,top+.08);g.closePath();g.fill();g.lineWidth=.04;g.strokeStyle="#5fb8e8";g.stroke()}
    g.fillStyle="#ffffff";for(let i=0;i<3;i++){const a=t*2+i*2.1;star(g,Math.cos(a)*1.25,-.3+Math.sin(a)*1.1,.09)}}
  if(sig==="bucket"){const y=top+.3;g.fillStyle="#d9c7a0";g.beginPath();g.ellipse(0,y,1.25,.24,0,0,7);g.fill();stroke(g,.08);g.beginPath();g.moveTo(-.85,y);g.lineTo(-.7,y-.72);g.quadraticCurveTo(0,y-.86,.7,y-.72);g.lineTo(.85,y);g.closePath();g.fill();stroke(g,.08);
    g.fillStyle="#b7a37a";g.fillRect(-.82,y-.2,1.64,.14)}
  if(sig==="reaper"){/* the hood over the head, face open */g.fillStyle="#1b1622";g.beginPath();g.ellipse(0,0,1.34,1.42,0,0,7);g.ellipse(.08,.18,.92,1.0,0,0,7);g.fill("evenodd");g.lineWidth=.08;g.strokeStyle=INK;g.beginPath();g.ellipse(.08,.18,.92,1.0,0,0,7);g.stroke()}
  if(sig==="yeti"){g.fillStyle="#f4f1ea";for(let i=0;i<11;i++){const a=Math.PI*(.85+i*.13),r=1.2;g.beginPath();g.arc(Math.cos(a)*r,-.05+Math.sin(a)*r,.2,0,7);g.fill()}}
  if(sig==="shades"){g.fillStyle="#111";for(const x of[-.26,.5]){g.beginPath();g.ellipse(x,-.02,.24,.17,0,0,7);g.fill()}g.strokeStyle="#111";g.lineWidth=.07;g.beginPath();g.moveTo(-.02,-.05);g.lineTo(.26,-.05);g.stroke();
    g.fillStyle="rgba(255,255,255,.45)";g.beginPath();g.ellipse(-.32,-.08,.08,.04,-.4,0,7);g.ellipse(.44,-.08,.08,.04,-.4,0,7);g.fill()}
  if(sig==="action"){g.fillStyle="#f5d77a";star(g,1.25,-1.0,.22);star(g,-1.25,-.9,.14)}}
function antenna(g,x0,y0,x1,y1,t,col,glow){const sw=Math.sin(t*4)*.08;g.strokeStyle=INK;g.lineWidth=.12;g.lineCap="round";g.beginPath();g.moveTo(x0,y0);g.quadraticCurveTo((x0+x1)/2+sw,y1+.35,x1+sw,y1);g.stroke();g.strokeStyle=col;g.lineWidth=.06;g.stroke();
  g.fillStyle=glow?"#b6ff8a":col;g.beginPath();g.arc(x1+sw,y1,.15,0,7);g.fill();stroke(g,.06)}
function star(g,x,y,r){g.beginPath();for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,rr=i%2?r*.45:r;g.lineTo(x+Math.cos(a)*rr,y+Math.sin(a)*rr)}g.closePath();g.fill()}


/* ======================= scene ======================= */
let crowdC=null,crowdKey="";
function crowd(g,W,H,top,bot,sp,lite){if(lite)return;const k=W+"x"+H+sp;if(!crowdC||crowdKey!==k){crowdKey=k;if(hasDoc){crowdC=document.createElement("canvas");crowdC.width=Math.max(1,Math.round(W));crowdC.height=Math.max(1,Math.round(bot-top));const c=crowdC.getContext&&crowdC.getContext("2d");if(c&&c.fillRect)paintCrowd(c,W,bot-top,sp);else crowdC=null}}
  if(crowdC&&g.drawImage)g.drawImage(crowdC,0,top);else paintCrowd(g,W,bot-top,sp,top)}
function paintCrowd(g,W,h,sp,oy){oy=oy||0;g.fillStyle=sp==="nba"?"#17120a":"#0e130c";g.fillRect(0,oy,W,h);const cols=["#3a3226","#5a4a2e","#2e3a4a","#4a2e2e","#6b5a3a","#2f2f2f"];
  for(let r=0;r<4;r++){const y=oy+h*(.2+r*.22),s=Math.max(3,h*.08);for(let x=(r%2)*s;x<W+s;x+=s*1.6){const c=cols[(hash(x+"|"+r)%cols.length)];g.fillStyle=c;g.beginPath();g.arc(x,y,s*.55,0,7);g.fill();g.fillRect(x-s*.7,y+s*.4,s*1.4,s*.9)}}
  g.fillStyle="rgba(201,162,39,.55)";g.fillRect(0,oy+h-3,W,3)}
function poly(g,c,sp,pts,z){g.beginPath();pts.forEach((p,i)=>{const q=side.project(c,sp,p[0],p[1],z||0);i?g.lineTo(q[0],q[1]):g.moveTo(q[0],q[1])})}
/* the Sharpline mark painted on the floor: 48 lines meeting at a point, black and gold, low opacity (drawn in code) */
function groundLogo(g,c,sp,cx,cy,R,al){const P=(x,y)=>side.project(c,sp,x,y,0);g.save();g.globalAlpha=al;
  const apex=P(cx,cy+R*.62);g.beginPath();for(let i=0;i<48;i++){const u=i/47,b=P(cx-R+2*R*u,cy-R*.62+Math.sin(u*Math.PI)*R*.12);g.moveTo(apex[0],apex[1]);g.lineTo(b[0],b[1])}
  g.strokeStyle="rgba(10,10,10,.9)";g.lineWidth=Math.max(.6,c.k*.07);g.stroke();
  const b0=P(cx,cy-R*.5);g.beginPath();g.moveTo(apex[0],apex[1]);g.lineTo(b0[0],b0[1]);g.strokeStyle="#d4af37";g.lineWidth=Math.max(1.2,c.k*.22);g.stroke();
  g.beginPath();for(let i=0;i<=40;i++){const a=i/40*Math.PI*2,q=P(cx+Math.cos(a)*R*1.12,cy+Math.sin(a)*R*1.12);i?g.lineTo(q[0],q[1]):g.moveTo(q[0],q[1])}g.strokeStyle="#d4af37";g.lineWidth=Math.max(1,c.k*.12);g.stroke();g.restore()}
/* painted block letters along the ground, running across the width (end zones, baselines); x fixed, y from y0 to y1 */
function groundWord(g,c,sp,x,y0,y1,word,size,col,al){const w=String(word||"").toUpperCase().slice(0,12);if(!w)return;const n=w.length,step=Math.min((y1-y0)/n,size*1.05);const mid=(y0+y1)/2;g.save();g.globalAlpha=al;g.fillStyle=col;g.textAlign="center";g.textBaseline="middle";
  for(let i=0;i<n;i++){const y=mid+(i-(n-1)/2)*step,q=side.project(c,sp,x,y,0),q2=side.project(c,sp,x,y+step*.5,0);const sq=Math.max(.15,Math.abs(q[1]-q2[1])/(c.k*q[2]*step*.5));
    g.save();g.translate(q[0],q[1]);g.scale(1,sq);g.font=`900 ${Math.max(6,c.k*size*q[2])}px Archivo, system-ui, sans-serif`;g.fillText(w[n-1-i],0,0);g.restore()}g.restore()}
function drawCourt(g,c,o){const sp="nba",S=o.S||{},T=S.teams||{};g.fillStyle="#b9844a";poly(g,c,sp,[[-6,0],[100,0],[100,50],[-6,50]]);g.fill();
  if(!o.lite){/* boards with staggered seams and a little grain */g.strokeStyle="rgba(90,50,20,.22)";g.lineWidth=1;for(let y=2;y<50;y+=2.5){poly(g,c,sp,[[-6,y],[100,y]]);g.stroke()}
    g.strokeStyle="rgba(90,50,20,.16)";g.beginPath();for(let r=0;r<20;r++){const y=r*2.5;for(let x=-6+(r%3)*4.5;x<100;x+=13.5){const a=side.project(c,sp,x,y,0),b=side.project(c,sp,x,y+2.5,0);g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1])}}g.stroke();
    g.strokeStyle="rgba(255,230,190,.07)";g.beginPath();for(let r=0;r<20;r++){const y=r*2.5+1.2;for(let x=-6;x<100;x+=7){const a=side.project(c,sp,x+(hash(r+"|"+x)%30)/10,y,0),b=side.project(c,sp,x+3+(hash(x+"|"+r)%30)/10,y+.2,0);g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1])}}g.stroke();
    const gr=g.createLinearGradient?g.createLinearGradient(0,c.back,0,c.near):null;if(gr&&gr.addColorStop){gr.addColorStop(0,"rgba(0,0,0,.25)");gr.addColorStop(1,"rgba(255,220,160,.08)");g.fillStyle=gr;poly(g,c,sp,[[-6,0],[100,0],[100,50],[-6,50]]);g.fill()}}
  /* the home team's name on both baselines, the Sharpline mark at center court */
  const hn=T.homeName||T.homeAb||"";if(!o.lite){groundWord(g,c,sp,-3.2,6,44,hn,3.6,T.homeColor||"#7a5a2a",.55);groundWord(g,c,sp,97.2,6,44,hn,3.6,T.homeColor||"#7a5a2a",.55)}
  g.strokeStyle="rgba(255,255,255,.85)";g.lineWidth=Math.max(1.2,c.k*.12);const ln=pts=>{poly(g,c,sp,pts);g.stroke()};
  ln([[0,0],[94,0],[94,50],[0,50],[0,0]]);ln([[47,0],[47,50]]);
  const circ=(cx,cy,r,a0,a1)=>{const P=[];for(let i=0;i<=28;i++){const a=a0+(a1-a0)*i/28;P.push([cx+Math.cos(a)*r,cy+Math.sin(a)*r])}return P};ln(circ(47,25,6,0,Math.PI*2));
  groundLogo(g,c,sp,47,25,4.6,o.lite?.18:.28);
  /* painted lanes in the home team's color */
  const lc=T.homeColor||"#c9a227";for(const [bx,d] of [[5.25,1],[88.75,-1]]){const base=d>0?0:94;g.save();g.globalAlpha=.62;g.fillStyle=lc;poly(g,c,sp,[[base,17],[base+d*19,17],[base+d*19,33],[base,33]]);g.fill();g.restore();ln([[base,17],[base+d*19,17],[base+d*19,33],[base,33]]);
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
function drawField(g,c,S,o){const sp="nfl",T=S.teams||{},p=(x,y,z)=>side.project(c,sp,x,y,z);
  /* the surround beyond the sidelines, then the field */
  g.fillStyle="#24561f";poly(g,c,sp,[[-14,-4],[114,-4],[114,58],[-14,58]]);g.fill();g.fillStyle="#2f6b2a";poly(g,c,sp,[[-10,0],[110,0],[110,53.3],[-10,53.3]]);g.fill();
  /* mowed stripes, every 5 yards */
  if(!o.lite){g.fillStyle="rgba(0,0,0,.07)";for(let x=0;x<100;x+=10){poly(g,c,sp,[[x,0],[x+5,0],[x+5,53.3],[x,53.3]]);g.fill()}}
  /* end zones in team colors, the team name in painted block letters */
  const ez=(x0,x1,col,name)=>{g.fillStyle=col;poly(g,c,sp,[[x0,0],[x1,0],[x1,53.3],[x0,53.3]]);g.fill();if(!o.lite)groundWord(g,c,sp,(x0+x1)/2,4,49.3,name,7.2,"rgba(255,255,255,.88)",1);else{const q=p((x0+x1)/2,26.65,0);g.fillStyle="rgba(255,255,255,.85)";g.font=`900 ${Math.max(10,c.k*3.2)}px Archivo, system-ui, sans-serif`;g.textAlign="center";g.textBaseline="middle";g.fillText(String(name||"").toUpperCase(),q[0],q[1])}};
  ez(-10,0,T.homeColor||"#7a1f1f",T.homeName||T.homeAb);ez(100,110,T.awayColor||"#1f4f7a",T.awayName||T.awayAb);
  /* yard lines, the sideline border, hash marks */
  g.strokeStyle="rgba(255,255,255,.8)";g.lineWidth=Math.max(1,c.k*.12);for(let x=0;x<=100;x+=5){poly(g,c,sp,[[x,0],[x,53.3]]);g.stroke()}
  g.fillStyle="rgba(255,255,255,.9)";poly(g,c,sp,[[-10,-1.6],[110,-1.6],[110,0],[-10,0]]);g.fill();poly(g,c,sp,[[-10,53.3],[110,53.3],[110,54.9],[-10,54.9]]);g.fill();
  if(!o.lite){g.beginPath();for(let x=1;x<100;x++){if(x%5===0)continue;for(const y of [.6,23.58,29.72,52.7]){const a=p(x,y-.35,0),b=p(x,y+.35,0);g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1])}}g.strokeStyle="rgba(255,255,255,.75)";g.lineWidth=Math.max(.8,c.k*.08);g.stroke()}
  /* yard numbers on both sides with arrows pointing to the nearer goal */
  g.fillStyle="rgba(255,255,255,.88)";g.textAlign="center";g.textBaseline="middle";
  for(let x=10;x<100;x+=10){const v=x<=50?x:100-x;for(const y of [7,46.3]){const q=p(x,y,0);g.font=`800 ${Math.max(8,c.k*1.8*q[2])}px Archivo, system-ui, sans-serif`;g.fillText(String(v),q[0],q[1]);
      if(v!==50&&!o.lite){const dirA=x<50?-1:1,a=p(x+dirA*2.9,y,0),r=Math.max(2,c.k*.45*q[2]);g.beginPath();g.moveTo(a[0]+dirA*r,a[1]);g.lineTo(a[0],a[1]-r*.7);g.lineTo(a[0],a[1]+r*.7);g.closePath();g.fill()}}}
  /* the Sharpline mark at midfield */
  groundLogo(g,c,sp,50,26.65,5.2,o.lite?.16:.26);
  const stripe=(x,col)=>{if(x==null||x<=0||x>=100)return;g.strokeStyle=col;g.lineWidth=Math.max(2.5,c.k*.45);poly(g,c,sp,[[x,0],[x,53.3]]);g.stroke()};stripe(S.los,"#3d7bff");stripe(S.firstDown,"#f5c518");
  /* goalposts with padded bases */
  for(const gx of [-10,110]){const b=p(gx,26.65,0),cb=p(gx,26.65,3.3),u0=p(gx,23.6,3.3),u1=p(gx,29.7,3.3),t0=p(gx,23.6,10),t1=p(gx,29.7,10),pad=p(gx,26.65,1.6);
    g.strokeStyle="#f5c518";g.lineWidth=Math.max(2,c.k*.35);g.beginPath();g.moveTo(b[0],b[1]);g.lineTo(cb[0],cb[1]);g.moveTo(u0[0],u0[1]);g.lineTo(u1[0],u1[1]);g.moveTo(u0[0],u0[1]);g.lineTo(t0[0],t0[1]);g.moveTo(u1[0],u1[1]);g.lineTo(t1[0],t1[1]);g.stroke();
    g.strokeStyle="#20242c";g.lineWidth=Math.max(4,c.k*.9);g.beginPath();g.moveTo(b[0],b[1]);g.lineTo(pad[0],pad[1]);g.stroke()}}

/* ======================= one frame ======================= */
const QUAL={level:0};C.quality=QUAL;
function drawFrame(g,W,H,S,t,o){o=o||{};TAGS.length=0;const pr=o.dpr||1,lite=(o.quality!=null?o.quality:QUAL.level)>=1;g.setTransform(pr,0,0,pr,0,0);if(g.clearRect)g.clearRect(0,0,W,H);
  /* o.reserve: pixels kept free at the bottom for the scorebug; the scene is framed above them */
  const sp=S.sport==="nfl"?"nfl":"nba",res=o.reserve||0,c=camAt(S,t,W,H-res),Q=SPORT[sp];if(res)c.near=H-res-2;g.fillStyle="#0b0906";g.fillRect(0,0,W,H);crowd(g,W,H,0,c.back,sp,lite);
  if(sp==="nba")drawCourt(g,c,{lite,S});else drawField(g,c,S,{lite});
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
/* the play's main players (scorer, passer, ball carrier) get a bigger head so their faces read at replay size */
const MAIN=new Set(["shooter","assister","handler","passer","rusher","receiver","returner","interceptor"]);C.MAIN=MAIN;
function drawActor(g,c,S,x,t,u0,lite){const sp=S.sport,a=x.a,q=x.q,u=u0*q[2],f=faceFor(faceKey(S,a));
  /* named players: a soft gold glow at the feet, then the shadow */
  if(a.label&&!lite&&g.createRadialGradient){const gr=g.createRadialGradient(q[0],q[1],0,q[0],q[1],u*.34);if(gr&&gr.addColorStop){gr.addColorStop(0,"rgba(245,215,122,.42)");gr.addColorStop(1,"rgba(245,215,122,0)");g.fillStyle=gr;g.beginPath();g.ellipse(q[0],q[1],u*.34,u*.1,0,0,7);g.fill()}}
  /* shadow */g.fillStyle="rgba(0,0,0,.35)";g.beginPath();g.ellipse(q[0],q[1],u*.2*(1-Math.min(.5,x.pose.y*.6)),u*.05,0,0,7);g.fill();
  const b=root.Replay.ballAt(S,t),bq=side.project(c,sp,b[0],b[1],b[2]),hq=[q[0],q[1]-u*.85],look=[(bq[0]-hq[0])/(u*2)*(x.st.face||1),(bq[1]-hq[1])/(u*2)];
  const blink=(t+hash(a.key)%400/100)%3.7<.12,bob=x.st.clip==="run"||x.st.clip==="carry"||x.st.clip==="dribble"?Math.sin(x.st.ph*Math.PI*4)*.015:0;
  const r=drawCharacter(g,q[0],q[1],u,x.pose,{face:f,faceKey:faceKey(S,a),color:a.color,sport:sp,facing:x.st.face,expr:exprAt(S,a,t),look,blink,bob,number:a.jersey,lite,headScale:MAIN.has(a.role)?1.18:1,t,clip:x.st.clip});x.hands=r;
  /* name tag above the head */
  const tag=tagName(a);if(tag){g.font=`800 ${Math.max(9,Math.min(13,u*.085))}px Archivo, system-ui, sans-serif`;g.textAlign="center";g.textBaseline="bottom";const w=(g.measureText?g.measureText(tag).width:tag.length*6)+8,hh=Math.max(12,Math.min(17,u*.12));
    /* a tag that would cover one already drawn this frame moves up above it */
    let ty=r.head[1];const hit=y=>TAGS.some(q=>r.head[0]-w/2<q[0]+q[2]+2&&r.head[0]+w/2>q[0]-2&&y-hh-2<q[1]+q[3]+1&&y-2>q[1]-1);for(let i=0;i<4&&hit(ty);i++)ty=Math.min(...TAGS.filter(q=>r.head[0]-w/2<q[0]+q[2]+2&&r.head[0]+w/2>q[0]-2).map(q=>q[1]))-1;
    g.fillStyle="rgba(0,0,0,.65)";g.fillRect(r.head[0]-w/2,ty-hh-2,w,hh);g.fillStyle="#f2efe6";g.fillText(tag,r.head[0],ty-3);x.tag=[r.head[0]-w/2,ty-hh-2,w,hh];TAGS.push(x.tag)}}
const TAGS=[];
/* name tags: first initial, last name, number: "A. Caruso, #9" (NFL play-by-play gives "J.Burrow": "J. Burrow") */
function tagName(a){const lab=String(a.label||"").trim();if(!lab)return"";let n=lab;const f=String(a.full||"").trim();
  const m=(f||lab).match(/^([A-Z])[A-Za-z'\-]?\.\s*(.+)$/);if(m)n=m[1]+". "+m[2];else if(f&&/\s/.test(f)){const w=f.split(/\s+/);n=w[0][0].toUpperCase()+". "+w.slice(1).join(" ")}
  return n+(a.jersey?", #"+a.jersey:"")}C.tagName=tagName;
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
  const nice=v=>LABELS[v]||(v==="manbun"?"man bun":v);
  const colorIn=k=>`<label class="fe-pick"><input type="color" data-fec="${k}" value="${isHex(f[k])?f[k]:k==="beardColor"&&isHex(f.hairColor)?f.hairColor:"#3a2416"}"> Any color</label>`;
  const slider=k=>`<div class="fe-r"><b>${SLIDE[k]}</b><input class="fe-sl" type="range" min="0" max="100" step="1" data-fes="${k}" value="${Math.round((f[k]!=null?f[k]:.5)*100)}" aria-label="${SLIDE[k]}"></div>`;
  const beardRow=()=>`<div class="fe-r"><b>${LABELS.beardColor}</b><div class="fe-o"><button class="fe-b${f.beardColor==="same"?" on":""}" data-fe="beardColor|same">Same as hair</button>${PARTS.hairColor.map(v=>`<button class="fe-c${f.beardColor===v?" on":""}" data-fe="beardColor|${v}" style="background:${v}" aria-label="Beard color ${v}"></button>`).join("")}${colorIn("beardColor")}</div></div>`;
  /* copy a look from any player you've already edited (hair, beard, brows, skin) */
  const saved=Object.entries(store.get()).filter(([k,v])=>k!==key&&v&&v._n);
  const copyRow=()=>saved.length?`<div class="fe-r"><b>Copy look from another player</b><select data-fecopy="1"><option value="">Choose a player…</option>${saved.map(([k,v])=>`<option value="${escH(k)}">${escH(v._n)}</option>`).join("")}</select></div>`:"";
  const row=k=>`<div class="fe-r"><b>${LABELS[k]}${L0&&(k==="skin"&&L0.skin||k==="hairColor"&&L0.hairColor)?" (first: matched to his photo)":""}</b><div class="fe-o">${opts(k).map(v=>/^#/.test(v)?`<button class="fe-c${f[k]===v?" on":""}" data-fe="${k}|${v}" style="background:${v}" aria-label="${LABELS[k]} ${v}"></button>`:`<button class="fe-b${f[k]===v?" on":""}" data-fe="${k}|${v}">${escH(nice(v))}</button>`).join("")}${k==="hairColor"?colorIn("hairColor"):""}</div></div>${k==="hair"?slider("hairLen"):k==="facial"?beardRow()+slider("beardDensity"):k==="brows"?slider("browThick"):""}`;
  const render=()=>{sh.innerHTML=`<div class="sheet-bg" data-feclose="1"></div><div class="sheet-in"><div class="sheet-h"><div><div class="eyebrow">Edit face</div><h2>${escH(name||"Player")}</h2></div><button class="x" data-feclose="1">×</button></div>
    <canvas class="fe-cv" style="width:100%"></canvas><div class="fe-act"><button class="addbtn" data-fesave="1">Save</button><button class="act-b" data-ferand="1">Randomize</button><button class="act-b" data-fereset="1">Reset to default</button></div>
    ${copyRow()}${Object.keys(PARTS).map(row).join("")}<p class="hint">Saved on this phone and synced to your account when you're signed in. Edited faces show everywhere this player appears.</p></div>`;draw()};
  sh.onclick=e=>{const b=e.target.closest("[data-fe]");if(b){const [k,v]=b.dataset.fe.split("|");f={...f,[k]:v};render();return}
    if(e.target.closest("[data-ferand]")){f=genFace(key+":"+Math.random());render();return}
    if(e.target.closest("[data-fereset]")){faces.reset(key);f=faceFor(key);render();if(typeof toast==="function")toast("Back to the default face");return}
    if(e.target.closest("[data-fesave]")){faces.save(key,{...f,_n:name||""});sh.classList.remove("on");if(typeof toast==="function")toast("Face saved");return}
    if(e.target.closest("[data-feclose]"))sh.classList.remove("on")};
  /* sliders and color pickers redraw live without rebuilding the sheet (keeps the finger on the slider) */
  sh.oninput=e=>{const sl=e.target.closest("[data-fes]");if(sl){f={...f,[sl.dataset.fes]:clamp(+sl.value/100,0,1)};draw();return}const cp=e.target.closest("[data-fec]");if(cp&&isHex(cp.value)){f={...f,[cp.dataset.fec]:cp.value.toLowerCase()};draw()}};
  sh.onchange=e=>{const c=e.target.closest("[data-fecopy]");if(c&&c.value){const src=store.get()[c.value];if(src){const keep={shape:f.shape,eyes:f.eyes,accessory:f.accessory};f=clean({...src,...keep});delete f._n;render();if(typeof toast==="function")toast("Look copied: tap Save to keep it")}}
    const cp=e.target.closest("[data-fec]");if(cp)render()};
  render();sh.classList.add("on");return{sheet:sh,get face(){return f},key}}
C.openEditor=openEditor;
if(hasDoc)document.addEventListener("click",e=>{const b=e.target.closest("[data-faceedit]");if(!b)return;e.preventDefault();const [k,n,s]=b.dataset.faceedit.split("|");openEditor(k,n,s||"nba")});

root.Cartoon=C;if(typeof module!=="undefined")module.exports=C})(typeof window!=="undefined"?window:globalThis);
