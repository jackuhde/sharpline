// Player looks for the cartoon replays, v2 (Dec 16 2026).
// For each rostered NBA and NFL player this reads 2 to 5 free photos (ESPN headshot, NBA.com headshot, NFL.com headshot
// through nflverse, Wikipedia / Wikimedia Commons) at build time only, measures the face with a local landmark model
// (face-api, 68 points) and sorts hairstyle, facial hair and accessories with a local CLIP model (zero-shot, several text
// prompts per label). Photos are never saved or committed: only the derived traits are.
//
// Writes:
//   data/faces/looks.json   traits the app uses, only the confident ones: {"nba:ATHLETE_ID": {skin, hairColor, hair, ...}}
//   data/faces/review.json  every player's scores, confidence and photo links, for tools/face-review.html (not used by the app)
// Usage: node scripts/build-face-looks.mjs [--limit=N] [--sport=nba|nfl] [--if-changed]
//   --if-changed: stop early when the rosters and headshots are the same as last time (the daily check)
// Needs the network, and these packages (installed by the workflow, not by the app):
//   @vladmandic/face-api @tensorflow/tfjs-node @huggingface/transformers
import fs from "node:fs";import crypto from "node:crypto";import path from "node:path";

const arg=k=>{const a=process.argv.find(x=>x.startsWith("--"+k+"="));return a?a.slice(k.length+3):null};
const LIMIT=+(arg("limit")||0),ONLY=arg("sport"),IFCHANGED=process.argv.includes("--if-changed");
const CACHE_DIR=process.env.FACE_CACHE||".face-cache";fs.mkdirSync(CACHE_DIR,{recursive:true});
/* bump when the per-photo measuring or scoring changes, so cached results are redone */
const PHOTO_V=8;
/* a touch darker than the studio photo: headshot lighting is brighter than players look on court */
const SKIN_DARK=.98;
const UA="SharplineFaceBuild/2.0 (https://github.com/jackuhde/sharpline; cartoon replay faces)";
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function get(u,o={}){for(let i=0;i<3;i++){try{const r=await fetch(u,{headers:{"User-Agent":UA,Accept:o.accept||"application/json",...(o.headers||{})},signal:AbortSignal.timeout(o.timeout||20000)});
      if(r.status===429||r.status>=500){await sleep(1500*(i+1));continue}if(!r.ok)return null;return o.buf?Buffer.from(await r.arrayBuffer()):o.text?await r.text():await r.json()}catch(e){await sleep(800*(i+1))}}return null}
/* a polite queue per host: at most N requests at once and a small gap between them */
function limiter(n,gap){let act=0;const q=[];const next=()=>{if(act>=n||!q.length)return;act++;const[f,res,rej]=q.shift();f().then(res,rej).finally(()=>{setTimeout(()=>{act--;next()},gap)})};return f=>new Promise((res,rej)=>{q.push([f,res,rej]);next()})}
const HOST={espn:limiter(6,50),nba:limiter(3,150),nfl:limiter(4,80),wiki:limiter(3,250)};
const norm=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g,"").replace(/[^a-z]/g,"");

