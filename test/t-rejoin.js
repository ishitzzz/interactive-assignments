const puppeteer=require('puppeteer-core');const B=process.env.BASE||'http://localhost:3450';
const j=async(m,u,b)=>{const r=await fetch(B+u,{method:m,headers:{'content-type':'application/json'},body:b?JSON.stringify(b):undefined});let x;try{x=await r.json()}catch{x={}};return {s:r.status,...x}};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let pass=0,fail=0;const ck=(n,c,x)=>{c?pass++:fail++;console.log((c?'PASS ':'FAIL ')+n+(c?'':' '+JSON.stringify(x)))};
(async()=>{const sd=await j('POST','/api/dev/seed');const A=sd.id,K=sd.key;const names=['Ann','Bob','Cy','Di'];
await j('POST',`/api/assignments/${A}/collab`,{key:K,enabled:true,voice:true,groups:[{name:'G1',members:names}]});
const br=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']});
let R;const pages={};
const open=async n=>{const r=await j('POST',`/api/assignments/${A}/group-room`,{name:n});R=r.room;const ctx=await br.createBrowserContext();const pg=await ctx.newPage();await pg.setViewport({width:1000,height:800});
 await pg.evaluateOnNewDocument((n,A,R)=>{localStorage.setItem('ia-name',n);localStorage.setItem('ia-room-'+A,R)},n,A,R);await pg.goto(`${B}/a/${A}?r=${R}`,{waitUntil:'domcontentloaded'});pages[n]=pg;return pg};
for(const n of names)await open(n);await sleep(2500);
for(const n of names){await pages[n].click('#gjoin');await sleep(300);}await sleep(6000);
// advance to a question and propose in UI
const act=(n,b)=>j('POST',`/api/room/${R}/act`,{name:n,...b});
let v=await j('GET',`/api/room/${R}/state?name=Ann`);let q=v.blocks[v.idx],g=0;while(q.type!=='question'&&g++<20){await act('Ann',{type:'next'});v=await j('GET',`/api/room/${R}/state?name=Ann`);q=v.blocks[v.idx];}
await act('Ann',{type:'propose',qid:q.bid,option:0});await sleep(800);
const seen=await pages.Cy.evaluate(()=>{const p=document.querySelector('#gprop');return p&&!p.hidden?p.innerText:''});ck('Cy sees the proposal card',/proposes/.test(seen),seen);
await pages.Cy.evaluate(()=>document.querySelector('#gag').click());await sleep(500);
// kill Bob mid-question
await pages.Bob.close();await sleep(2500);
const d=await pages.Ann.evaluate(()=>window.IACollab.snapshot().links.map(l=>l.peer));ck('Ann dropped Bob link',!d.includes('Bob'),d);
// third agree from Di commits (3 of 3 present incl proposer? present=Ann,Cy,Di online -> 3 agree)
await pages.Di.evaluate(()=>document.querySelector('#gag').click());await sleep(1000);
v=await j('GET',`/api/room/${R}/state?name=Ann`);const A1=v.answers?.[q.bid];ck('commit with Bob offline (3 of 3 present)',!!A1&&A1.tries.length===1&&A1.tries[0].group,A1);
// Bob rejoins
const nb=await open('Bob');await sleep(2500);
const st=await nb.evaluate(()=>({dock:!!document.querySelector('#gdock')&&document.querySelector('#gdock').style.display!=='none'}));ck('Bob dock back after rejoin',st.dock,st);
const bobView=await j('GET',`/api/room/${R}/state?name=Bob`);ck('Bob state replayed: same step and answer',bobView.idx===v.idx&&bobView.answers?.[q.bid]?.tries.length===1,{idx:bobView.idx});
await nb.click('#gjoin');await sleep(7000);
const sn=await nb.evaluate(()=>window.IACollab.snapshot());ck('Bob voice reconnects to 3 peers',sn.links.length===3&&sn.links.every(l=>['connected','completed'].includes(l.state)),sn);
const ev=await j('GET',`/api/assignments/${A}/events?key=${K}`);const t=ev.events.map(e=>e.type);
ck('events: reconnected logged',t.includes('member_reconnected'),[...new Set(t)]);ck('events: member_left logged',t.includes('member_left'),[...new Set(t)]);
console.log('pass',pass,'fail',fail);await br.close();process.exit(0)})();
