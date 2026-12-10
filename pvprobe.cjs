const p=require('puppeteer-core'); const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{ const b=await p.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox']});
 const pg=await b.newPage(); await pg.setViewport({width:390,height:844,deviceScaleFactor:2});
 pg.on('pageerror',e=>console.log('PAGEERR',e.message.slice(0,160)));
 await pg.goto('http://localhost:3450/pv/demo0001?key=gZ15jH8TjfPjIW8hb2xIMPzm',{waitUntil:'networkidle2'}); await sleep(1200);
 for(let i=0;i<10;i++){
   const st=await pg.evaluate(()=>({tag:(document.querySelector('.tag')||{}).textContent||'', iframe:!!document.querySelector('iframe'), next:!!document.getElementById('nx')}));
   console.log(i, JSON.stringify(st));
   if(st.iframe) break;
   await pg.evaluate(()=>{const b=document.getElementById('nx'); if(b) b.click();});
   await sleep(800);
 }
 const box=await pg.evaluate(()=>{const f=document.querySelector('iframe.pvsim'); const n=document.getElementById('simnote'); return {h:f?Math.round(f.getBoundingClientRect().height):null, noteHidden:n?n.hidden:null};});
 console.log('sim box', JSON.stringify(box));
 await pg.screenshot({path:'/tmp/shots/pv150-sim-390.png'});
 await b.close();})();
