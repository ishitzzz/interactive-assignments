import puppeteer from 'puppeteer-core';
const BASE=process.env.BASE||'http://localhost:3400';
const br=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox'],headless:'new'});
const p=await br.newPage(); await p.setViewport({width:1280,height:900}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
const t0=Date.now(); const sec=()=>Math.round((Date.now()-t0)/1000)+'s';
await p.goto(BASE+'/signup'); const email='teacher'+Date.now()+'@example.com';
await p.type('input[type=email]',email); const ins=await p.$$('input[type=text],input:not([type])'); await ins[0].type('Ms Rao'); await p.type('input[type=password]','correct horse 77');
await Promise.all([p.waitForNavigation(),p.click('button')]); console.log('signup ->',p.url(),sec());
await p.goto(BASE+'/new');
if(process.env.SOURCE) await p.type('#source',process.env.SOURCE); else await p.type('#topic',process.env.TOPIC||'Quadratic equations and their graphs'); await p.type('#level','Class 10'); await p.type('#board','CBSE');
await p.click('#go');
await p.waitForSelector('#out a',{timeout:200000}).catch(()=>{});
console.log('out:',(await p.$eval('#st',e=>e.textContent).catch(()=>''))+' | '+((await p.$eval('#out',e=>e.textContent).catch(()=>'none'))).slice(0,120), sec());
const link=await p.$eval('#out a',a=>a.getAttribute('href')).catch(()=>null); console.log('link',link);
await p.screenshot({path:'/tmp/shots/new-done.png'});
if(link){
  const id=link.split('/').pop();
  const lesson=await (await fetch(`${BASE}/api/assignments/${id}`)).json();
  console.log('blocks',lesson.blocks.map(b=>b.type[0]).join(''), 'title',lesson.title);
  await p.goto(BASE+'/dashboard'); await new Promise(r=>setTimeout(r,800)); await p.screenshot({path:'/tmp/shots/dashboard.png',fullPage:true});
  console.log('dashboard rows',await p.$$eval('a[href^="/t/"]',a=>a.length));
}
console.log('errors',errs.join('|')); await br.close();
