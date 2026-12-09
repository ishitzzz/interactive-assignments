const B='http://localhost:3450';const j=async(m,u,b)=>{const r=await fetch(B+u,{method:m,headers:{'content-type':'application/json'},body:b?JSON.stringify(b):undefined});let x;try{x=await r.json()}catch{x={}};return {s:r.status,...x}};
let pass=0,fail=0;const ck=(n,c,x)=>{c?pass++:fail++;console.log((c?'PASS ':'FAIL ')+n+(c?'':' '+JSON.stringify(x)))};
const names=['Ann','Bob','Cy','Di'];
(async()=>{
const sd=await j('POST','/api/dev/seed');const A=sd.id,K=sd.key;
await j('POST',`/api/assignments/${A}/collab`,{key:K,enabled:true,voice:true,groups:[{name:'G1',members:names}]});
let R;for(const n of names){R=(await j('POST',`/api/assignments/${A}/group-room`,{name:n})).room;}
// open SSE for all 4 so they count as present
const ctl=[];for(const n of names){const c=new AbortController();ctl.push(c);fetch(B+`/api/room/${R}/stream?name=${n}`,{signal:c.signal}).then(async r=>{for await(const _ of r.body){}}).catch(()=>{});}
await new Promise(r=>setTimeout(r,800));
const act=(n,b)=>j('POST',`/api/room/${R}/act`,{name:n,...b});
let v=await j('GET',`/api/room/${R}/state?name=Ann`);
// advance to the first question
let q=v.blocks[v.idx??0];let guard=0;
while(q&&q.type!=='question'&&guard++<20){await act('Ann',{type:'next'});v=await j('GET',`/api/room/${R}/state?name=Ann`);q=v.blocks[v.idx];}
ck('found question',q&&q.type==='question',q);
let r=await act('Ann',{type:'answer',qid:q.bid,option:0});ck('direct answer refused in group',r.s===400&&/together/.test(r.error||''),r);
r=await act('Ann',{type:'propose',qid:q.bid,option:0});ck('propose ok',r.s===200,r);
r=await act('Bob',{type:'vote',qid:q.bid,agree:true});ck('2 of 4 agree is not enough',!r.committed,r);
v=await j('GET',`/api/room/${R}/state?name=Ann`);ck('proposal visible',v.group.prop[q.bid]?.option===0,v.group.prop);
r=await act('Cy',{type:'vote',qid:q.bid,agree:true});ck('3 of 4 commits',r.committed===true,r);
v=await j('GET',`/api/room/${R}/state?name=Ann`);
const ev=await j('GET',`/api/assignments/${A}/events?key=${K}`);
const types=ev.events.map(e=>e.type);
for(const t of ['answer_proposed','answer_vote','answer_committed','answer'])ck('event '+t,types.includes(t),types);
const ans=ev.events.find(e=>e.type==='answer'&&(e.data||'').includes(R));ck('answer carries group_id',ans&&/group_id/.test(ans.data||''),ans);
// disagree path on next question
let guard2=0;while(guard2++<20){v=await j('GET',`/api/room/${R}/state?name=Ann`);q=v.blocks[v.idx];if(q.type==='question'&&!v.blocks[v.idx].answered)break;await act('Ann',{type:'next',skip:true});}
if(q.type==='question'){await act('Di',{type:'propose',qid:q.bid,option:1});await act('Ann',{type:'vote',qid:q.bid,agree:false});r=await act('Bob',{type:'vote',qid:q.bid,agree:false});
 v=await j('GET',`/api/room/${R}/state?name=Ann`);ck('majority disagree rejects proposal',!v.group.prop[q.bid],v.group.prop);}
// teacher mute/remove
r=await j('POST',`/api/assignments/${A}/collab/mod`,{key:K,gid:(await j('GET',`/api/assignments/${A}/collab?key=${K}`)).groups[0].id,name:'Di',action:'remove'});ck('teacher remove',r.ok,r);
r=await j('POST',`/api/assignments/${A}/group-room`,{name:'Di'});ck('removed student cannot rejoin',r.s===403,r);
r=await act('Di',{type:'next'});ck('removed student cannot act',r.s===403,r);
r=await j('POST',`/api/room/${R}/rtc`,{name:'Ann',to:'Bob',kind:'offer',data:{x:1}});ck('rtc relay ok when voice on',r.s===200,r);
await j('POST',`/api/assignments/${A}/collab`,{key:K,voice:false});
r=await j('POST',`/api/room/${R}/rtc`,{name:'Ann',to:'Bob',kind:'offer',data:{x:1}});ck('rtc refused when voice off',r.s===403,r);
r=await j('POST',`/api/room/${R}/cev`,{name:'Ann',type:'mic_on',qid:q.bid});ck('cev logged',r.s===200,r);
r=await j('POST',`/api/room/${R}/cev`,{name:'Ann',type:'evil'});ck('cev bad type',r.s===400,r);
await j('POST',`/api/assignments/${A}/collab`,{key:K,enabled:false});
r=await j('POST',`/api/room/${R}/act`,{name:'Ann',type:'next'});ck('collab off: group room blocked',r.s===403,r);
console.log('pass',pass,'fail',fail);ctl.forEach(c=>c.abort());process.exit(0);
})();
