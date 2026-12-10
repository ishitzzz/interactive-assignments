const p=require('puppeteer-core'); const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{ const b=await p.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox']});
 const pg=await b.newPage(); await pg.setViewport({width:390,height:844,deviceScaleFactor:2});
 pg.on('pageerror',e=>console.log('PAGEERR',e.message.slice(0,120)));
 await pg.goto('http://localhost:3450/a/genhi001',{waitUntil:'networkidle2'});
 await pg.waitForSelector('#nm',{timeout:20000}); await pg.type('#nm','Ravi'); await pg.click('#st'); await sleep(2500);
 const words={};
 for(let i=0;i<10;i++){
   const t=await pg.evaluate(()=>{const g=document.getElementById('app')||document.body;return g.innerText;});
   (t.match(/[A-Za-z][A-Za-z'-]{2,}/g)||[]).forEach(w=>{ if(!['AssignLoop','y','x','r','r2','ok','vs','v','m','s','g','cm','kg'].includes(w)) words[w]=(words[w]||0)+1; });
   if(i===0){ console.log('rail:',await pg.evaluate(()=>[...document.querySelectorAll('#rail span')].map(e=>e.textContent).join('|')));
     console.log('footer:',await pg.evaluate(()=>[document.getElementById('qbn').textContent, document.getElementById('qbs').textContent, document.getElementById('qbc').textContent].join(' | '))); }
   await pg.evaluate(()=>{ const sk=[...document.querySelectorAll('#app button')].find(b=>/Skip|छोड़/.test(b.textContent)); if(sk){sk.click();return;} const o=document.querySelector('#app .opt, #app button.opt'); if(o) o.click(); });
   await sleep(900);
   await pg.evaluate(()=>{const b=[...document.querySelectorAll('#app button')].find(b=>/Check|जाँच|Continue|आगे/.test(b.textContent)); if(b)b.click();});
   await sleep(1000);
 }
 console.log('LATIN:',JSON.stringify(words));
 await b.close();})();
