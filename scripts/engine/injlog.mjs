// Pregame injury log (Dec 22 2026). Every pregame run that reads ESPN's injury report adds what changed to
// data/engine/injuries/DATE.json, with the time it was seen. Nothing is ever rewritten: each player keeps a history of
// [time seen, status, note], and a player who drops off the report gets an "off report" entry. This lets a later
// backtest ask "who was ruled out as of the moment the Top 10 froze?" without using any news that came after.
// No sportsbook data is stored here, so anything built from it stays line-free.

/* ESPN /injuries JSON -> {athleteId: {name, team, status, note}} */
export function parseReport(j){
  const out={};
  for(const t of (j&&j.injuries)||[])for(const x of t.injuries||[]){
    const a=x.athlete||{},id=a.id||((a.links||[]).map(l=>(String(l.href).match(/id\/(\d+)/)||[])[1]).find(Boolean));
    if(!id)continue;
    out[String(id)]={name:a.displayName||a.fullName||"",team:String(t.id||(a.team&&a.team.id)||""),
      status:x.status||(x.type&&x.type.description)||"listed",note:x.shortComment||(x.details&&x.details.type)||""};
  }
  return out;
}

/* add one read of the report to the day's log; returns the updated log (a new object) */
export function addRead(log,j,ts,date){
  const L=log&&log.players?JSON.parse(JSON.stringify(log)):{date,note:"Pregame injury report as each run saw it. Entries are only added, never changed.",reads:[],players:{}};
  const R=parseReport(j);
  if(!Object.keys(R).length&&!((j&&j.injuries)||[]).length)return L; // empty or failed read: record nothing
  L.reads.push(ts);
  for(const [id,r] of Object.entries(R)){
    const p=L.players[id]||(L.players[id]={name:r.name,team:r.team,hist:[]}),last=p.hist.at(-1);
    if(!last||last[1]!==r.status||last[2]!==r.note)p.hist.push([ts,r.status,r.note]);
  }
  for(const [id,p] of Object.entries(L.players)){
    const last=p.hist.at(-1);
    if(!R[id]&&last&&last[1]!=="off report")p.hist.push([ts,"off report",""]);
  }
  return L;
}

/* a player's status as of time ts (null if not on the report then) */
export function statusAt(log,id,ts){
  const p=log&&log.players&&log.players[String(id)];if(!p)return null;
  let s=null;for(const h of p.hist){if(h[0]>ts)break;s=h[1]==="off report"?null:{status:h[1],note:h[2]}}
  return s;
}

/* teammates listed Out (or Doubtful) as of time ts */
export function outAt(log,team,ts){
  const res=[];
  for(const [id,p] of Object.entries((log&&log.players)||{})){
    if(String(p.team)!==String(team))continue;
    const s=statusAt(log,id,ts);if(s&&/^(out|doubtful)/i.test(s.status))res.push(id);
  }
  return res;
}
