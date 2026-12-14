(async()=>{const N=NFL.N;const tr=Object.entries(N.model.byStat).filter(([k,b])=>b.trusted!=null?b.trusted:b.picks>=100&&b.hit>=.54).map(([k])=>k);
 /* plus every untrusted ("No lean") stat, which must never reach the list */
 const un=Object.entries(N.model.byStat).filter(([k,b])=>!(b.trusted!=null?b.trusted:b.picks>=100&&b.hit>=.54)).map(([k])=>k);tr.push(...un);
 const pre=N.events.filter(e=>e.state==="pre");NFL.loadProps=async()=>null;
 for(const e of pre){const out={ts:Date.now()+9e9,raw:1,lines:{},yn:{},team:[]};
  const ath=Object.entries(N.stats.ath).filter(([id,a])=>String(a[2])===String(e.home.id)||String(a[2])===String(e.away.id));
  for(const [id,a] of ath.slice(0,80))for(const st of tr)for(const l of [0.5,1.5,2.5,3.5,4.5,24.5,39.5,49.5,64.5,79.5,224.5])out.lines[id+"|"+st+"|"+l]={ath:id,st,l,lo:l};
  N.props[e.id]=out}
 const L=NFL.allProps(),best={};L.forEach(x=>{if(x.p==null||x.why)return;const k=x.id+"|"+x.st;if(!best[k]||Math.abs(x.p-.5)<Math.abs(best[k].p-.5))best[k]=x});
 for(const e of pre){const P=N.props[e.id];for(const k of Object.keys(P.lines)){const v=P.lines[k],b=best[v.ath+"|"+v.st];delete P.lines[k];if(b&&b.l===v.l)P.lines[v.ath+"|"+v.st]={...v}}}})()
