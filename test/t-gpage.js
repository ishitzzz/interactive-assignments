const p=require('puppeteer-core');const B='http://localhost:3450';
const j=async(m,u,b)=>{const r=await fetch(B+u,{method:m,headers:{'content-type':'application/json'},body:b?JSON.stringify(b):undefined});return r.json()};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const sd=await j('POST','/api/dev/seed');const A=sd.id,K=sd.key;
for(const n of ['Ann','Bob','Cy','Di','Ed','Flo','Gus']) await j('POST',`/api/assignments/${A}/room`,{name:n});
const b=await p.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox']});
for(const [w,h,tag] of [[1280,900,'d'],[390,800,'m']]){
 const g=await b.newPage();await g.setViewport({width:w,height:h,isMobile:w<500});g.on('pageerror',e=>console.log('pageerror',e.message));
 await j('POST',`/api/assignments/${A}/collab`,{key:K,enabled:false,voice:false,video:false,groups:[]});
 await g.goto(`${B}/g/${A}?key=${K}`,{waitUntil:'domcontentloaded'});await sleep(800);
 console.log(tag,'off: groups panel absent',await g.evaluate(()=>!document.body.innerText.includes('Auto-make')));
 await g.click('#en');await sleep(600);await g.select('#an','3');await g.click('#auto');await sleep(800);
 await g.click('#vo');await sleep(600);
 const r=await g.evaluate(()=>({sw:document.documentElement.scrollWidth,groups:document.querySelectorAll('[data-g]').length,small:[...document.querySelectorAll('button,select')].filter(x=>x.offsetParent&&x.getBoundingClientRect().height<40).length,vo:document.querySelector('#vo').checked,vi:document.querySelector('#vi').disabled}));
 console.log(tag,JSON.stringify(r));
 await g.screenshot({path:`/tmp/shots/groups-${tag}.png`,fullPage:true});await g.close();}
const c=await j('GET',`/api/assignments/${A}/collab?key=${K}`);console.log('server',c.enabled,c.voice,c.groups.map(x=>x.members.length));
await b.close();process.exit(0)})();
