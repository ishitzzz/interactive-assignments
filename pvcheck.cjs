const p=require('puppeteer-core'); const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{ const b=await p.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox']});
 for(const [w,h,tag] of [[390,844,'390'],[1440,900,'1440']]){
  const pg=await b.newPage(); await pg.setViewport({width:w,height:h,deviceScaleFactor:w<500?2:1});
  pg.on('pageerror',e=>console.log('PAGEERR',tag,e.message.slice(0,120)));
  await pg.goto('http://localhost:3450/pv/demo0001?key=gZ15jH8TjfPjIW8hb2xIMPzm',{waitUntil:'networkidle2'});
  await sleep(1500);
  let found=null;
  for(let i=0;i<10;i++){
    const t=await pg.evaluate(()=>({card:(document.querySelector('.card')||{}).innerText||'', sim:!!document.querySelector('iframe.pvsim')}));
    if(t.sim){ found=t; break; }
    const nx=await pg.evaluate(()=>{const b=document.getElementById('nx'); if(b){b.click(); return true;} return false;});
    if(!nx) break; await sleep(700);
  }
  const box=await pg.evaluate(()=>{const f=document.querySelector('iframe.pvsim'); const n=document.getElementById('simnote'); return {h:f?Math.round(f.getBoundingClientRect().height):null, note:n?!n.hidden:null, text:(document.querySelector('.card')||{}).innerText?.slice(0,120)};});
  console.log(tag, JSON.stringify(box));
  await pg.screenshot({path:'/tmp/shots/pv150-'+tag+'.png', fullPage:false});
  await pg.close();
 }
 await b.close();})();
