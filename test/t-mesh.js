const puppeteer=require('puppeteer-core');
const B=process.env.BASE||'http://localhost:3450';const RELAY=process.env.RELAY==='1';const VIDEO=process.env.VIDEO==='1';
const j=async(m,u,b)=>{const r=await fetch(B+u,{method:m,headers:{'content-type':'application/json'},body:b?JSON.stringify(b):undefined});let x;try{x=await r.json()}catch{x={}};return {s:r.status,...x}};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let pass=0,fail=0;const ck=(n,c,x)=>{c?pass++:fail++;console.log((c?'PASS ':'FAIL ')+n+(c?'':' '+JSON.stringify(x)))};
(async()=>{
const sd=await j('POST','/api/dev/seed');const A=sd.id,K=sd.key;
const names=['Ann','Bob','Cy','Di'];
await j('POST',`/api/assignments/${A}/collab`,{key:K,enabled:true,voice:true,video:VIDEO,groups:[{name:'G1',members:names}]});
const br=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--autoplay-policy=no-user-gesture-required']});
const pages={};let R;
for(const n of names){const r=await j('POST',`/api/assignments/${A}/group-room`,{name:n});R=r.room;const ctx=await br.createBrowserContext();const pg=await ctx.newPage();await pg.setViewport({width:1000,height:800});
 await pg.evaluateOnNewDocument((n,A,R)=>{localStorage.setItem('ia-name',n);localStorage.setItem('ia-room-'+A,R)},n,A,R);
 pg.on('pageerror',e=>console.log('pageerror',n,e.message));
 await pg.goto(`${B}/a/${A}?r=${R}${RELAY?'&relay=1':''}`,{waitUntil:'domcontentloaded'});pages[n]=pg;}
await sleep(2500);
for(const n of names){ck(n+' dock visible',await pages[n].evaluate(()=>!!document.querySelector('#gdock')&&document.querySelector('#gdock').style.display!=='none'&&document.querySelectorAll('#gjoin').length===1&&document.querySelectorAll('#gdock').length===1));}
for(const n of names){await pages[n].click('#gjoin');await sleep(400);}
await sleep(8000);
for(const n of names){await pages[n].evaluate(()=>window.IACollab.setMic(true));}
await sleep(7000);
const out={};
for(const n of names){const s=await pages[n].evaluate(()=>window.IACollab.snapshot());out[n]=s;
 ck(n+' has 3 connected links',s.links.length===3&&s.links.every(l=>l.state==='connected'||l.state==='completed'),s);}
const types={};for(const n of names)for(const l of out[n].links){types[l.ice||'?']=(types[l.ice||'?']||0)+1;}
console.log('ICE types',JSON.stringify(types));
for(const n of names){const rx=await pages[n].evaluate(async()=>{const a=[...document.querySelectorAll('audio')];return a.map(x=>({paused:x.paused,tracks:x.srcObject?x.srcObject.getAudioTracks().length:0}))});ck(n+' has 3 remote audio elements',rx.length===3&&rx.every(x=>x.tracks===1),rx);}
const bytes=out.Ann.links.map(l=>l.recv);console.log('Ann recv bytes per link',JSON.stringify(bytes));
if(VIDEO){for(const n of names)await pages[n].evaluate(()=>window.IACollab.setCam(true));await sleep(9000);
 for(const n of names){const s=await pages[n].evaluate(()=>window.IACollab.snapshot());console.log(n,'video',JSON.stringify(s.links.map(l=>({p:l.peer,rtt:l.rtt,loss:l.loss,vsent:l.vsent,sent:l.sent}))));}}
const sp=await pages.Bob.evaluate(()=>new Promise(r=>{const t=setInterval(()=>{if(document.querySelector('#gdock i[style*="22,163,74"]')){clearInterval(t);r(true)}},300);setTimeout(()=>{clearInterval(t);r(false)},6000)}));
ck('speaking indicator shows for a peer (fake mic tone)',sp,sp);
await br.close();console.log('pass',pass,'fail',fail);process.exit(0);
})();
