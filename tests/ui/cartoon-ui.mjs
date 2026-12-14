// Cartoon replays in the app (Dec 14 2026), headless on the recorded slate (tests/ui/harness.mjs): the preview shows the
// cartoon style by default, the Character gallery and face editor open, an edited face saves, shows in replays, the gallery
// and the profile, survives a refresh, and Reset (one player, or all faces in Settings) restores the default. No console
// errors and no undefined, NaN or null text along the way. Run: node tests/ui/cartoon-ui.mjs
import {boot} from "./harness.mjs";
let pass=0,fail=0;const t=(n,ok,x)=>{if(ok)pass++;else{fail++;console.log("FAIL",n,x!==undefined?JSON.stringify(x).slice(0,400):"")}};
const words=s=>[...s.matchAll(/.{0,40}\b(undefined|NaN|null)\b.{0,30}/g)].map(m=>m[0]);
/* jsdom has no canvas: a stub 2D context that counts calls, so the cartoon drawing code runs */
const stubCanvas=w=>{w.HTMLCanvasElement.prototype.getContext=function(){if(this._g)return this._g;let n=0;const o=new Proxy({},{get:(t,k)=>k==="_calls"?n:k in t?t[k]:(typeof k==="string"?(...a)=>{n++;return k==="measureText"?{width:20}:k==="createLinearGradient"?{addColorStop(){}}:undefined}:undefined),set:(t,k,v)=>(t[k]=v,true)});return this._g=o};
  let now=0;w.requestAnimationFrame=cb=>setTimeout(()=>cb(now+=100),0);w.cancelAnimationFrame=id=>clearTimeout(id)};
let H=await boot();let w=H.w,doc=H.doc;stubCanvas(w);await H.settle(800,20000);let errs0=H.errors.length;

/* preview: cartoon by default */
doc.querySelector("[data-rpprev]").click();await H.settle(600,10000);let RPV=w.eval("RPV");
t("the Replay Preview uses the cartoon style by default",RPV.player.style==="cartoon");
{const cv=doc.querySelector("#rpBody .rp-cv");t("the cartoon replay draws",cv&&cv._g&&cv._g._calls>100,{calls:cv&&cv._g&&cv._g._calls})}
doc.querySelector("[data-rpvall]").click();const last=RPV.scripts[RPV.scripts.length-1].s;for(let i=0;i<600&&!(RPV.player.script===last&&!RPV.player.playing);i++)await new Promise(r=>setTimeout(r,25));
t("Play all runs through every sample in the cartoon style",RPV.player.script===last&&!RPV.player.playing);
{const s=doc.getElementById("rpBody").textContent;t("no undefined/NaN/null with a cartoon replay open",!words(s).length,words(s).slice(0,3))}
/* Faces button lists the players in the play, each opening the editor */
doc.querySelector('#rpBody [data-rp="faces"]').click();await H.settle(100,1000);const fb=doc.querySelector("#rpBody .rp-faces [data-faceedit]");t("Faces lists the players in this play",!!fb);
/* the top view toggle still works */
doc.querySelector('#rpBody [data-rp="style"]').click();t("Top view toggle switches the renderer",RPV.player.style==="top");doc.querySelector('#rpBody [data-rp="style"]').click();
/* Character gallery */
doc.querySelector('[data-rpvt="gallery"]').click();await H.settle(800,5000);const tiles=doc.querySelectorAll("#rpBody [data-cg]"),ex=doc.querySelectorAll("#rpBody [data-ce]");
t("the gallery shows every clip for both sports and every expression",tiles.length>=30&&ex.length>=9,{tiles:tiles.length,ex:ex.length});
t("gallery tiles draw",[...tiles].slice(0,4).every(c=>c._g&&c._g._calls>20));
t("every gallery player has Edit face",doc.querySelectorAll("#rpBody .cg-e").length===tiles.length);
/* edit a face from the gallery */
const btn=doc.querySelector("#rpBody .cg-e"),key=btn.dataset.faceedit.split("|")[0],C=w.Cartoon,before=JSON.stringify(C.faceFor(key));btn.click();await H.settle(200,2000);
const sheet=doc.getElementById("faceSheet");t("Edit face opens the editor",sheet&&sheet.classList.contains("on"));
t("the editor has a picker for every face part and Randomize",Object.keys(C.PARTS).every(k=>sheet.querySelector(`[data-fe^="${k}|"]`))&&!!sheet.querySelector("[data-ferand]"));
{const s=sheet.textContent;t("no undefined/NaN/null in the face editor",!words(s).length,words(s).slice(0,3))}
const cur=C.faceFor(key),hair=cur.hair==="afro"?"locs":"afro";sheet.querySelector(`[data-fe="hair|${hair}"]`).click();sheet.querySelector(`[data-fe="facial|beard"]`).click();sheet.querySelector("[data-fesave]").click();await H.settle(100,1000);
t("an edited face saves",C.faceFor(key).hair===hair&&C.faceFor(key).facial==="beard"&&JSON.parse(w.localStorage.getItem("sl_faces"))[key].hair===hair);
/* the edit shows in replays: a profile and a replay player share the key */
doc.querySelector("[data-rpclose]").click();await H.settle(200,2000);
const pid=Object.keys(w.eval("LIVE").ids||{})[0];
{const nk="nba:"+(pid||"4278049");C.openEditor(nk,"Test player","nba");const sh=doc.getElementById("faceSheet");sh.querySelector('[data-fe="hair|bald"]').click();sh.querySelector("[data-fesave]").click();
  const S={sport:"nba",actors:[{key:"sh",id:pid||"4278049",label:"Test",path:[{t:0,x:80,y:25}]}]};t("the edited face is the one a replay draws",C.faceKeyOf(S,S.actors[0])===nk&&C.faceFor(nk).hair==="bald")}
