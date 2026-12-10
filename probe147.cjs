const puppeteer = require('puppeteer-core'); const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{ const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox']}); const p=await b.newPage();
 await p.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
 await p.goto('http://127.0.0.1:3450/a/vizhi001',{waitUntil:'domcontentloaded'}); await sleep(1500);
 await p.evaluate((n)=>{const x=document.querySelector('#nm'); x.value=n; x.dispatchEvent(new Event('input',{bubbles:true})); document.querySelector('#st').click();},process.argv[2]||'Probe147');
 await sleep(3000);
 const press=(w)=>p.evaluate((ws)=>{const btn=[...document.querySelectorAll('button')].find(x=>ws.some(y=>x.innerText.trim().startsWith(y))); if(!btn) return false; btn.click(); return true;},w);
 const pick=(i)=>p.evaluate((n)=>{const os=[...document.querySelectorAll('button.opt')]; if(!os[n]) return false; os[n].click(); return true;},i);
 for(let i=0;i<10;i++){ if(await p.$('button.opt')) break; await p.evaluate(()=>{const c=document.querySelector('.nxt button'); if(c) c.click();}); await sleep(1600);}
 await pick(0); await sleep(400); await press(['Check']); await sleep(1500); await press(['Pick another']); await sleep(700); await pick(3); await sleep(400); await press(['Check']); await sleep(800);
 const t0=Date.now(); const rows=[];
 for(let i=0;i<70;i++){ const m=await p.evaluate(()=>{ const card=[...document.querySelectorAll('#flow .card')].pop(); const rb=card?card.querySelector('.rbody'):null; const svg=card?card.querySelector('svg'):null; const btn=document.querySelector('.nxt button'); const nh=document.querySelector('.nxt .nh');
   return { svg: !!svg, bodyLen: rb? rb.innerText.replace(/\s+/g,' ').length : -1, dis: btn? btn.disabled : null, note: nh? nh.innerText.trim() : '' }; });
   rows.push({ t: Date.now()-t0, ...m });
   if(m.svg && m.dis===false && !m.note) break;
   await sleep(400); }
 const firstSvg=rows.find(r=>r.svg); const firstShort=rows.find(r=>r.bodyLen>0&&r.bodyLen<450); const firstEnabled=rows.find(r=>r.dis===false);
 console.log(JSON.stringify({ firstSvg, firstShort, firstEnabled, last: rows[rows.length-1], samples: rows.length, timeline: rows.filter((r,i)=>i%3===0).map(r=>[r.t,r.svg?1:0,r.bodyLen,r.dis?1:0,r.note?'note':'']) }));
 await p.screenshot({path:'/tmp/shots/rt147-enabled.png'});
 await b.close();})();