/* ---------------- rosters ---------------- */
const B={nba:"https://site.api.espn.com/apis/site/v2/sports/basketball/nba",nfl:"https://site.api.espn.com/apis/site/v2/sports/football/nfl"};
const keyNfl=(t,n)=>{const m=String(n).trim().match(/^([A-Z])[A-Za-z'.-]*\s+(.+)$/);return"nfl:"+t+":"+(m?`${m[1]}.${m[2].split(/\s+/).filter(w=>!/^(Jr\.?|Sr\.?|II|III|IV|V)$/i.test(w)).pop()}`:n)};
async function rosters(sport){const T=await get(`${B[sport]}/teams`);const teams=T.sports[0].leagues[0].teams.map(t=>({id:t.team.id,ab:t.team.abbreviation,name:t.team.displayName}));const out=[];
  for(const t of teams){const j=await HOST.espn(()=>get(`${B[sport]}/teams/${t.id}/roster`));if(!j){console.log("roster failed",sport,t.ab);continue}
    (j.athletes||[]).flatMap(a=>a.items?a.items:[a]).forEach(a=>out.push({sport,id:String(a.id),name:a.displayName,team:String(t.id),teamAb:t.ab,teamName:t.name,jersey:a.jersey||"",pos:(a.position||{}).abbreviation||"",
      espnImg:a.headshot&&a.headshot.href,key:sport==="nba"?"nba:"+a.id:keyNfl(t.id,a.displayName)}))}
  return out}

/* ---------------- photo sources ---------------- */
/* NBA.com: person ids from the last three weeks of box scores on the NBA CDN (the stats API blocks cloud runners) */
const BROWSER={"User-Agent":"Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",Referer:"https://www.nba.com/"};
async function nbaIds(){const m=new Map();const sch=await HOST.nba(()=>get("https://cdn.nba.com/static/json/staticData/scheduleLeagueV2.json",{headers:BROWSER,timeout:40000}));
  const games=((sch&&sch.leagueSchedule&&sch.leagueSchedule.gameDates)||[]).flatMap(d=>d.games||[]).filter(g=>g.gameStatus===3&&Date.now()-Date.parse(g.gameDateTimeUTC||g.gameDateUTC||0)<21*864e5);
  const per={},pick=[];games.sort((a,b)=>Date.parse(b.gameDateTimeUTC||0)-Date.parse(a.gameDateTimeUTC||0)).forEach(g=>{const h=g.homeTeam.teamTricode,a=g.awayTeam.teamTricode;if((per[h]||0)<3||(per[a]||0)<3){pick.push(g.gameId);per[h]=(per[h]||0)+1;per[a]=(per[a]||0)+1}});
  console.log("NBA schedule:",sch?"loaded":"failed",games.length,"recent finals");
  for(const id of pick){const b=await HOST.nba(()=>get(`https://cdn.nba.com/static/json/liveData/boxscore/boxscore_${id}.json`,{headers:BROWSER}));if(!b||!b.game)continue;
    for(const T of [b.game.homeTeam,b.game.awayTeam])(T.players||[]).forEach(q=>m.set(norm(q.firstName+" "+q.familyName)+"|"+T.teamTricode,q.personId))}
  /* backup: nba_api's static player list on GitHub (ids for everyone who has played; rookies can be missing) */
  if(m.size<300){const py=await get("https://raw.githubusercontent.com/swar/nba_api/master/src/nba_api/stats/library/data.py",{text:true,accept:"text/plain",timeout:40000});let n=0;
    if(py){const body=py.split(/^wnba_players/m)[0],re=/\[(\d+),\s*["']([^"']*)["'],\s*["']([^"']*)["'],\s*["']([^"']*)["'],\s*(True|False)\]/g;let x;while((x=re.exec(body))){if(x[5]==="True"){m.set(norm(x[4])+"|*",+x[1]);n++}}}console.log("nba_api active players:",n)}
  console.log("NBA.com person ids:",m.size,"from",pick.length,"box scores");
  if(m.size){const id=[...m.values()][0];try{const r=await fetch(`https://cdn.nba.com/headshots/nba/latest/1040x760/${id}.png`,{headers:BROWSER});console.log("NBA.com headshot probe:",r.status,r.headers.get("content-type"))}catch(e){console.log("NBA.com headshot probe failed:",e.message)}}
  return m}
const NBA_AB={GS:"GSW",NO:"NOP",NY:"NYK",SA:"SAS",UTAH:"UTA",WSH:"WAS",PHO:"PHX"};
/* NFL.com: nflverse's player table links ESPN ids to NFL.com headshots */
async function nflHeadshots(){const csv=await get("https://github.com/nflverse/nflverse-data/releases/download/players/players.csv",{text:true,accept:"text/csv",timeout:60000});const m=new Map();if(!csv)return m;
  const rows=csv.split("\n"),parse=l=>{const o=[];let cur="",q=false;for(const ch of l){if(ch==='"')q=!q;else if(ch===","&&!q){o.push(cur);cur=""}else cur+=ch}o.push(cur);return o};
  const h=parse(rows[0]),ie=h.indexOf("espn_id"),ih=h.indexOf("headshot");if(ie<0||ih<0)return m;
  for(const l of rows.slice(1)){const r=parse(l);if(r[ie]&&r[ih]&&/^https?:/.test(r[ih]))m.set(String(r[ie]).replace(/\.0$/,""),r[ih])}console.log("NFL.com headshots:",m.size);return m}
/* Wikipedia: the article for this player (title matches his name, description names his sport) and its lead image, with
   the photo's date from Commons so newer photos count more */
async function wikiPhoto(p){const sportWord=p.sport==="nba"?"basketball":"football";
  const q=await HOST.wiki(()=>get(`https://en.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrsearch=${encodeURIComponent(p.name+" "+sportWord)}&gsrlimit=4&prop=pageimages|description&piprop=original|name&pilicense=any`));
  const pages=q&&q.query&&Object.values(q.query.pages)||[];const want=norm(p.name);
  const pg=pages.sort((a,b)=>a.index-b.index).find(x=>norm(String(x.title).replace(/\s*\(.*\)$/,""))===want&&new RegExp(sportWord,"i").test(x.description||"")&&x.original&&x.pageimage);if(!pg)return null;
  let date=null;const ii=await HOST.wiki(()=>get(`https://commons.wikimedia.org/w/api.php?action=query&format=json&titles=File:${encodeURIComponent(pg.pageimage)}&prop=imageinfo&iiprop=extmetadata|url&iiurlwidth=800`));
  const inf=ii&&ii.query&&Object.values(ii.query.pages)[0];const im=inf&&inf.imageinfo&&inf.imageinfo[0];
  if(im&&im.extmetadata){const d=(im.extmetadata.DateTimeOriginal||im.extmetadata.DateTime||{}).value;const y=d&&String(d).match(/(19|20)\d{2}/);if(y)date=+y[0]}
  return{src:"wikipedia",url:im&&im.thumburl||pg.original.source,page:"https://en.wikipedia.org/wiki/"+encodeURIComponent(String(pg.title).replace(/ /g,"_")),year:date}}

/* ---------------- models ---------------- */
let faceapi,tf,clip;
async function loadModels(){faceapi=await import("@vladmandic/face-api");tf=faceapi.tf;const dir=path.join(path.dirname(fileURLToPathSafe(import.meta.resolve("@vladmandic/face-api"))),"..","model");
  await faceapi.nets.ssdMobilenetv1.loadFromDisk(dir);await faceapi.nets.faceLandmark68Net.loadFromDisk(dir);
  const T=await import("@huggingface/transformers");T.env.cacheDir=path.join(CACHE_DIR,"hf");const id="Xenova/clip-vit-base-patch16";
  const[tok,txt,proc,vis]=await Promise.all([T.AutoTokenizer.from_pretrained(id),T.CLIPTextModelWithProjection.from_pretrained(id,{dtype:"fp32"}),T.AutoProcessor.from_pretrained(id),T.CLIPVisionModelWithProjection.from_pretrained(id,{dtype:"fp32"})]);
  clip={T,tok,txt,proc,vis};clip.groups=await textGroups();
  /* a larger, more accurate model for the hair close-up of the most-played players */
  try{const L="Xenova/clip-vit-large-patch14";const[tl,xl,pl,vl]=await Promise.all([T.AutoTokenizer.from_pretrained(L),T.CLIPTextModelWithProjection.from_pretrained(L,{dtype:"q8"}),T.AutoProcessor.from_pretrained(L),T.CLIPVisionModelWithProjection.from_pretrained(L,{dtype:"q8"})]);
    clipL={T,tok:tl,txt:xl,proc:pl,vis:vl};clipL.groups=await textGroups(clipL,["hair"]);console.log("large model loaded")}catch(e){console.log("large model unavailable:",e.message);clipL=null}}
let clipL=null;
function fileURLToPathSafe(u){return decodeURIComponent(new URL(u).pathname)}
const unit=v=>{let s=0;for(const x of v)s+=x*x;s=Math.sqrt(s)||1;return v.map(x=>x/s)};
async function embedText(list,M){M=M||clip;const t=M.tok(list,{padding:true,truncation:true});const{text_embeds}=await M.txt(t);const d=text_embeds.dims[1];return list.map((_,i)=>unit(Array.from(text_embeds.data.slice(i*d,(i+1)*d))))}

/* prompts: several per label, averaged; each group is scored with a softmax over its own labels */
const P=s=>[`a headshot photo of a man ${s}`,`a close-up portrait of an athlete ${s}`,`a photo of a basketball player ${s}`];
const F=s=>[`a close-up photo of ${s}`,`the lower face of a man: ${s}`,`a cropped photo of a man\'s mouth and chin, ${s}`];
export const GROUPS={
  hair:{bald:P("with a completely bald shaved head"),baldstubble:P("with a shaved head and short stubble on the scalp"),horseshoe:P("who is balding on top with short hair on the sides"),
    buzz:P("with a very short buzz cut"),crew:P("with a short neat crew cut"),fade:P("with a short fade haircut"),taper:P("with a short taper haircut"),waves:P("with 360 waves in short black hair"),
    caesar:P("with a short caesar cut with a straight fringe"),sidepart:P("with short hair combed into a side part"),slickback:P("with hair slicked back"),quiff:P("with a short quiff swept up at the front"),
    pompadour:P("with a tall pompadour"),spiky:P("with short spiky hair"),crop:P("with a textured french crop and a short fringe"),design:P("with a fade haircut with a line shaved into it"),
    bleached:P("with short bleached blond hair"),combover:P("with a comb over haircut"),undercut:P("with an undercut: long on top, shaved sides"),bowl:P("with a bowl cut"),shortwavy:P("with short wavy hair"),
    receding:P("with a receding hairline"),flattop:P("with a flat top haircut"),hightop:P("with a high top fade haircut"),mohawk:P("with a mohawk"),
    twists:P("with short twists hairstyle"),twisttop:P("with twists on top and faded sides"),coils:P("with short tight coils on top"),dyedtips:P("with short coiled hair with blond dyed tips"),
    curly:P("with short curly hair"),curlytop:P("with curly hair on top and short sides"),minifro:P("with a short afro"),afro:P("with a big round afro"),frohawk:P("with a fro-hawk"),
    cornrows:P("with cornrows braided close to the scalp"),shortlocs:P("with short locs on top and faded sides"),
    braids:P("with braids hanging down"),braidsup:P("with braids tied up on top of his head"),locs:P("with dreadlocks"),freeform:P("with thick freeform dreadlocks"),locsup:P("with dreadlocks tied up on top of his head"),
    dreadhawk:P("with dreadlocks in a mohawk"),ponytail:P("with long hair tied back in a ponytail"),manbun:P("with his long hair in a man bun"),topknot:P("with a small top knot and short sides"),
    long:P("with long straight hair down past his ears"),shaggy:P("with shaggy medium length hair"),mullet:P("with a mullet: short on top, long in the back"),surfer:P("with wavy surfer hair to his jaw"),
    curtains:P("with medium hair parted in the middle"),messy:P("with messy medium length hair")},
  facial:{none:F("a clean-shaven chin and jaw with smooth skin"),stubble:F("a chin and jaw with light stubble"),chinstrap:F("a thin chinstrap beard along the jawline"),beard:F("a chin and jaw covered by a full beard"),
    beardLong:F("a long thick bushy beard"),goatee:F("a goatee on the chin and a shaved jaw"),mustache:F("a mustache above the lip and a shaved chin"),soulpatch:F("a small soul patch under the lower lip and a shaved jaw")},
  headband:{yes:P("wearing a headband across his forehead"),no:P("with nothing on his forehead")},
  goggles:{yes:P("wearing sports goggles"),no:P("not wearing glasses")}};
async function textGroups(M,only){const out={};for(const[g,labels]of Object.entries(GROUPS)){if(only&&!only.includes(g))continue;out[g]={labels:Object.keys(labels),emb:[]};for(const ps of Object.values(labels)){const e=await embedText(ps,M);out[g].emb.push(unit(e[0].map((_,i)=>e.reduce((a,v)=>a+v[i],0)/e.length)))}}return out}
async function clipScores(rgb,W,H,only,M){M=M||clip;const img=new M.T.RawImage(new Uint8ClampedArray(rgb),W,H,3);const inp=await M.proc(img);const{image_embeds}=await M.vis(inp);const v=unit(Array.from(image_embeds.data));const out={};
  for(const[g,G]of Object.entries(M.groups)){if(only&&!only.includes(g))continue;const lg=G.emb.map(e=>100*e.reduce((a,x,i)=>a+x*v[i],0)),mx=Math.max(...lg),ex=lg.map(x=>Math.exp(x-mx)),s=ex.reduce((a,b)=>a+b,0);out[g]=Object.fromEntries(G.labels.map((l,i)=>[l,+(ex[i]/s).toFixed(4)]))}
  return out}

/* ---------------- one photo: decode, find the face, measure it, score it ---------------- */
const lumc=c=>c[0]*.299+c[1]*.587+c[2]*.114,dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
function decode(buf){const t=tf.node.decodeImage(buf,0,"int32",false);const[H,W,ch]=t.shape;const d=t.dataSync();t.dispose();const rgba=new Uint8Array(W*H*4);
  for(let i=0;i<W*H;i++){rgba[i*4]=d[i*ch];rgba[i*4+1]=d[i*ch+(ch>=3?1:0)];rgba[i*4+2]=d[i*ch+(ch>=3?2:0)];rgba[i*4+3]=ch===4?d[i*4+3]:ch===2?d[i*2+1]:255}return{W,H,rgba}}
/* transparent pixels (ESPN and NBA.com cut-outs) on light gray, for the models */
function flat(img){const{W,H,rgba}=img,o=new Uint8Array(W*H*3);for(let i=0;i<W*H;i++){const a=rgba[i*4+3]/255;for(let c=0;c<3;c++)o[i*3+c]=Math.round(rgba[i*4+c]*a+205*(1-a))}return o}
function crop(rgb,W,H,x0,y0,w,h){x0=Math.round(x0);y0=Math.round(y0);w=Math.round(w);h=Math.round(h);const o=new Uint8Array(w*h*3);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const sx=Math.min(W-1,Math.max(0,x0+x)),sy=Math.min(H-1,Math.max(0,y0+y)),s=(sy*W+sx)*3,d=(y*w+x)*3;o[d]=rgb[s];o[d+1]=rgb[s+1];o[d+2]=rgb[s+2]}return o}
function pix(img,x0,y0,x1,y1){const{W,H,rgba}=img,L=[];for(let y=Math.max(0,Math.round(y0));y<Math.min(H,Math.round(y1));y++)for(let x=Math.max(0,Math.round(x0));x<Math.min(W,Math.round(x1));x++){const o=(y*W+x)*4;if(rgba[o+3]>230)L.push([rgba[o],rgba[o+1],rgba[o+2]])}return L}
function mid(arr,lo,hi){if(arr.length<12)return null;arr=arr.slice().sort((a,b)=>lumc(a)-lumc(b));const s=arr.slice(Math.floor(arr.length*lo),Math.ceil(arr.length*hi));return[0,1,2].map(i=>s.reduce((a,c)=>a+c[i],0)/s.length)}
/* local contrast: average brightness change between neighboring pixels, relative to the area's brightness (hair is busy, skin is smooth) */
function texture(img,x0,y0,x1,y1){const{W,H,rgba}=img,L=(x,y)=>{const o=(y*W+x)*4;return rgba[o+3]>230?rgba[o]*.299+rgba[o+1]*.587+rgba[o+2]*.114:null};let s=0,n=0,m=0;
  for(let y=Math.max(1,Math.round(y0));y<Math.min(H-1,Math.round(y1));y++)for(let x=Math.max(1,Math.round(x0));x<Math.min(W-1,Math.round(x1));x++){const a=L(x,y),b=L(x+1,y),c=L(x,y+1);if(a==null||b==null||c==null)continue;s+=Math.abs(a-b)+Math.abs(a-c);m+=a;n++}
  return n>20?(s/n)/((m/n)+8):null}
function measure(img,pts,box){const p=i=>pts[i],d=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y),fw=d(p(0),p(16)),eyeL=p(36),eyeR=p(45),eyeY=(eyeL.y+eyeR.y)/2,browY=(p(19).y+p(24).y)/2,chin=p(8);
  const faceH=(chin.y-browY)*1.45;/* brow to chin is about 70% of hairline to chin */
  const r={faceRatio:+(faceH/fw).toFixed(3),jaw:+(d(p(4),p(12))/fw).toFixed(3),chinW:+(d(p(6),p(10))/fw).toFixed(3)};
  const ear=(a,b,c,dd,e,f)=>((d(p(b),p(f))+d(p(c),p(e)))/2)/d(p(a),p(dd));r.eyeAR=+((ear(36,37,38,39,40,41)+ear(42,43,44,45,46,47))/2).toFixed(3);
  /* brows: how far the middle rises above the line between its ends (arch), and how steeply it climbs toward the outside (angle) */
  const arch=(a,m,b)=>{const t=(p(m).x-p(a).x)/((p(b).x-p(a).x)||1),ly=p(a).y+(p(b).y-p(a).y)*t;return(ly-p(m).y)/fw};r.browArch=+((arch(17,19,21)+arch(22,24,26))/2).toFixed(4);
  r.browSlope=+(((p(21).y-p(17).y)+(p(22).y-p(26).y))/2/fw).toFixed(4);
  /* skin: both cheeks (under the eyes, beside the nose) and the forehead, middle of the brightness range */
  const cw=fw*.09,ck=[[ (p(1).x+p(31).x)/2,(p(29).y+p(30).y)/2],[(p(15).x+p(35).x)/2,(p(29).y+p(30).y)/2]];
  const cheeks=ck.flatMap(([x,y])=>pix(img,x-cw,y-cw,x+cw,y+cw)),fore=pix(img,p(21).x-fw*.06,browY-fw*.2,p(22).x+fw*.06,browY-fw*.08);
  const skin=mid([...cheeks,...fore],.4,.8);if(!skin)return null;const cheekL=lumc(mid(cheeks,.25,.75)||skin);
  /* the skin people see: the whole face, shadows included, not the bright cheekbone the studio lights hit (checked against
     ESPN headshots: the cheekbone reads 10 to 30% lighter than the face looks). Inside the jaw-and-brow outline, minus eyes,
     brows, mouth and anything not skin-colored (beard, hair, teeth). */
  {const poly=[...[...Array(17).keys()].map(p),...[26,25,24,23,22,21,20,19,18,17].map(p)].map(q=>({x:q.x,y:q.y-(q===p(19)||q===p(24)?fw*.05:0)}));
    const inside=(x,y)=>{let c=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[i],b=poly[j];if((a.y>y)!==(b.y>y)&&x<(b.x-a.x)*(y-a.y)/((b.y-a.y)||1e-6)+a.x)c=!c}return c};
    const box=(i0,i1,m)=>{const xs=[],ys=[];for(let i=i0;i<=i1;i++){xs.push(p(i).x);ys.push(p(i).y)}return[Math.min(...xs)-m,Math.min(...ys)-m,Math.max(...xs)+m,Math.max(...ys)+m]};
    const holes=[box(36,41,fw*.06),box(42,47,fw*.06),box(17,21,fw*.04),box(22,26,fw*.04),box(48,59,fw*.05),box(31,35,fw*.02)],inHole=(x,y)=>holes.some(b=>x>=b[0]&&x<=b[2]&&y>=b[1]&&y<=b[3]);
    const xs=poly.map(q=>q.x),ys=poly.map(q=>q.y);let s0=0,s1=0,s2=0,n=0;
    for(let y=Math.max(0,Math.floor(Math.min(...ys)));y<Math.min(img.H,Math.ceil(Math.max(...ys)));y++)for(let x=Math.max(0,Math.floor(Math.min(...xs)));x<Math.min(img.W,Math.ceil(Math.max(...xs)));x++){
      if(!inside(x,y)||inHole(x,y))continue;const o=(y*img.W+x)*4;if(img.rgba[o+3]<230)continue;const c=[img.rgba[o],img.rgba[o+1],img.rgba[o+2]],L=lumc(c);
      if(dist(c,skin)>110||L<cheekL*.35||L>cheekL*1.08)continue;s0+=c[0];s1+=c[1];s2+=c[2];n++}
    r.skin=(n>200?[s0/n,s1/n,s2/n]:skin.map(v=>v*.88)).map(v=>Math.round(v*SKIN_DARK));r.skinCheek=skin.map(Math.round)}
  /* jaw and chin, between the mouth and the bottom of the face: darker and busier than the cheeks when there is a beard */
  const jx0=p(5).x,jx1=p(11).x,jy0=p(57).y+(chin.y-p(57).y)*.2,jy1=chin.y-(chin.y-p(57).y)*.05;const jawPx=pix(img,jx0,jy0,jx1,jy1),jawM=mid(jawPx,.25,.75);
  const side=[[p(3).x,p(5).x],[p(11).x,p(13).x]].flatMap(([a,b])=>pix(img,Math.min(a,b),(p(48).y+p(57).y)/2,Math.max(a,b)+1,p(57).y+(chin.y-p(57).y)*.6));
  const cheekTex=Math.min(...ck.map(([x,y])=>texture(img,x-cw,y-cw,x+cw,y+cw)??9));
  if(jawM){r.jawDark=+(lumc(jawM)/Math.max(1,cheekL)).toFixed(3);const jt=texture(img,jx0,jy0,jx1,jy1);r.jawTex=jt!=null?+(jt/Math.max(.004,cheekTex)).toFixed(3):null;
    const sideM=mid(side,.25,.75);r.sideDark=sideM?+(lumc(sideM)/Math.max(1,cheekL)).toFixed(3):null;const dark=mid([...jawPx,...side],0,.45);r.beardRgb=dark?dark.map(Math.round):null}
  /* upper lip: mustache check */
  const lip=pix(img,p(48).x+fw*.03,p(33).y+(p(51).y-p(33).y)*.25,p(54).x-fw*.03,p(51).y-(p(51).y-p(33).y)*.15),lipM=mid(lip,.25,.75);if(lipM)r.lipDark=+(lumc(lipM)/Math.max(1,cheekL)).toFixed(3);
  /* hair color: a band above the forehead, pixels unlike skin and unlike the backdrop */
  const bg=mid(pix(img,0,0,img.W*.12,img.H*.12),.3,.7),hb=pix(img,p(19).x,browY-fw*.62,p(24).x,browY-fw*.36).filter(c=>dist(c,skin)>45&&(!bg||dist(c,bg)>40));
  const hc=hb.length>40?mid(hb,0,.7):null;if(hc)r.hairRgb=hc.map(Math.round);
  /* hanging hair: hair-colored pixels beside the jaw and neck, outside the face, over the whole area (empty pixels count) */
  if(hc){let n=0,a=0;for(const[x0,x1]of[[p(0).x-fw*.28,p(0).x-fw*.03],[p(16).x+fw*.03,p(16).x+fw*.28]])for(let y=Math.round(browY);y<Math.round(p(2).y);y++)for(let x=Math.round(x0);x<Math.round(x1);x++){a++;
      if(x<0||y<0||x>=img.W||y>=img.H)continue;const o=(y*img.W+x)*4;if(img.rgba[o+3]<230)continue;const cc=[img.rgba[o],img.rgba[o+1],img.rgba[o+2]];if(dist(cc,hc)<50&&dist(cc,skin)>50&&(!bg||dist(cc,bg)>40))n++}
    r.hang=a?+(n/a).toFixed(3):0}r.hairCover=+(hb.length/Math.max(1,pix(img,p(19).x,browY-fw*.62,p(24).x,browY-fw*.36).length)).toFixed(3);
  /* brow thickness: rows of brow-dark pixels above the brow line, relative to face width */
  let thick=0;for(const[a,b]of[[18,20],[23,25]]){const x=(p(a).x+p(b).x)/2;let n=0;for(let y=Math.round(Math.min(p(a).y,p(b).y)-fw*.06);y<Math.round(eyeY-fw*.04);y++){const L=pix(img,x-2,y,x+3,y+1);if(L.length&&L.reduce((a,c)=>a+lumc(c),0)/L.length<cheekL*.8)n++}thick+=n/fw/2}
  r.browThick=+thick.toFixed(4);r.faceW=Math.round(fw);return r}
