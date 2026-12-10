const p=require('puppeteer-core');
(async()=>{
 const b=await p.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 for(const id of ['genhi001','demo0001']){
  const pg=await b.newPage(); await pg.setViewport({width:390,height:844,deviceScaleFactor:2});
  await pg.goto('http://localhost:3450/a/'+id,{waitUntil:'domcontentloaded'});
  await pg.waitForSelector('#st',{timeout:20000}).catch(()=>{});
  await new Promise(r=>setTimeout(r,1200));
  const t=await pg.evaluate(()=>{const g=document.getElementById('gate');return g?g.innerText.replace(/\n+/g,' | '):'NO GATE';});
  console.log(id,'::',t.slice(0,240));
  await pg.screenshot({path:'/tmp/shots/gate-'+id+'-390.png'});
  await pg.close();
 }
 await b.close();
})();
