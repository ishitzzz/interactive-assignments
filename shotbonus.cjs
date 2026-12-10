const p=require('puppeteer-core');
(async()=>{
const b=await p.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox']});
const g=await b.newPage();await g.setViewport({width:1200,height:1000});
await g.goto('http://localhost:3450/t/demo0001?key='+process.argv[2],{waitUntil:'domcontentloaded'});
await new Promise(r=>setTimeout(r,3500));
const n=await g.evaluate(()=>{const el=[...document.querySelectorAll('b')].find(x=>/bonus question instead/.test(x.parentElement.textContent));if(!el)return 'missing';el.scrollIntoView({block:'center'});return 'ok';});
await new Promise(r=>setTimeout(r,1200));
await g.screenshot({path:'/tmp/shots/bonus-pair.png'});
console.log('scroll',n);
await b.close();})();
