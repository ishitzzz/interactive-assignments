const p=require('puppeteer-core'); const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{ const b=await p.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox']});
 for(const [w,h,tag] of [[390,844,'390'],[1440,900,'1440']]){
  const pg=await b.newPage(); await pg.setViewport({width:w,height:h,deviceScaleFactor:w<500?2:1});
  pg.on('pageerror',e=>console.log('PAGEERR',tag,e.message.slice(0,140)));
  await pg.goto('http://localhost:3450/pv/demo0001?key=gZ15jH8TjfPjIW8hb2xIMPzm',{waitUntil:'networkidle2'}); await sleep(1500);
  await pg.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>/Start the preview/.test(x.textContent)); if(b) b.click();}); await sleep(1200);
  let hit=null;
  for(let i=0;i<10;i++){
    const st=await pg.evaluate(()=>({sim:!!document.querySelector('iframe'), txt:document.body.innerText.replace(/\s+/g,' ').slice(0,80)}));
    if(st.sim){ hit=st; break; }
    const clicked=await pg.evaluate(()=>{const btn=[...document.querySelectorAll('button')].find(b=>/Next card|Finish/.test(b.textContent)); if(btn){btn.click(); return true;} return false;});
    if(!clicked) break; await sleep(800);
  }
  const box=await pg.evaluate(()=>{const f=document.querySelector('iframe'); const n=document.getElementById('simnote'); return {h:f?Math.round(f.getBoundingClientRect().height):null, w:f?Math.round(f.getBoundingClientRect().width):null, noteHidden:n?n.hidden:null, txt:document.body.innerText.replace(/\s+/g,' ').slice(0,110)};});
  console.log(tag, JSON.stringify({found:!!hit, ...box}));
  await pg.screenshot({path:'/tmp/shots/pv150-'+tag+'.png'});
  await pg.close();
 }
 await b.close();})();
