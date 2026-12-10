const p=require('puppeteer-core');
(async()=>{
 const b=await p.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const pg=await b.newPage(); await pg.setViewport({width:390,height:844,deviceScaleFactor:2});
 pg.on('console',m=>console.log('CONSOLE',m.type(),m.text().slice(0,160)));
 pg.on('pageerror',e=>console.log('PAGEERR',e.message.slice(0,200)));
 pg.on('response',r=>{if(r.url().includes('/api/'))console.log('RESP',r.status(),r.url().slice(0,90));});
 await pg.goto('http://localhost:3450/a/genhi001',{waitUntil:'networkidle2'});
 await new Promise(r=>setTimeout(r,2500));
 const t=await pg.evaluate(()=>{const g=document.getElementById('gate');return g?g.innerText.replace(/\n+/g,' | '):'NO GATE';});
 console.log('GATE ::',t.slice(0,300));
 await pg.screenshot({path:'/tmp/shots/gate-hi-390.png'});
 await b.close();
})();
