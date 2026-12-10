const p=require('puppeteer-core');
(async()=>{
 const b=await p.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const pg=await b.newPage(); await pg.setViewport({width:390,height:844});
 pg.on('pageerror',e=>console.log('PAGEERR',e.message.slice(0,140)));
 await pg.goto('http://localhost:3450/a/genhi001?build=1',{waitUntil:'networkidle2'});
 await new Promise(r=>setTimeout(r,1500));
 const t=await pg.evaluate(()=>{const e=document.querySelector('.ia-build');return e?e.textContent+' @'+JSON.stringify(e.getBoundingClientRect()):'NO BADGE';});
 console.log('BADGE ::',t);
 await pg.screenshot({path:'/tmp/shots/badge-390.png'});
 await b.close();
})();
