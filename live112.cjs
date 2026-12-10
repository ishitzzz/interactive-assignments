const p=require('puppeteer-core');const B='https://ia-demo-host.onrender.com';
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{const key=process.argv[2];
const b=await p.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox']});
const g=await b.newPage();await g.setViewport({width:1200,height:950});
const errs=[];g.on('pageerror',e=>errs.push(e.message));
await g.goto(B+'/a/2b5479db?fresh=1',{waitUntil:'domcontentloaded'});await g.waitForSelector('#st');
await g.$eval('#nm',e=>e.value='LiveTwice3');await g.click('#st');await sleep(2500);
const ev=(fn,a)=>g.evaluate(fn,a);
const st=()=>ev(()=>({hid:document.getElementById('qbar').hidden,qbn:document.getElementById('qbn').textContent,btn:document.getElementById('qbc').textContent.trim(),fin:!!document.getElementById('fin')}));
async function trySim(){for(const f of g.frames()){try{const ok=await f.evaluate(()=>{const r=document.querySelector('input[type=range]');if(!r)return 0;const mn=Number(r.min||0),mx=Number(r.max||100);r.value=String(mn+(mx-mn)*0.27);r.dispatchEvent(new Event('input',{bubbles:true}));r.dispatchEvent(new Event('change',{bubbles:true}));return 1;});if(ok)return true;}catch(e){}}return false;}
for(let i=0;i<60;i++){const s=await st();if(s.fin)break;
  if(!s.hid){await ev(()=>{const sk=document.getElementById('qbs');if(sk&&!sk.hidden)sk.click();else document.getElementById('qbc').click();});await sleep(900);continue;}
  const c=await ev(()=>{const n=[...document.querySelectorAll('.nxt button')].filter(x=>x.offsetParent);if(!n.length)return 0;const bt=n[n.length-1];if(bt.disabled)return bt.dataset.sim?'gated':'off';bt.click();return 1;});
  if(c==='gated'){await trySim();await sleep(800);}else await sleep(800);}
const card=()=>ev(()=>document.getElementById('fin').innerText.split('\n').filter(x=>/First try|Skipped|Answer it/.test(x)));
console.log('card1',JSON.stringify(await card()));
await ev(()=>document.getElementById('finskip').click());await sleep(1500);
await ev(()=>{const o=[...document.querySelectorAll('.opt')].filter(x=>x.offsetParent&&!x.disabled);if(o[0])o[0].click();});await sleep(200);
await ev(()=>{const c=document.getElementById('qbc');if(c&&!c.disabled)c.click();});await sleep(1200);
for(let i=0;i<80;i++){const fin=await ev(()=>!!document.getElementById('fin'));if(fin)break;
 const s2=await st();
 if(!s2.hid){await ev(()=>{const sk=document.getElementById('qbs');if(sk&&!sk.hidden)sk.click();else{const c=document.getElementById('qbc');if(c&&!c.disabled)c.click();}});await sleep(800);continue;}
 const c2=await ev(()=>{const n=[...document.querySelectorAll('.nxt button')].filter(x=>x.offsetParent);if(!n.length)return 0;const bt=n[n.length-1];if(bt.disabled)return bt.dataset.sim?'gated':'off';bt.click();return 1;});
 if(c2==='gated'){await trySim();await sleep(800);}else await sleep(800);}
console.log('card2',JSON.stringify(await card()));
await g.screenshot({path:'/tmp/shots/live112-cards.png'});
console.log('errors',JSON.stringify(errs));await b.close();})();
