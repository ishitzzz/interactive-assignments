const p=require('puppeteer-core');
const ALLOW=new Set(['AssignLoop','y','x','r','r2','ok','no','vs','v','m','s','g','N','L','cm','kg','I']);
(async()=>{
 const b=await p.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const id='genhi001';
 const pg=await b.newPage(); await pg.setViewport({width:390,height:844,deviceScaleFactor:2});
 pg.on('pageerror',e=>console.log('PAGEERR',e.message.slice(0,140)));
 await pg.goto('http://localhost:3450/a/'+id,{waitUntil:'networkidle2'});
 await pg.waitForSelector('#nm',{timeout:20000});
 await pg.type('#nm','Ravi'); await pg.click('#st');
 await new Promise(r=>setTimeout(r,2500));
 const words={};
 for(let step=0; step<14; step++){
  const t=await pg.evaluate(()=>{const g=document.getElementById('app')||document.body;return g.innerText;});
  (t.match(/[A-Za-z][A-Za-z'-]{2,}/g)||[]).forEach(w=>{ if(!ALLOW.has(w)) words[w]=(words[w]||0)+1; });
  const did=await pg.evaluate(()=>{
    const sk=[...document.querySelectorAll('#app button')].find(b=>/Skip|छोड़/.test(b.textContent)); if(sk){sk.click();return 'skip';}
    const opt=document.querySelector('#app .opt, #app [data-opt], #app .options button'); if(opt){opt.click();return 'opt';}
    const nx=[...document.querySelectorAll('#app button')].find(b=>/आगे|Continue|Check|जाँच/.test(b.textContent)); if(nx){nx.click();return 'nxt:'+nx.textContent.trim();}
    return 'none';
  });
  await new Promise(r=>setTimeout(r,1300));
  if(step%3===0) console.log('step',step,did,'|',t.replace(/\n+/g,' | ').slice(0,120));
 }
 console.log('LATIN WORDS:',JSON.stringify(words));
 await pg.screenshot({path:'/tmp/shots/leak-hi-end-390.png'});
 await b.close();
})();
