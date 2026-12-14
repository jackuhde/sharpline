// Player looks for the cartoon replays (Dec 14 2026): each rostered NBA and NFL player's skin tone and hair from his ESPN
// headshot, so the default cartoon face matches him. Only colors are kept (no images): skin and hair as hex, plus "bald" or
// "long" when the photo clearly shows it. Run by the "Player face colors" workflow (needs the network).
// Writes data/faces/looks.json: {"nba:ATHLETE_ID": {skin, hairColor, hair?}, "nfl:TEAM_ID:J.Goff": {...}}.
// Usage: node scripts/build-face-looks.mjs [--limit=N]
import fs from "node:fs";import zlib from "node:zlib";
const LIMIT=+((process.argv.find(a=>a.startsWith("--limit="))||"").split("=")[1]||0);
/* --dump=nba:25,nfl:8 saves those teams' headshots to dump/ to check the sampling by eye (never committed) */
const DUMP=(process.argv.find(a=>a.startsWith("--dump="))||"").slice(7).split(",").filter(Boolean);const DUMPING=DUMP.length;
const B={nba:"https://site.api.espn.com/apis/site/v2/sports/basketball/nba",nfl:"https://site.api.espn.com/apis/site/v2/sports/football/nfl"};
const J=async u=>{const r=await fetch(u);if(!r.ok)throw new Error(r.status+" "+u);return r.json()};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

/* ---------- a small PNG decoder (8-bit; gray, RGB, palette, gray+alpha, RGBA; not interlaced) ---------- */
function decodePNG(buf){if(buf.readUInt32BE(0)!==0x89504e47)throw new Error("not png");let p=8,W=0,H=0,depth=0,type=0,inter=0,pal=null,trns=null;const idat=[];
  while(p<buf.length){const len=buf.readUInt32BE(p),t=buf.toString("ascii",p+4,p+8),d=buf.subarray(p+8,p+8+len);p+=12+len;
    if(t==="IHDR"){W=d.readUInt32BE(0);H=d.readUInt32BE(4);depth=d[8];type=d[9];inter=d[12]}else if(t==="PLTE")pal=d;else if(t==="tRNS")trns=d;else if(t==="IDAT")idat.push(d);else if(t==="IEND")break}
  if(depth!==8||inter)throw new Error("unsupported png");const ch={0:1,2:3,3:1,4:2,6:4}[type],bpp=ch,stride=W*ch,raw=zlib.inflateSync(Buffer.concat(idat)),out=Buffer.alloc(W*H*4);let prev=Buffer.alloc(stride),q=0;
  for(let y=0;y<H;y++){const f=raw[q++],line=Buffer.from(raw.subarray(q,q+stride));q+=stride;
    for(let i=0;i<stride;i++){const a=i>=bpp?line[i-bpp]:0,b=prev[i],c=i>=bpp?prev[i-bpp]:0;let v=line[i];
      if(f===1)v+=a;else if(f===2)v+=b;else if(f===3)v+=(a+b)>>1;else if(f===4){const pp=a+b-c,pa=Math.abs(pp-a),pb=Math.abs(pp-b),pc=Math.abs(pp-c);v+=pa<=pb&&pa<=pc?a:pb<=pc?b:c}line[i]=v&255}
    for(let x=0;x<W;x++){const o=(y*W+x)*4,s=x*ch;
      if(type===6){out[o]=line[s];out[o+1]=line[s+1];out[o+2]=line[s+2];out[o+3]=line[s+3]}else if(type===2){out[o]=line[s];out[o+1]=line[s+1];out[o+2]=line[s+2];out[o+3]=255}
      else if(type===3){const k=line[s];out[o]=pal[k*3];out[o+1]=pal[k*3+1];out[o+2]=pal[k*3+2];out[o+3]=trns&&k<trns.length?trns[k]:255}else if(type===0){out[o]=out[o+1]=out[o+2]=line[s];out[o+3]=255}else{out[o]=out[o+1]=out[o+2]=line[s];out[o+3]=line[s+1]}}
    prev=line}
  return{W,H,px:out}}