/* the profile has Edit face with the same key */
{const el=doc.querySelector("[data-prof]");if(el){el.click();await H.settle(1500,15000);const b=doc.querySelector(".pf-fe[data-faceedit]");t("the player profile has Edit face",!!b);
    if(b){const k=b.dataset.faceedit.split("|")[0];b.click();await H.settle(200,2000);const sh=doc.getElementById("faceSheet");sh.querySelector('[data-fe="hair|twists"]').click();sh.querySelector("[data-fesave]").click();
      t("editing from the profile saves for that player",C.faceFor(k).hair==="twists");const S={sport:"nba",actors:[{key:"x",id:k.slice(4)}]};t("and the replay key for him matches",C.faceKeyOf(S,S.actors[0])===k)}}
  else t("a profile to open",false)}
t("no page errors with the cartoon replay and the face editor",H.errors.length===errs0,H.errors.slice(errs0,errs0+5));

/* refresh: a new page with the same local storage keeps the edits */
const saved=w.localStorage.getItem("sl_faces");H.close&&H.close();
H=await boot({storage:{sl_faces:saved}});w=H.w;doc=H.doc;stubCanvas(w);await H.settle(800,20000);errs0=H.errors.length;
t("an edited face survives a refresh",w.Cartoon.faceFor(key).hair===hair&&w.Cartoon.faceFor(key).facial==="beard");
/* reset one, then reset all from Settings */
w.Cartoon.openEditor(key,"x","nba");doc.querySelector("#faceSheet [data-fereset]").click();t("Reset to default restores that player's default",JSON.stringify(w.Cartoon.faceFor(key))===before);
doc.querySelector("[data-settings]").click();await H.settle(300,3000);t("Settings has replay style, speed and Reset all faces",!!doc.getElementById("setRpStyle")&&!!doc.getElementById("setRpSpeed")&&!!doc.querySelector("[data-faceresetall]"));
doc.querySelector("[data-faceresetall]").click();t("Reset all faces clears every edit",Object.keys(JSON.parse(w.localStorage.getItem("sl_faces")||"{}")).length===0);
doc.getElementById("setRpStyle").value="top";doc.getElementById("setRpSpeed").value=".5";const sv=doc.querySelector("[data-setsave],#setSave,[data-saveset]");if(sv){sv.click();await H.settle(200,2000)}
t("replay settings save locally",(()=>{const o=JSON.parse(w.localStorage.getItem("sl_rpset")||"{}");return o.style==="top"&&o.speed===.5})(),w.localStorage.getItem("sl_rpset"));
/* reduced motion: three stills (start, key moment, result) instead of an animation */
{doc.querySelector('[data-setclose]')&&doc.querySelector('[data-setclose]').click();w.matchMedia=q=>({matches:/reduce/.test(q),addEventListener(){},removeEventListener(){}});
  w.openReplayPreview();await H.settle(800,10000);doc.querySelector("#rpBody [data-rpvi='0']").click();await H.settle(300,3000);const st=doc.querySelectorAll("#rpBody .rp-stills canvas");
  t("reduced motion shows three stills: start, key moment, result",st.length===3&&[...st].map(c=>c.getAttribute("aria-label")).join()==="Start,Key moment,Result"&&[...st].every(c=>c._g&&c._g._calls>50));
  t("and doesn't animate",!w.eval("RPV").player.playing);w.closeReplayPreview()}
t("no page errors after the refresh",H.errors.length===errs0,H.errors.slice(errs0,errs0+5));
console.log(`${pass} passed, ${fail} failed`);process.exit(fail?1:0);