async function photo(url,src,headers,big){const key=crypto.createHash("md5").update(url).digest("hex"),cf=path.join(CACHE_DIR,key+".json");
  const buf=await (src==="wikipedia"?HOST.wiki:src==="nba.com"?HOST.nba:src==="nfl.com"?HOST.nfl:HOST.espn)(()=>get(url,{buf:true,headers,accept:"image/png,image/jpeg;q=0.9,image/*;q=0.5",timeout:30000}));if(!buf||buf.length<2000)return null;
  const hash=crypto.createHash("md5").update(buf).digest("hex");if(fs.existsSync(cf)){try{const c=JSON.parse(fs.readFileSync(cf,"utf8"));if(c.hash===hash&&c.v===PHOTO_V&&(!big||!clipL||c.big))return c.res}catch(e){}}
  let res=null;try{const img=decode(buf);const rgb=flat(img);const t=tf.tensor3d(rgb,[img.H,img.W,3],"int32");
    const det=await faceapi.detectSingleFace(t,new faceapi.SsdMobilenetv1Options({minConfidence:.5})).withFaceLandmarks();t.dispose();
    if(det&&det.detection.box.width>=60){const pts=det.landmarks.positions.map(q=>({x:q.x,y:q.y})),bx=det.detection.box,m=measure(img,pts,bx);
      if(m){const s=Math.max(bx.width,bx.height)*1.9,cx=bx.x+bx.width/2,cy=bx.y+bx.height*.42;const cw=Math.round(Math.min(s,img.W*1.2)),c0=crop(rgb,img.W,img.H,cx-cw/2,cy-cw*.55,cw,cw);
        /* close-up crops: the top of the head for hair, the jaw and chin for facial hair */
        const P=pts,hw=bx.width*1.5,hx=cx-hw/2,hy=bx.y-bx.height*.78,c1=crop(rgb,img.W,img.H,hx,hy,hw,hw);
        const jx0=P[3].x-bx.width*.08,jx1=P[13].x+bx.width*.08,jw=jx1-jx0,jy=P[30].y,c2=crop(rgb,img.W,img.H,jx0,jy,jw,jw);
        const head=await clipScores(c0,cw,cw,["headband","goggles","hair"]),top=await clipScores(c1,Math.round(hw),Math.round(hw),["hair"]),low=await clipScores(c2,Math.round(jw),Math.round(jw),["facial"]);
        /* hair: the hair close-up counts double */
        const topL=big&&clipL?await clipScores(c1,Math.round(hw),Math.round(hw),["hair"],clipL):null;
        /* hair from the hair close-up only when the large model ran: the whole-head crop lets a big beard read as locs */
        const hair={};Object.keys(top.hair).forEach(l=>hair[l]=+(topL?(top.hair[l]+3*topL.hair[l])/4:(head.hair[l]+2*top.hair[l])/3).toFixed(4));
        res={m,clip:{hair,facial:low.facial,headband:head.headband,goggles:head.goggles},det:+det.detection.score.toFixed(3)}}}}catch(e){res=null}
  fs.writeFileSync(cf,JSON.stringify({hash,v:PHOTO_V,big:!!(big&&clipL),res}));return res}

