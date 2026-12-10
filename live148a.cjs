const p=require('puppeteer-core');
(async()=>{
 const b=await p.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const pg=await b.newPage(); await pg.setViewport({width:390,height:844,deviceScaleFactor:2});
 pg.on('pageerror',e=>console.log('PAGEERR',e.message.slice(0,140)));
 await pg.goto('https://ia-demo-host.onrender.com/a/217d629a?build=1',{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,2500));
 const out=await pg.evaluate(()=>{
   const bd=document.querySelector('.ia-build');
   const g=document.getElementById('gate');
   const meta=document.querySelector('meta[name="ia-build"]');
   return {badge:bd?bd.textContent:'NO BADGE', badgeBox:bd?JSON.stringify(bd.getBoundingClientRect()):'',
     meta:meta?JSON.stringify({...meta.dataset}):'NO META',
     gate:g?g.innerText.replace(/\n+/g,' | ').slice(0,300):'NO GATE'};
 });
 console.log('BADGE:',out.badge);
 console.log('META:',out.meta);
 console.log('GATE:',out.gate);
 await pg.screenshot({path:'/tmp/shots/live148-badge-390.png'});
 const latin=await pg.evaluate(()=>{const t=(document.getElementById('gate')||document.body).innerText;return (t.match(/[A-Za-z][A-Za-z'-]{2,}/g)||[]);});
 console.log('GATE LATIN:',JSON.stringify(latin));
 await b.close();
})();
