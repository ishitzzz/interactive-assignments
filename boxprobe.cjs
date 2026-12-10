const puppeteer=require('puppeteer-core'); const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{ const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox']});
 const p=await b.newPage(); await p.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
 await p.goto('https://ia-demo-host.onrender.com/a/86d6434d?build=1',{waitUntil:'domcontentloaded'}); await sleep(2500);
 await p.evaluate(()=>{const x=document.querySelector('#nm');x.value='BoxProbe1';x.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#st').click();}); await sleep(3000);
 const press=w=>p.evaluate(ws=>{const btn=[...document.querySelectorAll('button')].find(x=>ws.some(y=>x.innerText.trim().startsWith(y)));if(btn)btn.click();},w);
 const pick=i=>p.evaluate(n=>{const os=[...document.querySelectorAll('button.opt')];if(os[n])os[n].click();},i);
 for(let i=0;i<8;i++){ if(await p.$('button.opt')) break; await p.evaluate(()=>{const c=document.querySelector('.nxt button'); if(c)c.click();}); await sleep(2500);}
 await pick(0); await sleep(300); await press(['Check']); await sleep(1000); await press(['Pick another']); await sleep(500); await pick(3); await sleep(300); await press(['Check']); await sleep(1000);
 for(let i=0;i<10;i++){ const ok=await p.evaluate(()=>!!document.querySelector('.otf svg')); if(ok) break; await sleep(2000);}
 const m=await p.evaluate(()=>{
   const card=[...document.querySelectorAll('.card')].pop(); const otf=card.querySelector('.otf'); const nt=otf?otf.querySelector('.nt, .vz'):null; const svg=otf?otf.querySelector('svg'):null;
   const r=e=>e?{w:Math.round(e.getBoundingClientRect().width),h:Math.round(e.getBoundingClientRect().height),cw:getComputedStyle(e).width, mw:getComputedStyle(e).maxWidth, ov:getComputedStyle(e).overflowX}:null;
   return {card:r(card), otf:r(otf), nt:r(nt), svg:r(svg), svgAttrs:svg?{width:svg.getAttribute('width'),viewBox:svg.getAttribute('viewBox'),style:svg.getAttribute('style')}:null, vw:window.innerWidth, docW:document.documentElement.scrollWidth};
 });
 console.log(JSON.stringify(m,null,1));
 await b.close();})();