/* ---------------- combining photos and deciding ---------------- */
/* families let a likely-but-unsure hairstyle still steer the cartoon's own pick */
/* the same families as the cartoon (Cartoon.HAIRFAM) */
export const FAM={bald:["bald","baldstubble","horseshoe"],short:["buzz","fade","taper","waves","flattop","receding","hightop","crew","caesar","sidepart","slickback","quiff","spiky","crop","design","bleached","combover","pompadour","bowl","shortwavy","undercut"],
  textured:["twists","curly","curlytop","cornrows","coils","minifro","frohawk","shortlocs","twisttop","dyedtips","afro"],long:["locs","braids","long","ponytail","manbun","shaggy","freeform","locsup","mullet","surfer","curtains","messy","braidsup","dreadhawk","topknot","mohawk"]};
/* styles whose hair hangs beside the face: they need hair seen there */
export const LONG=new Set(["long","locs","braids","ponytail","shaggy","freeform","mullet","surfer"]);
export const TH={hair:.25,hairLead:1.25,hairMin:.12,hairFam:.42,facial:.42,facialNone:.42,headband:.8,goggles:.9,geo:.25};
/* styles the model over-calls (checked by hand against known players): they need a clearer lead, else just the family */
export const TEXTURE=new Set(["cornrows","braids","locs","twists","curly"]);
/* best guesses within a family come only from these common cuts (the model over-calls comb-overs, spikes, quiffs...) */
export const SAFE=new Set(["buzz","crew","fade","taper","waves","caesar","crop","shortwavy","twists","curly","curlytop","coils","minifro","twisttop","shortlocs","cornrows","locs","braids","long","locsup","braidsup","ponytail","manbun","curtains","messy","surfer","bald","baldstubble","horseshoe"]);
export const STRICT={receding:.75,flattop:.6,mohawk:.7,hightop:.6,pompadour:.6,bowl:.65,design:.6,frohawk:.6,dreadhawk:.65,mullet:.6,bleached:.55,dyedtips:.55,horseshoe:.6};
const LEN={horseshoe:.05,crew:.15,caesar:.15,sidepart:.3,slickback:.35,quiff:.35,pompadour:.45,spiky:.25,crop:.25,design:.15,bleached:.2,combover:.3,undercut:.5,bowl:.4,shortwavy:.3,twisttop:.4,coils:.3,dyedtips:.3,minifro:.4,frohawk:.45,shortlocs:.35,braidsup:.7,freeform:.95,locsup:.8,dreadhawk:.6,topknot:.5,mullet:.7,surfer:.7,curtains:.55,messy:.5,bald:0,baldstubble:.05,buzz:.12,fade:.18,taper:.22,waves:.2,receding:.2,flattop:.3,hightop:.45,mohawk:.4,cornrows:.35,curly:.35,curlytop:.4,twists:.45,afro:.6,shaggy:.65,manbun:.75,ponytail:.8,braids:.85,locs:.9,long:.9};
function vote(photos,g){const tot=photos.reduce((a,x)=>a+x.w,0);if(!tot)return null;const acc={};let lead=null;
  photos.forEach(x=>{const s=x.r.clip[g];Object.entries(s).forEach(([l,v])=>acc[l]=(acc[l]||0)+v*x.w/tot)});
  const sorted=Object.entries(acc).sort((a,b)=>b[1]-a[1]);let[win,pw]=sorted[0];
  /* a near tie goes to the current headshot (ESPN, this season) */
  if(sorted[1]&&pw-sorted[1][1]<.02){const cur=photos.find(x=>x.src==="espn");if(cur){const cs=Object.entries(cur.r.clip[g]).sort((a,b)=>b[1]-a[1])[0][0];if(cs===sorted[1][0]){win=cs;pw=sorted[1][1]}}}
  const agree=photos.reduce((a,x)=>a+(Object.entries(x.r.clip[g]).sort((p,q)=>q[1]-p[1])[0][0]===win?x.w:0),0)/tot;
  /* confidence: the averaged probability, cut when the photos disagree */
  return{label:win,p:+pw.toFixed(3),agree:+agree.toFixed(2),conf:+(pw*(photos.length>1?.55+.45*agree:.85)).toFixed(3),scores:Object.fromEntries(sorted.slice(0,4).map(([l,v])=>[l,+v.toFixed(3)]))}}
