const puppeteer=require('puppeteer-core'); const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{ const NAME=process.argv[2]||'RetLive148a';
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox']});
 const p=await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,120)));
 await p.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
 await p.goto('https://ia-demo-host.onrender.com/a/86d6434d?build=1',{waitUntil:'domcontentloaded'}); await sleep(3000);
 await p.evaluate(n=>{const x=document.querySelector('#nm'); x.value=n; x.dispatchEvent(new Event('input',{bubbles:true})); document.querySelector('#st').click();},NAME);
 await sleep(3500);
 const press=w=>p.evaluate(ws=>{const btn=[...document.querySelectorAll('button')].find(x=>ws.some(y=>x.innerText.trim().startsWith(y))); if(!btn) return false; btn.click(); return true;},w);
 const pick=i=>p.evaluate(n=>{const os=[...document.querySelectorAll('button.opt')]; if(!os[n]) return false; os[n].click(); return true;},i);
 for(let i=0;i<8;i++){ if(await p.$('button.opt')) break; await p.evaluate(()=>{const c=document.querySelector('.nxt button'); if(c) c.click();}); await sleep(3000);}
 await pick(0); await sleep(300); await press(['Check']); await sleep(1200); await press(['Pick another']); await sleep(600); await pick(3); await sleep(300); await press(['Check']); await sleep(800);
 let snap=null;
 for(let i=0;i<14;i++){
   snap=await p.evaluate(()=>{
     const card=[...document.querySelectorAll('#flow .card, .card')].pop(); if(!card) return {card:false};
     const pic=card.querySelector('svg, canvas'); const r=pic?pic.getBoundingClientRect():null;
     const area=r?Math.round(r.width*r.height):0;
     const rng=card.querySelector('input[type=range]');
     const sizes=[...card.querySelectorAll('text, span, p, li, b, button')].map(e=>parseFloat(getComputedStyle(e).fontSize)).filter(n=>n>0);
     const btn=document.querySelector('.nxt button');
     return {card:true, pic:!!pic, tag:pic?pic.tagName:'', w:r?Math.round(r.width):0, h:r?Math.round(r.height):0, area,
       slider:!!rng, sliderVal:rng?rng.value:null, minFont:sizes.length?Math.min(...sizes):null,
       text:card.innerText.replace(/\s+/g,' ').slice(0,220),
       cardH:Math.round(card.getBoundingClientRect().height), cardBottom:Math.round(card.getBoundingClientRect().bottom),
       dis:btn?btn.disabled:null, btnBottom:btn?Math.round(btn.getBoundingClientRect().bottom):0, vh:window.innerHeight};
   });
   if(snap.pic && snap.area>2000) break; await sleep(2000);
 }
 let moved=null;
 if(snap && snap.pic && snap.slider){
   moved=await p.evaluate(async()=>{
     const card=[...document.querySelectorAll('#flow .card, .card')].pop(); const pic=card.querySelector('svg, canvas'); const rng=card.querySelector('input[type=range]');
     const grab=()=>pic.tagName==='CANVAS'?pic.toDataURL().slice(-400):pic.outerHTML.length+':'+pic.outerHTML.slice(-300);
     const a=grab(); const v0=rng.value;
     rng.value=String(Number(rng.min)+(Number(rng.max)-Number(rng.min))*0.8); rng.dispatchEvent(new Event('input',{bubbles:true}));
     await new Promise(r=>setTimeout(r,600));
     const b2=grab();
     return {v0, v1:rng.value, changed:a!==b2, min:rng.min, max:rng.max};
   });
 }
 await p.screenshot({path:'/tmp/shots/live148-card-390.png'});
 const badge=await p.evaluate(()=>document.querySelector('.ia-build')?.textContent||'NO BADGE');
 console.log(JSON.stringify({badge, snap, moved, errs},null,1).slice(0,1800));
 await b.close();})();
