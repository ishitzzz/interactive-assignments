const B=process.env.BASE, AID=process.env.AID;
const j=(u,b)=>fetch(B+u,{method:'POST',body:JSON.stringify(b)}).then(r=>r.json());
const { DatabaseSync } = await import('node:sqlite');
const l=JSON.parse(new DatabaseSync(process.env.IA_DB).prepare('select lesson from assignments where id=?').get(AID).lesson);
const rid=(await j(`/api/assignments/${AID}/room`,{name:'Pro'})).room;
const act=(b)=>j(`/api/room/${rid}/act`,{name:'Pro',...b});
const st=()=>fetch(`${B}/api/room/${rid}/state`).then(r=>r.json());
const q=l.blocks.find(b=>b.type==='question');
const before=(await st()).blocks.length;
await act({type:'next'}).catch(()=>{});
// walk to the first question
let s=await st(); while(s.blocks[s.idx].type!=='question'){ await act({type:'next'}); s=await st(); }
const cur=s.blocks[s.idx]; const base=l.blocks.find(b=>b.id===cur.bid); const right=cur.options.findIndex(o=>base.options.find(x=>x.text===o.text).correct);
console.log(await act({type:'answer',qid:cur.bid,option:right,ms:3000}));
s=await st(); console.log('adapt:',s.adapt.map(a=>a.kind+': '+a.note).join(' | ')||'none'); console.log('questions before/after',l.blocks.filter(b=>b.type==='question').length, s.blocks.filter(b=>b.type==='question').length, 'hard added:', s.blocks.some(b=>b.type==='question'&&b.difficulty===3));