const wavg=(photos,f)=>{let s=0,w=0;photos.forEach(x=>{const v=f(x.r.m);if(v!=null&&isFinite(v)){s+=v*x.w;w+=x.w}});return w?s/w:null};
const wcol=(photos,f)=>{const L=photos.map(x=>({c:f(x.r.m),w:x.w})).filter(x=>x.c);if(!L.length)return null;const w=L.reduce((a,x)=>a+x.w,0);return[0,1,2].map(i=>L.reduce((a,x)=>a+x.c[i]*x.w,0)/w)};
const hex=c=>"#"+c.map(v=>Math.round(Math.max(0,Math.min(255,v))).toString(16).padStart(2,"0")).join("");
/* population cut points for the geometry (face shape, eyes, brows): a share of players per option, not fixed numbers */
function q(arr,f){const s=arr.filter(x=>x!=null).sort((a,b)=>a-b);return s.length?s[Math.min(s.length-1,Math.floor(f*s.length))]:null}

export function decide(pl,photos,Q){const o={},c={},why={};if(!photos.length)return{look:null,conf:{},why};
  /* skin: studio headshots only when there are any (outdoor and arena photos light skin very differently) */
  const studio=photos.filter(x=>x.src!=="wikipedia"),sp=studio.length?studio:photos;const sk=wcol(sp,m=>m.skin);if(sk){o.skin=hex(sk);c.skin=+Math.min(1,.6+.15*sp.length).toFixed(2)}
  const H=vote(photos,"hair"),F=vote(photos,"facial"),HB=vote(photos,"headband"),GG=vote(photos,"goggles");why.hair=H;why.facial=F;
  /* hair: the style when sure, else the family (bald, short, textured, long) to steer the cartoon's pick */
  const famP={},tot=photos.reduce((a,x)=>a+x.w,0);Object.entries(FAM).forEach(([k,ls])=>famP[k]=photos.reduce((a,x)=>a+ls.reduce((s,l)=>s+(x.r.clip.hair[l]||0),0)*x.w,0)/tot);
  const fBest=Object.entries(famP).sort((a,b)=>b[1]-a[1])[0];why.hairFam={label:fBest[0],p:+fBest[1].toFixed(3)};
  /* long styles also need hair seen beside or below the face in the current photo's crop (CLIP alone is not enough) */
  const hang=Math.max(0,...photos.map(x=>x.r.m.hang||0));why.hang=+hang.toFixed(3);
  const longOK=l=>!LONG.has(l)||l==="afro"||hang>=Math.max(.12,Q.hang||0);
  /* the style: with 51 styles the model's probability is spread over similar ones, so the test is a clear lead over the
     runner-up (checked against headshots), inside a family that is likely too. Styles it over-calls need a big lead. */
  const famOf=l=>Object.keys(FAM).find(k=>FAM[k].includes(l)),ranked=Object.entries(photos.reduce((acc,x)=>{Object.entries(x.r.clip.hair).forEach(([l,v])=>acc[l]=(acc[l]||0)+v*x.w/tot);return acc},{})).sort((a,b)=>b[1]-a[1]);
  const[s1,p1]=ranked[0],p2=ranked[1]?ranked[1][1]:1e-6,lead=p1/Math.max(1e-6,p2),fP=famP[famOf(s1)]||0;
  H.label=s1;H.p=+p1.toFixed(3);H.lead=+lead.toFixed(2);H.conf=+Math.min(1,(p1/(p1+p2))*fP*(photos.length>1?.75+.25*H.agree:.9)).toFixed(3);
  const strictOK=!STRICT[s1]||(p1>=.3&&lead>=2);
  /* distinctive textures the model reads well (checked: SGA, Keyonte George, Alexander-Walker cornrows) need a smaller lead */
  const easy=TEXTURE.has(s1)&&p1>=.18&&lead>=1.1&&H.conf>=(LONG.has(s1)?TH.hair:.18);/* hanging textures (locs, braids) still need the full confidence */
  const hairOK=(easy||(p1>=TH.hairMin&&lead>=TH.hairLead&&H.conf>=TH.hair))&&strictOK&&longOK(s1);
  /* the long family alone draws plain long hair: it needs hair seen beside the face too */
  if(!hairOK&&fBest[0]==="long"&&hang<Math.max(.12,Q.hang||0))fBest[1]=0;
  if(hairOK){o.hair=H.label;c.hair=H.conf}else if(fBest[1]>=TH.hairFam){o.hairFam=fBest[0];c.hairFam=+fBest[1].toFixed(3);
    /* the family's most likely style, as a hint the cartoon uses unless it is one the model over-calls */
    const inF=ranked.filter(([l])=>FAM[fBest[0]].includes(l)&&SAFE.has(l)&&longOK(l));if(inF.length)o.famPick=inF[0][0]}
  const bald=o.hair?FAM.bald.includes(o.hair):o.hairFam==="bald";
  if(!bald){let hc=wcol(photos.filter(x=>x.r.m.hairRgb&&x.r.m.hairCover>.3),m=>m.hairRgb);if(hc){const mx=Math.max(...hc),mn=Math.min(...hc),L=lumc(hc)/255;
      /* a dull mid-gray is lighting on dark hair, not gray hair */if(mx-mn<22&&L>.22&&L<.62)hc=hc.map(v=>v*.35);o.hairColor=hex(hc);c.hairColor=.7}}
  if(o.hair||o.hairFam){const ls=o.hair?[o.hair]:FAM[o.hairFam];o.hairLen=+(ls.reduce((a,l)=>a+LEN[l],0)/ls.length).toFixed(2)}
  /* facial hair: CLIP and the jaw check (darker or busier than the cheeks) must agree, so a shadow is never a beard */
  const jd=wavg(photos,m=>m.jawDark),jt=wavg(photos,m=>m.jawTex),sd=wavg(photos,m=>m.sideDark),ld=wavg(photos,m=>m.lipDark);why.jaw={jawDark:jd,jawTex:jt,sideDark:sd,lipDark:ld};
  /* how strongly the jaw reads as hair: darker than the cheeks, or much busier (light stubble on light skin) */
  const strength=jd==null?0:Math.max(0,Math.min(1,Math.max((Q.jawDark-jd)/.18+.5,jt!=null&&Q.jawTex?(jt-Q.jawTex)/(Q.jawTex*.6)+.5:0)));
  const pxBeard=strength>=.5,pxStache=ld!=null&&ld<Q.lipDark,pxClean=jd!=null&&jd>Q.jawClean&&(jt==null||jt<Q.jawTex);
  const fac={};photos.forEach(x=>Object.entries(x.r.clip.facial).forEach(([l,v])=>fac[l]=(fac[l]||0)+v*x.w/tot));const pNone=fac.none||0;
  const types=Object.entries(fac).filter(([l])=>l!=="none").sort((a,b)=>b[1]-a[1]),share=types.length?types[0][1]/Math.max(1e-6,1-pNone):0;
  if(pxBeard&&!(pNone>.5)){/* the type: the model's pick when it stands out, else by how dark and full the jaw is */
    let lab=share>=.4?types[0][0]:(jd!=null&&jd<.42?"beard":jd!=null&&jd<.55?"chinstrap":"stubble");
    /* a long beard needs a clear call and a very dark, full jaw; a dark jaw the model calls a chinstrap is a beard */
    if(lab==="beardLong"&&!(share>=.55&&strength>=.95&&jd!=null&&jd<.4))lab="beard";if(lab==="chinstrap"&&jd!=null&&jd<.4)lab="beard";const cf=+((1-pNone)*Math.min(1,.55+strength*.5)).toFixed(3);
    if(cf>=TH.facial&&(lab!=="mustache"||pxStache)){o.facial=lab;c.facial=cf;
      o.beardDensity=+Math.max(.35,Math.min(1,.35+strength*.65)).toFixed(2);const br=wcol(photos,m=>m.beardRgb);if(br&&o.hairColor&&dist(br,[...o.hairColor.slice(1).match(/../g).map(h=>parseInt(h,16))])>60)o.beardColor=hex(br)}}
  else if(pxClean||pNone>.5){const cf=+Math.min(1,(pxClean?.45:0)+pNone*.6+(pxBeard?0:.1)).toFixed(3);if(cf>=TH.facialNone&&!pxBeard){o.facial="none";c.facial=cf}}
  why.facial={...F,pNone:+pNone.toFixed(3),typeShare:+share.toFixed(3),strength:+strength.toFixed(3)};
  why.facialPx={beard:pxBeard,stache:pxStache,clean:pxClean};
  /* a headband only when every studio photo shows one (the model reads hairlines and lighting as headbands) */
  const espnHB=Math.min(...photos.filter(x=>x.src!=="wikipedia").map(x=>x.r.clip.headband.yes),1);
  if(HB.label==="yes"&&HB.conf>=TH.headband&&espnHB>=.7){o.accessory="headband";c.accessory=HB.conf}else if(GG.label==="yes"&&GG.conf>=TH.goggles){o.accessory="goggles";c.accessory=GG.conf}
  /* geometry from the landmarks (front-facing studio photos are the most reliable) */
  const geo=photos.filter(x=>x.src!=="wikipedia"),G=geo.length?geo:photos,fr=wavg(G,m=>m.faceRatio),jw=wavg(G,m=>m.jaw),ea=wavg(G,m=>m.eyeAR),ba=wavg(G,m=>m.browArch),bs=wavg(G,m=>m.browSlope),bt=wavg(G,m=>m.browThick);
  const band=(v,lo,hi)=>v==null||lo==null||hi==null?0:Math.min(1,Math.abs(v-(v<lo?lo:hi))/Math.max(1e-4,hi-lo));
  if(fr!=null&&jw!=null){let sh="oval",cf=.0;if(fr>=Q.long){sh="long";cf=band(fr,Q.mid,Q.long)+.3}else if(fr<=Q.round){sh="round";cf=band(fr,Q.round,Q.mid)+.3}else if(jw>=Q.square){sh="square";cf=band(jw,Q.jawMid,Q.square)+.3}else{cf=.35}
    o.shape=sh;c.shape=+Math.min(1,cf).toFixed(2)}
  if(ea!=null){o.eyes=ea<=Q.sleepy?"sleepy":ea>=Q.roundEye?"round":"almond";c.eyes=.4}
  if(ba!=null&&bs!=null){o.brows=bt!=null&&bt>=Q.thick?"thick":ba>=Q.arch?"arched":bs>=Q.angle?"angled":"straight";c.brows=.4}
  if(bt!=null&&Q.btLo!=null){o.browThick=+Math.max(.15,Math.min(.95,.2+.7*(bt-Q.btLo)/Math.max(1e-4,Q.btHi-Q.btLo))).toFixed(2)}
  /* keep only what passed: geometry needs TH.geo, colors always (they replace a random pick, never add hair or a beard) */
  ["shape","eyes","brows"].forEach(k=>{if(c[k]!=null&&c[k]<TH.geo){delete o[k]}});
  return{look:o,conf:c,why}}