const hex=c=>"#"+c.map(v=>Math.round(Math.max(0,Math.min(255,v))).toString(16).padStart(2,"0")).join("");
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const lum=c=>c[0]*.299+c[1]*.587+c[2]*.114;
/* the middle of a set of colors: sort by brightness, keep the middle half, average it (drops eyes, teeth, shine, shadow) */
function mid(arr,lo,hi){if(arr.length<20)return null;arr.sort((a,b)=>lum(a)-lum(b));const s=arr.slice(Math.floor(arr.length*(lo??.25)),Math.ceil(arr.length*(hi??.75)));return[0,1,2].map(i=>s.reduce((a,c)=>a+c[i],0)/s.length)}
/* skin from the cheeks and nose, hair from the top of the head, long hair from beside the jaw */
function look(img){const{W,H,px}=img,A=(x,y)=>px[(y*W+x)*4+3],C=(x,y)=>{const o=(y*W+x)*4;return[px[o],px[o+1],px[o+2]]};const cx=Math.round(W/2);
  /* top of the head: first row with solid pixels in the middle columns */
  let top=-1;for(let y=0;y<H&&top<0;y++){let n=0;for(let x=Math.round(cx-W*.06);x<cx+W*.06;x++)if(A(x,y)>200)n++;if(n>W*.06)top=y}if(top<0)return null;
  /* the face's width at each row: the head is the narrow part above the shoulders */
  const width=y=>{let l=-1,r=-1;for(let x=0;x<W;x++)if(A(x,y)>200){if(l<0)l=x;r=x}return l<0?0:r-l};
  let hh=0;const w0=width(Math.min(H-1,top+Math.round(H*.25)));for(let y=top+Math.round(H*.25);y<H;y++){if(width(y)>w0*1.6){hh=y-top;break}}if(!hh)hh=Math.round((H-top)*.62);
  const box=(x0,x1,y0,y1)=>{const L=[];for(let y=Math.max(0,Math.round(y0));y<Math.min(H,Math.round(y1));y++)for(let x=Math.max(0,Math.round(x0));x<Math.min(W,Math.round(x1));x+=1)if(A(x,y)>230)L.push(C(x,y));return L};
  /* skin: both cheeks and the forehead (not the nose and mouth, where highlights and teeth sit), weighted toward the
     midtones because studio lighting makes the brightest skin pixels much lighter than the skin looks */
  /* the face's own width: the run of skin-colored pixels across the cheeks (hair beside the face doesn't count) */
  const s0=mid(box(cx-W*.04,cx+W*.04,top+hh*.22,top+hh*.32));let fw=w0||W*.3;
  if(s0){const yr=Math.round(top+hh*.5);let l=cx,r=cx;while(l>0&&A(l-1,yr)>200&&dist(C(l-1,yr),s0)<80)l--;while(r<W-1&&A(r+1,yr)>200&&dist(C(r+1,yr),s0)<80)r++;if(r-l>W*.08)fw=r-l}
  const skin=mid([...box(cx-fw*.33,cx-fw*.14,top+hh*.46,top+hh*.62),...box(cx+fw*.14,cx+fw*.33,top+hh*.46,top+hh*.62),...box(cx-fw*.15,cx+fw*.15,top+hh*.31,top+hh*.39)],.12,.45);if(!skin)return null;
  const hair=mid(box(cx-fw*.2,cx+fw*.2,top+hh*.01,top+hh*.08));
  const res={skin:hex(skin)};
  if(!hair||dist(hair,skin)<38||lum(hair)>lum(skin)*.97&&dist(hair,skin)<60)res.hair="bald";else res.hairColor=hex(hair);
  /* long hair: hair-colored pixels on both sides of the face at jaw height */
  /* facial hair: dark, hair-like pixels on the chin (goatee) and along both jaws (full beard) */
  const dark=c=>dist(c,skin)>55&&lum(c)<lum(skin)*.62,frac=L=>L.length?L.filter(dark).length/L.length:0;
  const chin=frac(box(cx-fw*.12,cx+fw*.12,top+hh*.86,top+hh*.97)),jaw=(frac(box(cx-fw*.4,cx-fw*.22,top+hh*.72,top+hh*.86))+frac(box(cx+fw*.22,cx+fw*.4,top+hh*.72,top+hh*.86)))/2,lip=frac(box(cx-fw*.12,cx+fw*.12,top+hh*.69,top+hh*.74));
  if(chin>.5&&jaw>.45)res.facial="beard";else if(chin>.5)res.facial="goatee";else if(lip>.55)res.facial="mustache";else res.facial="none";
  /* a headband: a wide band of white across the forehead */
  const fb=box(cx-fw*.3,cx+fw*.3,top+hh*.1,top+hh*.26);if(fb.length&&fb.filter(c=>c[0]>205&&c[1]>205&&c[2]>205&&Math.max(...c)-Math.min(...c)<25).length/fb.length>.45)res.accessory="headband";
  /* long hair: hair hanging outside the face, beside the neck, where the photo is normally empty background. Counted over
     the whole area (empty pixels included), so jaw shadows and beards can't trigger it */
  if(hair&&!res.hair){let n=0,area=0;for(const sd of [-1,1]){const x0=Math.round(cx+sd*fw*.55-(sd<0?fw*.2:0)),x1=x0+Math.round(fw*.2),y0=Math.round(top+hh*.78),y1=Math.round(top+hh*.98);
      for(let y=Math.max(0,y0);y<Math.min(H,y1);y++)for(let x=Math.max(0,x0);x<Math.min(W,x1);x++){area++;if(A(x,y)>230){const c=C(x,y);if(dist(c,hair)<45&&dist(c,skin)>50)n++}}}
    if(area&&n/area>.4)res.hair="long"}
  return res}

