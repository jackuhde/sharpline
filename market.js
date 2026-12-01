/* Sharpline market comparison engine, Dec 1 2026.
   This is the only place where Sharpline's independent lines (engine.js) meet sportsbook prices. It never feeds a
   price back into a projection. For one prop it reports:
     - the market's no-vig chance (power method) and the AI's own chance at the book's exact line (push-aware)
     - a blended chance  p = market + k x (AI - market). k is fitted per stat on EARLIER weeks only (walk-forward):
       k = 0 means Sharpline's lines have not beaten the book on that stat out of sample, so it adds nothing and earns no
       bet grade above C. The book's price can be the better estimate, and this says so.
     - expected value of each side at the actual price, vig included, and at the low end of the uncertainty
     - grade S to F with evidence gates. */
(function(root){"use strict";
const E=root.SLEngine||(typeof require!=="undefined"?require("./engine.js"):null);
const dec=a=>a>0?1+a/100:1+100/Math.abs(a),imp=a=>1/dec(a);
function devig(a,b){const pa=imp(a),pb=imp(b);let lo=.5,hi=3,k=1;for(let i=0;i<60;i++){k=(lo+hi)/2;if(Math.pow(pa,k)+Math.pow(pb,k)>1)lo=k;else hi=k}return[Math.pow(pa,k),Math.pow(pb,k)]}
const evPush=(p,push,a)=>p*(dec(a)-1)-(1-p-(push||0));
const TIERS={S:.06,A:.03,B:.01,C:-.01,D:-.05};
const near50=(p,price)=>Math.abs(p-.5)<=.10+1e-9&&(price==null||Math.abs(imp(price)-.5)<=.12);
/* modelPs: AI over chance (no-push basis) under each of models A-D, for the uncertainty term */
function compare(o){/* {pmf, line, over, under, k, conf:{lv}, modelPs:[...], fresh:"live"|"stale"|"started", inj} */
  const x=E.probAt(o.pmf,o.line),np=x.over+x.under||1,pAi=x.over/np,push=x.push;
  const hasPx=o.over!=null&&o.under!=null,pm=hasPx?devig(o.over,o.under)[0]:null,k=Math.max(0,Math.min(1,o.k||0));
  const pBlend=pm==null?pAi:pm+k*(pAi-pm);
  const ps=o.modelPs&&o.modelPs.length?o.modelPs:[pAi],mp=ps.reduce((a,b)=>a+b,0)/ps.length,u=Math.sqrt(ps.reduce((a,b)=>a+(b-mp)*(b-mp),0)/ps.length+.0004);
  const side=(s)=>{const pc=s==="o"?pBlend:1-pBlend,p=pc*(1-push),price=s==="o"?o.over:o.under,pLo=Math.max(.001,pc-k*u)*(1-push);
    return{side:s,p,pCond:pc,price,ev:price==null?null:evPush(p,push,price),evLo:price==null?null:evPush(pLo,push,price),pAi:(s==="o"?pAi:1-pAi),pMkt:pm==null?null:(s==="o"?pm:1-pm)}};
  const O=side("o"),U=side("u"),best=(O.ev??-9)>=(U.ev??-9)?O:U;
  /* AI-only view (no market blend): used to rank the audited Top 10 by Sharpline's own strongest opinions */
  [O,U].forEach(x=>{x.evAi=x.price==null?null:evPush(x.pAi*(1-push),push,x.price)});const aiBest=(O.evAi??-9)>=(U.evAi??-9)?O:U;
  const g=grade(best,{k,kN:o.kN,conf:o.conf,fresh:o.fresh,inj:o.inj,near:best.price!=null&&near50(best.pCond,best.price),hasPx});
  return{aiBest,line:o.line,pAiOver:pAi,push,pMktOver:pm,k,pBlendOver:pBlend,u,over:O,under:U,best,grade:g.g,why:g.why,edgeVsMkt:pm==null?null:pAi-pm}}
function grade(b,c){const why=[];if(!c.hasPx||b.ev==null)return{g:null,why:["no sportsbook price"]};
  if(c.fresh==="stale"||c.fresh==="started")return{g:"F",why:[c.fresh==="started"?"game started":"price is stale"]};
  let g=b.evLo>=TIERS.S?5:b.evLo>=TIERS.A?4:b.evLo>=TIERS.B?3:b.evLo>=TIERS.C?2:b.ev>=TIERS.D?1:0;const cap=(n,w)=>{if(g>n){g=n;why.push(w)}};
  if(!(c.k>0))cap(2,"Sharpline's own lines have not beaten the book on this stat in out-of-sample testing");
  if(!c.near)cap(2,"not close to 50/50");
  if(c.inj)cap(2,"injury question");
  const lv=c.conf&&c.conf.lv||"Low";if(lv==="Low")cap(2,"low confidence");if(lv!=="High")cap(4,"S needs high confidence");
  if(c.k<.4||!(c.kN>=500))cap(4,"S needs a strong out-of-sample record on this stat (500+ lines)");
  return{g:["F","D","C","B","A","S"][g],why}}
/* fit k for one stat from earlier graded lines [{pAi, pm, y}] by minimising log loss over a 0..1 grid */
function fitK(rows){if(!rows||rows.length<150)return{k:0,n:rows?rows.length:0,why:"fewer than 150 earlier lines"};
  const ll=(p,y)=>{p=Math.min(.999,Math.max(.001,p));return-(y?Math.log(p):Math.log(1-p))};let best=null;
  for(let k=0;k<=1.0001;k+=.05){let s=0;rows.forEach(r=>s+=ll(r.pm+k*(r.pAi-r.pm),r.y));if(!best||s<best.s-1e-9)best={k:+k.toFixed(2),s}}
  /* paired test: the blend must beat the market's own price line by line, at z >= 2, or k is 0 */
  const d=rows.map(r=>ll(r.pm+best.k*(r.pAi-r.pm),r.y)-ll(r.pm,r.y)),mu=d.reduce((a,b)=>a+b,0)/d.length,sd=Math.sqrt(d.reduce((a,b)=>a+(b-mu)**2,0)/Math.max(1,d.length-1)),z=sd?mu/(sd/Math.sqrt(d.length)):0;
  if(best.k>0&&z>-2)return{k:0,n:rows.length,kRaw:best.k,z:+z.toFixed(2),why:"improvement over the market price is not statistically significant"};
  return{k:best.k,n:rows.length,z:+z.toFixed(2),gain:+(-mu).toFixed(5)}}
const api={dec,imp,devig,evPush,TIERS,near50,compare,grade,fitK};
root.SLMarket=api;if(typeof module!=="undefined")module.exports=api})(typeof window!=="undefined"?window:globalThis);