/* ---------------- main ---------------- */
async function main(){const prev=(()=>{try{return JSON.parse(fs.readFileSync("data/faces/looks.json","utf8"))}catch(e){return{}}})();
  const sports=ONLY?[ONLY]:["nba","nfl"];let players=[];for(const s of sports){players=players.concat(await rosters(s))}
  players=players.filter(p=>p.espnImg||p.sport==="nba");
  const sig=crypto.createHash("md5").update(players.map(p=>p.key+"|"+(p.espnImg||"")).sort().join("\n")).digest("hex");
  if(IFCHANGED&&prev.rosterSig===sig){console.log("rosters and headshots unchanged; nothing to do");return}
  /* who matters most: minutes played this season (prop history) for the NBA, skill positions for the NFL */
  const MIN={};try{const h=JSON.parse(fs.readFileSync("data/props-history.json","utf8"));Object.values(h.games||{}).forEach(g=>(g.pl||[]).forEach(r=>{MIN[r[0]]=(MIN[r[0]]||0)+(+r[5]||0)}))}catch(e){}
  const NFLPOS={QB:3,RB:2,WR:2,TE:1.5};players.forEach(p=>p.prom=p.sport==="nba"?(MIN[p.id]||0):(NFLPOS[p.pos]||.5));
  players.sort((a,b)=>(a.sport===b.sport?0:a.sport==="nba"?-1:1)||b.prom-a.prom);if(LIMIT)players=sports.flatMap(s=>players.filter(p=>p.sport===s).slice(0,LIMIT));
  console.log("players",players.length);
  const nbaMap=sports.includes("nba")?await nbaIds():new Map(),nflMap=sports.includes("nfl")?await nflHeadshots():new Map();
  await loadModels();console.log("models loaded");
  const yr=new Date().getFullYear(),W={espn:1,"nba.com":.9,"nfl.com":.9};let done=0;const t0=Date.now();
  const work=async p=>{const srcs=[];if(p.espnImg)srcs.push({src:"espn",url:p.espnImg+(p.espnImg.includes("?")?"":"?w=500&h=364")});
    if(p.sport==="nba"){const id=nbaMap.get(norm(p.name)+"|"+(NBA_AB[p.teamAb]||p.teamAb))||[...nbaMap.entries()].find(([k])=>k.startsWith(norm(p.name)+"|"))?.[1];if(id)srcs.push({src:"nba.com",url:`https://cdn.nba.com/headshots/nba/latest/1040x760/${id}.png`,headers:BROWSER})}
    else{const u=nflMap.get(p.id);if(u)srcs.push({src:"nfl.com",url:u.replace("/upload/","/upload/f_png,q_auto,w_600/")})}
    const wk=await wikiPhoto(p).catch(()=>null);if(wk)srcs.push(wk);
    const photos=[];for(const s of srcs){const r=await photo(s.url,s.src,s.headers,p.sport==="nba"||p.prom>=1.5).catch(()=>null);if(r)photos.push({...s,r,w:s.src==="wikipedia"?Math.max(.15,.55*Math.exp(-(yr-(s.year||yr-3))/3)):W[s.src]})}
    p.srcs=srcs.map(({headers,...x})=>x);p.photos=photos;done++;if(done%50===0)console.log(done,"/",players.length,Math.round((Date.now()-t0)/1000)+"s")};
  /* two players at a time: the models use every core already */
  let i=0;await Promise.all([0,1].map(async()=>{while(i<players.length){const p=players[i++];try{await work(p)}catch(e){console.log("player failed",p.key,e.message);p.photos=[]}}}));
  /* population cut points for geometry and the jaw check */
  const all=players.flatMap(p=>p.photos.map(x=>x.r.m)),st=players.flatMap(p=>p.photos.filter(x=>x.src!=="wikipedia").map(x=>x.r.m));const S=st.length>100?st:all;
  const Q={long:q(S.map(m=>m.faceRatio),.8),mid:q(S.map(m=>m.faceRatio),.5),round:q(S.map(m=>m.faceRatio),.18),square:q(S.map(m=>m.jaw),.78),jawMid:q(S.map(m=>m.jaw),.5),
    sleepy:q(S.map(m=>m.eyeAR),.22),roundEye:q(S.map(m=>m.eyeAR),.8),arch:q(S.map(m=>m.browArch),.75),angle:q(S.map(m=>m.browSlope),.8),thick:q(S.map(m=>m.browThick),.85),btLo:q(S.map(m=>m.browThick),.1),btHi:q(S.map(m=>m.browThick),.9),
    jawDark:q(all.map(m=>m.jawDark),.35),jawClean:q(all.map(m=>m.jawDark),.6),jawTex:q(all.map(m=>m.jawTex),.75),jawTexLo:q(all.map(m=>m.jawTex),.4),lipDark:q(all.map(m=>m.lipDark),.3),hang:q(all.map(m=>m.hang),.85)};
  console.log("cut points",JSON.stringify(Q));
  const looks={},review=[],stats={};
  for(const p of players){const{look,conf,why}=decide(p,p.photos,Q);if(look&&Object.keys(look).length)looks[p.key]=look;
    review.push({k:p.key,n:p.name,s:p.sport,t:p.teamAb,j:p.jersey,pos:p.pos,prom:+(+p.prom).toFixed(1),photos:p.srcs.map(s=>({src:s.src,url:s.url,page:s.page||null,year:s.year||null,used:p.photos.some(x=>x.url===s.url)})),look,conf,why})}
  for(const s of sports){const R=review.filter(r=>r.s===s),n=R.length||1,has=k=>R.filter(r=>r.look&&r.look[k]!=null).length/n,avg=k=>{const v=R.map(r=>r.conf[k]).filter(x=>x!=null);return v.length?+(v.reduce((a,b)=>a+b,0)/v.length).toFixed(3):null};
    stats[s]={players:R.length,photosPerPlayer:+(R.reduce((a,r)=>a+r.photos.filter(x=>x.used).length,0)/n).toFixed(2),withPhoto:+(R.filter(r=>r.photos.some(x=>x.used)).length/n).toFixed(3),
      sources:Object.fromEntries(["espn","nba.com","nfl.com","wikipedia"].map(k=>[k,R.filter(r=>r.photos.some(x=>x.used&&x.src===k)).length])),
      detected:Object.fromEntries(["skin","hairColor","hair","hairFam","facial","beard","accessory","shape","eyes","brows"].map(k=>[k,+(k==="beard"?R.filter(r=>r.look&&r.look.facial&&r.look.facial!=="none").length/n:has(k)).toFixed(3)])),
      confidence:Object.fromEntries(["skin","hair","hairFam","facial","accessory","shape"].map(k=>[k,avg(k)]))}}
  console.log(JSON.stringify(stats,null,1));
  fs.mkdirSync("data/faces",{recursive:true});
  fs.writeFileSync("data/faces/looks.json",JSON.stringify({updated:new Date().toISOString(),rosterSig:sig,
    source:"Derived traits only (no images): ESPN headshots, NBA.com headshots, NFL.com headshots via nflverse, Wikipedia/Commons lead images; face-api landmarks and CLIP ViT-B/16 zero-shot, run locally at build time",
    thresholds:TH,stats,looks}));
  fs.writeFileSync("data/faces/review.json",JSON.stringify({updated:new Date().toISOString(),thresholds:TH,cut:Q,players:review}));
  console.log("wrote looks",Object.keys(looks).length,fs.statSync("data/faces/looks.json").size,"bytes; review",fs.statSync("data/faces/review.json").size,"bytes")}
if(import.meta.url===`file://${process.argv[1]}`)main().catch(e=>{console.error(e);process.exit(1)});
