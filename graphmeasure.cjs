const puppeteer=require('puppeteer-core'); const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{ const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox']});
 const p=await b.newPage(); await p.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
 await p.goto('https://ia-demo-host.onrender.com/a/e18b2dde?build=1',{waitUntil:'domcontentloaded'}); await sleep(2500);
 await p.evaluate(()=>{const x=document.querySelector('#nm');x.value='GraphMeas2';x.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#st').click();}); await sleep(3000);
 const press=w=>p.evaluate(ws=>{const btn=[...document.querySelectorAll('button')].find(x=>ws.some(y=>x.innerText.trim().startsWith(y))); if(btn){btn.click();return true;} return false;},w);
 const pick=i=>p.evaluate(n=>{const os=[...document.querySelectorAll('button.opt')]; if(os[n]){os[n].click();return true;} return false;},i);
 for(let i=0;i<10;i++){ if(await p.$('button.opt')) break; await p.evaluate(()=>{const c=document.querySelector('.nxt button'); if(c)c.click();}); await sleep(2500);}
 await pick(0); await sleep(300); await press(['Check']); await sleep(1200); await press(['Pick another']); await sleep(500); await pick(2); await sleep(300); await press(['Check']); await sleep(800);
 let m=null;
 for(let i=0;i<14;i++){
   m=await p.evaluate(()=>{ const cv=document.querySelector('.gcv'); if(!cv) return null; const r=cv.getBoundingClientRect();
     return {attrW:cv.width, attrH:cv.height, cssW:Math.round(r.width), cssH:Math.round(r.height), scale:+(r.width/cv.width).toFixed(4)}; });
   if(m) break; await sleep(2500);
 }
 console.log(JSON.stringify(m));
 await b.close();})();
