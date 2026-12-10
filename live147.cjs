const puppeteer=require('puppeteer-core'); const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{ const NAME=process.argv[2]||'RetLive147e';
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox']});
 const p=await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,120)));
 await p.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
 await p.goto('https://ia-demo-host.onrender.com/a/86d6434d',{waitUntil:'domcontentloaded'}); await sleep(3000);
 await p.evaluate(n=>{const x=document.querySelector('#nm'); x.value=n; x.dispatchEvent(new Event('input',{bubbles:true})); document.querySelector('#st').click();},NAME);
 await sleep(3500);
 const press=w=>p.evaluate(ws=>{const btn=[...document.querySelectorAll('button')].find(x=>ws.some(y=>x.innerText.trim().startsWith(y))); if(!btn) return false; btn.click(); return true;},w);
 const pick=i=>p.evaluate(n=>{const os=[...document.querySelectorAll('button.opt')]; if(!os[n]) return false; os[n].click(); return true;},i);
 for(let i=0;i<8;i++){ if(await p.$('button.opt')) break; await p.evaluate(()=>{const c=document.querySelector('.nxt button'); if(c) c.click();}); await sleep(3000);}
 await pick(0); await sleep(300); await press(['Check']); await sleep(1200); await press(['Pick another']); await sleep(600); await pick(3); await sleep(300); await press(['Check']); await sleep(800);
 let last=null;
 for(let i=0;i<20;i++){ last=await p.evaluate(()=>{const card=[...document.querySelectorAll('#flow .card')].pop(); const svg=card?card.querySelector('svg'):null; const btn=document.querySelector('.nxt button'); const r=card?card.getBoundingClientRect():null;
   return {svg:!!svg, svgH:svg?Math.round(svg.getBoundingClientRect().height):0, bodyLen: card? card.innerText.replace(/\s+/g,' ').length:0, cardH:r?Math.round(r.height):0, cardBottom:r?Math.round(r.bottom):0, dis:btn?btn.disabled:null, btnBottom:btn?Math.round(btn.getBoundingClientRect().bottom):0, vh:window.innerHeight, note: !!document.querySelector('.nxt .nh')};});
   if(last.svg) break; await sleep(3000);}
 await p.screenshot({path:'/tmp/shots/live147-card-390.png'});
 console.log(JSON.stringify({build:await p.evaluate(()=>document.querySelector('.ia-build')?.textContent||''), last, errs}));
 await b.close();})();
