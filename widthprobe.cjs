const puppeteer=require('puppeteer-core'); const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{ const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox']});
 const p=await b.newPage(); await p.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
 await p.goto('https://ia-demo-host.onrender.com/a/86d6434d',{waitUntil:'domcontentloaded'}); await sleep(2500);
 await p.evaluate(()=>{const x=document.querySelector('#nm');x.value='WidProbe3';x.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#st').click();}); await sleep(3000);
 const press=w=>p.evaluate(ws=>{const btn=[...document.querySelectorAll('button')].find(x=>ws.some(y=>x.innerText.trim().startsWith(y)));if(btn)btn.click();},w);
 const pick=i=>p.evaluate(n=>{const os=[...document.querySelectorAll('button.opt')];if(os[n])os[n].click();},i);
 for(let i=0;i<8;i++){ if(await p.$('button.opt')) break; await p.evaluate(()=>{const c=document.querySelector('.nxt button'); if(c)c.click();}); await sleep(2500);}
 await pick(0); await sleep(300); await press(['Check']); await sleep(1000); await press(['Pick another']); await sleep(500); await pick(3); await sleep(300); await press(['Check']); await sleep(1000);
 for(let i=0;i<10;i++){ const ok=await p.evaluate(()=>!!document.querySelector('.otf svg')); if(ok) break; await sleep(2000);}
 const m=await p.evaluate(()=>{
   const svg=document.querySelector('.otf svg'); const chain=[]; let e=svg;
   while(e && chain.length<7){ const cs=getComputedStyle(e); chain.push({tag:e.tagName+(e.className?'.'+String(e.className).split(' ').join('.'):''), w:Math.round(e.getBoundingClientRect().width), cw:cs.width, disp:cs.display, mw:cs.maxWidth, ov:cs.overflowX}); e=e.parentElement; }
   const rules=[]; try{ for(const sh of document.styleSheets){ try{ for(const r of sh.cssRules){ const t=r.cssText||''; if(/svg/.test(t) && /(width|max-height)/.test(t)) rules.push(t.slice(0,150)); } }catch(e2){} } }catch(e){}
   return {chain, rules: rules.slice(0,10), inline:svg.getAttribute('style'), wattr:svg.getAttribute('width'), hattr:svg.getAttribute('height')};
 });
 console.log(JSON.stringify(m,null,1));
 await b.close();})();
