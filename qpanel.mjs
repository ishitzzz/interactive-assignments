import { readFileSync } from 'node:fs';
const URL_=readFileSync('/tmp/neon.url','utf8').trim();
const HOST=(URL_.match(/@([^/?]+)/)||[])[1];
async function sql(body){
  const r=await fetch(`https://${HOST}/sql`,{method:'POST',headers:{'Neon-Connection-String':URL_,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(25000)});
  const j=await r.json(); if(!r.ok) throw new Error(String(j.message||r.status)); return j;
}
const aid=process.argv[2];
const ev=await sql({query:`SELECT student,type,block,data,ts FROM public.events WHERE aid=$1 ORDER BY ts ASC`,params:[aid]});
console.log('events',ev.rows.length);
const rows=ev.rows;
const rooms={};
for(const r of rows){ let d={}; try{d=JSON.parse(r.data||'{}')}catch{}; if(!d.room) continue; (rooms[d.room]??={members:new Set(),answers:[]}); if(r.student!=='Teacher'&&r.student!=='Helper') rooms[d.room].members.add(r.student); if(r.type==='answer') rooms[d.room].answers.push({q:r.block,by:r.student,ok:!!d.correct,ms:d.ms||0}); }
for(const [id,r] of Object.entries(rooms)){
  console.log('ROOM',id,'members',[...r.members].join('+'),'answers',r.answers.length);
  const byq={};
  for(const a of r.answers) (byq[a.q]??=[]).push(a);
  for(const [q,list] of Object.entries(byq)) console.log('  ',q,list.map(a=>`${a.by}:${a.ok?'RIGHT':'wrong'}`).join(' > '));
}
const rm=await sql({query:`SELECT id, state FROM public.rooms WHERE aid=$1`,params:[aid]});
for(const r of (rm.rows||[])){ let st={}; try{st=JSON.parse(r.state||'{}')}catch{}; const ans=st.answers||{}; const lines=[]; for(const [q,A] of Object.entries(ans)) lines.push(q+' tries='+(A.tries||[]).map(t=>`${t.by}:${t.correct?'R':'w'}`).join(',')); if(lines.length) console.log('STATE',r.id,Object.keys(st.members||{}).join('+'),'|',lines.join(' ; ')); }
