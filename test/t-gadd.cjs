const p=require('puppeteer-core');const B='http://localhost:3450';
(async()=>{const sd=await (await fetch(B+'/api/dev/seed',{method:'POST'})).json();const A=sd.id,K=sd.key;
await fetch(B+'/api/assignments/'+A+'/collab',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({key:K,enabled:true})});const b=await p.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox']});const g=await b.newPage();await g.setViewport({width:1280,height:900});
await g.goto(`${B}/g/${A}?key=${K}`,{waitUntil:'domcontentloaded'});await new Promise(r=>setTimeout(r,800));
await g.type('#nn','Veera');await g.click('#nb');await new Promise(r=>setTimeout(r,1200));
const t=await g.evaluate(()=>document.body.innerText);console.log(/Veera/.test(t),/hasn't opened the lesson yet/.test(t)||/was added to the list/.test(t));
await g.click('.rmn');await new Promise(r=>setTimeout(r,1000));const t2=await g.evaluate(()=>document.body.innerText);console.log('removed',!/Veera/.test(t2));const sm=await g.evaluate(()=>[...document.querySelectorAll('button')].filter(b=>b.getBoundingClientRect().height<30).length);console.log('small',sm);await g.screenshot({path:'/tmp/shots/add.png'});await b.close();})();
