import puppeteer from 'puppeteer-core';
const BASE='http://localhost:3400', AID=process.env.AID, KEY='k'+AID;
const br=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox'],headless:'new'});
const p=await br.newPage(); await p.setViewport({width:1100,height:900}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.goto(`${BASE}/t/${AID}?key=${KEY}`); await p.waitForSelector('table'); await new Promise(r=>setTimeout(r,500));
const txt=await p.evaluate(()=>document.body.innerText);
console.log(txt.slice(0,900)); console.log('errors',errs.length);
await p.screenshot({path:'/tmp/shots/teacher.png',fullPage:true}); await br.close();
