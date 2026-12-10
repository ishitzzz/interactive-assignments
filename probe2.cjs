const puppeteer = require('puppeteer-core'); const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{ const NAME=process.argv[2]||'Probe147b'; const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox']}); const p=await b.newPage();
 await p.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
 await p.goto('http://127.0.0.1:3450/a/vizhi001',{waitUntil:'domcontentloaded'}); await sleep(1500);
 await p.evaluate((n)=>{const x=document.querySelector('#nm'); x.value=n; x.dispatchEvent(new Event('input',{bubbles:true})); document.querySelector('#st').click();},NAME);
 await sleep(3000);
 const press=(w)=>p.evaluate((ws)=>{const btn=[...document.querySelectorAll('button')].find(x=>ws.some(y=>x.innerText.trim().startsWith(y))); if(!btn) return false; btn.click(); return true;},w);
 const pick=(i)=>p.evaluate((n)=>{const os=[...document.querySelectorAll('button.opt')]; if(!os[n]) return false; os[n].click(); return true;},i);
 for(let i=0;i<10;i++){ if(await p.$('button.opt')) break; await p.evaluate(()=>{const c=document.querySelector('.nxt button'); if(c) c.click();}); await sleep(1600);}
 await pick(0); await sleep(400); await press(['Check']); await sleep(1500); await press(['Pick another']); await sleep(700); await pick(3); await sleep(400); await press(['Check']); await sleep(600);
 const rid=await p.evaluate(()=>{ const k=Object.keys(localStorage).find(x=>x.startsWith('ia-tok-')); return k? k.split('-')[2] : ''; });
 const tok=await p.evaluate((r)=>{ const k=Object.keys(localStorage).find(x=>x.startsWith('ia-tok-'+r+'-')); return k? localStorage.getItem(k) : ''; },rid);
 const t0=Date.now(); const rows=[];
 for(let i=0;i<80;i++){
   const c=await p.evaluate(()=>{ const card=[...document.querySelectorAll('#flow .card')].pop(); const rb=card?card.querySelector('.rbody'):null; const svg=card?card.querySelector('svg'):null; const btn=document.querySelector('.nxt button'); const nh=document.querySelector('.nxt .nh');
     return { svg: !!svg, bodyLen: rb? rb.innerText.replace(/\s+/g,' ').length : -1, dis: btn? btn.disabled : null, note: nh? 1 : 0 }; });
   const s=await p.evaluate(async(r,t)=>{ try{ const res=await fetch('/api/room/'+r+'/state',{headers:{'x-ia-token':t}}); const j=await res.json(); const bl=(j.blocks||[]).find(x=>String(x.bid).startsWith('rt:')); return bl? { pending: !!bl.pending, viz: !!bl.viz, shortLen: (bl.short||'').length, bodyLen: (bl.body||'').length } : null; }catch(e){ return {err:String(e).slice(0,60)}; } },rid,tok);
   rows.push({ t: Date.now()-t0, ...c, srv: s });
   if(c.svg && c.dis===false && !c.note) break;
   await sleep(400); }
 const firstSvg=rows.find(r=>r.svg), firstEnabled=rows.find(r=>r.dis===false), last=rows[rows.length-1];
 await p.screenshot({path:'/tmp/shots/rt147-enabled.png'});
 console.log(JSON.stringify({ rid, firstSvg, firstEnabled, last, samples: rows.length, timeline: rows.filter((r,i)=>i%2===0).map(r=>[r.t, r.svg?1:0, r.bodyLen, r.dis?1:0, r.note, r.srv&&r.srv.pending?1:0, r.srv&&r.srv.viz?1:0, r.srv?r.srv.shortLen:'']) }));
 await b.close();})();
