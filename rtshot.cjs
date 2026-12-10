const p=require('puppeteer-core');const B='http://localhost:3450';
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{
const b=await p.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox']});
const A=await b.newPage();await A.setViewport({width:1100,height:760,deviceScaleFactor:2});
await A.goto(B+'/a/hindiwal?fresh=1',{waitUntil:'domcontentloaded'});await A.waitForSelector('#st');
await A.$eval('#nm',e=>e.value='हिंदी छात्र 2');await A.click('#st');await sleep(2500);
for(let i=0;i<40;i++){
 const s=await A.evaluate(()=>({hid:document.getElementById('qbar').hidden,fin:!!document.getElementById('fin'),rt:!!document.querySelector('.reteach')}));
 if(s.rt){await A.evaluate(()=>document.querySelector('.reteach').scrollIntoView({block:'center'}));await sleep(400);break;}
 if(s.fin)break;
 if(!s.hid){await A.evaluate(()=>{const o=[...document.querySelectorAll('.opt')].filter(x=>x.offsetParent&&!x.disabled);if(o[1])o[1].click();});await sleep(150);
  await A.evaluate(()=>{const c=document.getElementById('qbc');if(c&&!c.disabled)c.click();});await sleep(800);continue;}
 const c=await A.evaluate(()=>{const n=[...document.querySelectorAll('.nxt button')].filter(x=>x.offsetParent);if(!n.length)return 0;n[n.length-1].click();return 1;});
 await sleep(600); if(!c)break;}
await A.screenshot({path:'/tmp/shots/hindi-reteach-card.png'});
console.log('shot done', await A.evaluate(()=>{const e=document.querySelector('.reteach');return e?e.innerText.slice(0,120).replace(/\n/g,' | '):'none';}));
await b.close();})();
