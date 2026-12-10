const p=require('puppeteer-core');
(async()=>{
 const b=await p.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const pg=await b.newPage(); await pg.setViewport({width:390,height:844});
 await pg.goto('http://localhost:3450/a/genhi001',{waitUntil:'networkidle2'});
 await pg.waitForSelector('#nm'); await pg.type('#nm','Ravi'); await pg.click('#st');
 await new Promise(r=>setTimeout(r,2000));
 for(let i=0;i<4;i++){
  const out=await pg.evaluate(()=>[...document.querySelectorAll('#app *')].filter(e=>e.children.length===0&&e.textContent.trim()==='Continue').map(e=>e.tagName+'.'+e.className+' <'+(e.closest('[class]')?.className||'')+'>'));
  console.log('step',i,JSON.stringify(out));
  await pg.evaluate(()=>{const nx=[...document.querySelectorAll('#app button')].find(b=>/Continue|आगे/.test(b.textContent)); if(nx)nx.click();});
  await new Promise(r=>setTimeout(r,1200));
 }
 await b.close();
})();
