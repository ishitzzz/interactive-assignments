const p=require('puppeteer-core');
const ALLOW=new Set(['AssignLoop','y','x','r','r2','ok','no','vs','v','m','s','g','N','L','cm','kg']);
(async()=>{
 const b=await p.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 for(const id of ['genhi001','vizhi001']){
  const pg=await b.newPage(); await pg.setViewport({width:390,height:844,deviceScaleFactor:2});
  pg.on('pageerror',e=>console.log('PAGEERR',e.message.slice(0,140)));
  await pg.goto('http://localhost:3450/a/'+id,{waitUntil:'networkidle2'});
  await pg.waitForSelector('#nm',{timeout:20000});
  await pg.type('#nm','Ravi'); await pg.click('#st');
  await new Promise(r=>setTimeout(r,2500));
  const words={};
  for(let step=0; step<7; step++){
   const t=await pg.evaluate(()=>{const g=document.getElementById('app')||document.body;return g.innerText;});
   (t.match(/[A-Za-z][A-Za-z'-]{1,}/g)||[]).forEach(w=>{ if(!ALLOW.has(w)) words[w]=(words[w]||0)+1; });
   if(step===0) console.log(id,'first:',t.replace(/\n+/g,' | ').slice(0,220));
   await pg.evaluate(()=>{
     const opt=document.querySelector('#app .opt, #app [data-opt], #app .options button');
     if(opt){opt.click();return;}
     const sk=[...document.querySelectorAll('#app button')].find(b=>/Skip|छोड़/.test(b.textContent)); if(sk) sk.click();
   });
   await new Promise(r=>setTimeout(r,900));
   await pg.evaluate(()=>{const b=[...document.querySelectorAll('#app button')].find(b=>/Check|जाँच|Continue|आगे/.test(b.textContent)); if(b) b.click();});
   await new Promise(r=>setTimeout(r,1100));
  }
  console.log(id,'LATIN WORDS:',JSON.stringify(words));
  await pg.screenshot({path:'/tmp/shots/leak-'+id+'-390.png'});
  await pg.close();
 }
 await b.close();
})();
