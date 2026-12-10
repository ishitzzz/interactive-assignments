const puppeteer=require('puppeteer-core'); const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{ const NAME=process.argv[2]||'Proc151a';
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox']});
 const p=await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,120)));
 await p.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
 await p.goto('https://ia-demo-host.onrender.com/a/86d6434d?build=1',{waitUntil:'domcontentloaded'}); await sleep(3000);
 await p.evaluate(n=>{const x=document.querySelector('#nm'); x.value=n; x.dispatchEvent(new Event('input',{bubbles:true})); document.querySelector('#st').click();},NAME);
 await sleep(3500);
 const press=w=>p.evaluate(ws=>{const btn=[...document.querySelectorAll('button')].find(x=>ws.some(y=>x.innerText.trim().startsWith(y))); if(btn){btn.click();return true;} return false;},w);
 const pick=i=>p.evaluate(n=>{const os=[...document.querySelectorAll('button.opt')]; if(os[n]){os[n].click();return true;} return false;},i);
 for(let i=0;i<10;i++){ if(await p.$('button.opt')) break; await p.evaluate(()=>{const c=document.querySelector('.nxt button'); if(c)c.click();}); await sleep(2500);}
 await pick(0); await sleep(300); await press(['Check']); await sleep(1200); await press(['Pick another']); await sleep(500); await pick(2); await sleep(300); await press(['Check']); await sleep(800);
 let snap=null;
 for(let i=0;i<14;i++){
   snap=await p.evaluate(()=>{ const card=[...document.querySelectorAll('.card')].pop(); const pic=card?card.querySelector('svg,canvas'):null; const r=pic?pic.getBoundingClientRect():null;
     return {card:!!card, pic:!!pic, w:r?Math.round(r.width):0, h:r?Math.round(r.height):0, text:card?card.innerText.replace(/\s+/g,' ').slice(0,200):'', slider:!!(card&&card.querySelector('input[type=range]'))};});
   if(snap.pic && snap.w*snap.h>2000) break; await sleep(2500);
 }
 const badge=await p.evaluate(()=>document.querySelector('.ia-build')?.innerText.replace(/\n/g,' | ')||'no badge');
 await p.screenshot({path:'/tmp/shots/live151-process2-390.png'});
 console.log(JSON.stringify({badge, snap, errs}));
 await b.close();})();
