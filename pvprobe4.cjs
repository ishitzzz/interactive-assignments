const p=require('puppeteer-core'); const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{ const b=await p.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox']});
 const pg=await b.newPage(); await pg.setViewport({width:390,height:844,deviceScaleFactor:2});
 pg.on('pageerror',e=>console.log('PAGEERR',e.message.slice(0,200)));
 await pg.goto('http://localhost:3450/pv/demo0001?key=gZ15jH8TjfPjIW8hb2xIMPzm',{waitUntil:'networkidle2'}); await sleep(2000);
 console.log('TEXT:', (await pg.evaluate(()=>document.body.innerText)).replace(/\s+/g,' ').slice(0,400));
 console.log('BUTTONS:', JSON.stringify(await pg.evaluate(()=>[...document.querySelectorAll('button')].map(b=>b.textContent.trim().slice(0,20)))));
 console.log('HTMLHEAD:', (await pg.evaluate(()=>document.body.innerHTML)).slice(0,300));
 await b.close();})();