async function roster(sport,tid){const j=await J(`${B[sport]}/teams/${tid}/roster`);const L=(j.athletes||[]).flatMap(a=>a.items?a.items:[a]);return L.map(a=>({id:a.id,name:a.displayName,team:String(tid),img:a.headshot&&a.headshot.href})).filter(a=>a.img)}
const keyNfl=(t,n)=>{const m=String(n).trim().match(/^([A-Z])[A-Za-z'.-]*\s+(.+)$/);return"nfl:"+t+":"+(m?`${m[1]}.${m[2].split(/\s+/).filter(w=>!/^(Jr\.?|Sr\.?|II|III|IV|V)$/i.test(w)).pop()}`:n)};
const out={},stats={};
for(const sport of ["nba","nfl"]){const T=await J(`${B[sport]}/teams`);const teams=T.sports[0].leagues[0].teams.map(t=>t.team.id);let players=[];
  for(const tid of teams){if(DUMPING&&!DUMP.includes(sport+":"+tid))continue;try{players=players.concat(await roster(sport,tid))}catch(e){console.log("roster",sport,tid,e.message)}}
  if(LIMIT)players=players.slice(0,LIMIT);let ok=0,fail=0,i=0;
  const work=async()=>{while(i<players.length){const p=players[i++];try{const r=await fetch(p.img+"?w=350&h=254");if(!r.ok)throw new Error(r.status);const buf=Buffer.from(await r.arrayBuffer());if(DUMPING){fs.mkdirSync("dump",{recursive:true});fs.writeFileSync(`dump/${sport}_${p.team}_${p.id}_${p.name.replace(/[^A-Za-z]+/g,"-")}.png`,buf)}const img=decodePNG(buf);const L=look(img);
        if(L){out[sport==="nba"?"nba:"+p.id:keyNfl(p.team,p.name)]=L;ok++}else fail++}catch(e){fail++}}};
  await Promise.all([...Array(10)].map(work));stats[sport]={players:players.length,matched:ok,failed:fail};console.log(sport,stats[sport])}
if(DUMPING){console.log("dumped headshots for calibration; looks.json left alone");process.exit(0)}
fs.mkdirSync("data/faces",{recursive:true});fs.writeFileSync("data/faces/looks.json",JSON.stringify({updated:new Date().toISOString(),source:"ESPN roster headshots; colors only",stats,looks:out}));
console.log("wrote",Object.keys(out).length,"looks",fs.statSync("data/faces/looks.json").size,"bytes");
