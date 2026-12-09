const B='http://localhost:3450';const j=async(m,u,b)=>{const r=await fetch(B+u,{method:m,headers:{'content-type':'application/json'},body:b?JSON.stringify(b):undefined});let x;try{x=await r.json()}catch{x={}};return {s:r.status,...x}};
let pass=0,fail=0;const ck=(n,c,x)=>{c?pass++:fail++;console.log((c?'PASS ':'FAIL ')+n+(c?'':' '+JSON.stringify(x)))};
(async()=>{
const sd=await j('POST','/api/dev/seed');const A=sd.id,K=sd.key;
let r=await j('GET',`/api/assignments/${A}/group?name=Ann`);ck('off: no group',r.group===null,r);
r=await j('POST',`/api/assignments/${A}/group-room`,{name:'Ann'});ck('off: group-room 403',r.s===403,r);
r=await j('POST',`/api/assignments/${A}/collab`,{key:K,groups:[{name:'G1',members:['a','b','c','d','e']}]});ck('5 in a group rejected',r.s===400,r);
r=await j('POST',`/api/assignments/${A}/collab`,{key:'bad',enabled:true});ck('wrong key 403',r.s===403,r);
r=await j('POST',`/api/assignments/${A}/collab`,{key:K,enabled:true,voice:true,groups:[{name:'G1',members:['Ann','Bob','Cy','Di']},{name:'G2',members:['Ed']}]});ck('enable+groups',r.s===200&&r.enabled&&r.voice&&!r.video&&r.groups.length===2,r);
r=await j('POST',`/api/assignments/${A}/collab`,{key:K,groups:[{name:'G1',members:['Ann','Bob']},{name:'G2',members:['Bob']}]});ck('dup member rejected',r.s===400,r);
await j('POST',`/api/assignments/${A}/collab`,{key:K,groups:[{name:'G1',members:['Ann','Bob','Cy','Di']},{name:'G2',members:['Ed']}]});
const rooms={};for(const n of ['Ann','Bob','Cy','Di']){r=await j('POST',`/api/assignments/${A}/group-room`,{name:n});rooms[n]=r.room;}
ck('4 join same room',new Set(Object.values(rooms)).size===1&&rooms.Ann,rooms);
const R=rooms.Ann;
r=await j('POST',`/api/assignments/${A}/group-room`,{name:'Zed'});ck('non-assigned rejected',r.s===403,r);
r=await j('GET',`/api/room/${R}/state?name=Zed&join=1`);ck('non-assigned cannot join via state',r.s===403,r);
r=await fetch(B+`/api/room/${R}/stream?name=Zed`);ck('non-assigned cannot stream',r.status===403,r.status);
r=await j('POST',`/api/room/${R}/act`,{name:'Zed',type:'next'});ck('non-assigned cannot act',r.s===403,r);
r=await j('POST',`/api/assignments/${A}/collab`,{key:K,groups:[{id:null,name:'G1',members:['Ann','Bob','Cy','Di']}]});
const c=await j('GET',`/api/assignments/${A}/collab?key=${K}`);
const gid=c.groups[0].id;
// restore group state after regroup: group ids regenerate when id null
const st=await j('GET',`/api/room/${R}/state?name=Ann`);ck('state has group',st.group&&st.group.name,st.group);

const cur=await j('GET',`/api/assignments/${A}/collab?key=${K}`);
const stale=await j('POST',`/api/assignments/${A}/collab`,{key:K,groups:[],rev:(cur.rev||0)-1});ck('stale rev rejected',stale.s===409,stale.s);
const still=await j('GET',`/api/assignments/${A}/collab?key=${K}`);ck('stale save changed nothing',still.groups.length===cur.groups.length);
const fresh=await j('POST',`/api/assignments/${A}/collab`,{key:K,groups:[],rev:cur.rev});ck('current rev accepted',fresh.s===200&&fresh.rev===cur.rev+1,fresh.s);
const inv=await j('POST',`/api/assignments/${A}/collab`,{key:K,invite:'Veera'});ck('invited name listed',inv.s===200&&inv.students.includes('Veera')&&!inv.opened.includes('Veera'),inv.students);
const un=await j('POST',`/api/assignments/${A}/collab`,{key:K,uninvite:'Veera'});ck('uninvite removes name',un.s===200&&!un.students.includes('Veera'),un.students);
const unb=await j('POST',`/api/assignments/${A}/collab`,{key:K,uninvite:'Asha'});ck('opened student cannot be uninvited',unb.s===400,unb.s);
console.log('pass',pass,'fail',fail);
})();
