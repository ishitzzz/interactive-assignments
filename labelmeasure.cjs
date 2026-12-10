const puppeteer=require('puppeteer-core'); const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{ const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox']});
 const p=await b.newPage(); await p.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
 await p.goto('https://ia-demo-host.onrender.com/a/86d6434d',{waitUntil:'domcontentloaded'}); await sleep(2500);
 const badgeNoParam=await p.evaluate(()=>!!document.querySelector('.ia-build'));
 await p.evaluate(()=>{const x=document.querySelector('#nm');x.value='LabelMeas150';x.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#st').click();}); await sleep(3000);
 const press=w=>p.evaluate(ws=>{const btn=[...document.querySelectorAll('button')].find(x=>ws.some(y=>x.innerText.trim().startsWith(y)));if(btn)btn.click();},w);
 const pick=i=>p.evaluate(n=>{const os=[...document.querySelectorAll('button.opt')];if(os[n])os[n].click();},i);
 for(let i=0;i<8;i++){ if(await p.$('button.opt')) break; await p.evaluate(()=>{const c=document.querySelector('.nxt button'); if(c)c.click();}); await sleep(2500);}
 await pick(0); await sleep(300); await press(['Check']); await sleep(1000); await press(['Pick another']); await sleep(500); await pick(3); await sleep(300); await press(['Check']); await sleep(1000);
 for(let i=0;i<10;i++){ const ok=await p.evaluate(()=>!!document.querySelector('.otf svg')); if(ok) break; await sleep(2000);}
 const before=await p.evaluate(()=>{const s=document.querySelector('.otf svg'); const r=s.getBoundingClientRect(); return {w:Math.round(r.width),h:Math.round(r.height),vb:s.getAttribute('viewBox')};});
 await p.addStyleTag({content:'/*none*/'}) && false && await p.addStyleTag({content:'.reteach .otf .vz{border:0;padding:0;margin:0;background:none;box-shadow:none;overflow:visible} .reteach .otf .vz svg{min-width:0;width:100%;height:auto;max-height:none;display:block}'});
 await sleep(500);
 const after=await p.evaluate(()=>{
   const s=document.querySelector('.otf svg'); const r=s.getBoundingClientRect(); const vb=(s.getAttribute('viewBox')||'0 0 320 198').split(/\s+/).map(Number);
   const scale=r.width/vb[2];
   const texts=[...s.querySelectorAll('text')];
   const sizes=texts.map(t=>{const fs=parseFloat(getComputedStyle(t).fontSize)||12; const bb=t.getBBox(); const rr=t.getBoundingClientRect(); return {txt:t.textContent.trim().slice(0,18), fs:+(fs*scale).toFixed(1), right:Math.round(rr.right), left:Math.round(rr.left), over: Math.round(rr.right - r.right)};});
   const box=r;
   return {w:Math.round(box.width), h:Math.round(box.height), scale:+scale.toFixed(3), n:texts.length,
     minPx: sizes.length?Math.min(...sizes.map(x=>x.fs)):null, worst: sizes.sort((a,b)=>b.over-a.over).slice(0,3), smallest: sizes.sort((a,b)=>a.fs-b.fs)[0]};
 });
 await p.screenshot({path:'/tmp/shots/live150-labels-390.png'});
 console.log(JSON.stringify({badgeWithoutBuildParam:badgeNoParam, before, after},null,1));
 await b.close();})();
