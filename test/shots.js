import puppeteer from 'puppeteer-core';
const BASE='http://localhost:3400';
const br=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox'],headless:'new'});
for (const [w,h,n] of [[1280,900,'d'],[390,800,'m']]) {
  const c=await br.createBrowserContext(); const p=await c.newPage(); await p.setViewport({width:w,height:h}); const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>m.type()==='error'&&errs.push(m.text()));
  await p.goto(BASE+'/'); await p.screenshot({path:`/tmp/shots/${n}-landing.png`,fullPage:true});
  await p.goto(BASE+'/signup'); await p.screenshot({path:`/tmp/shots/${n}-signup.png`});
  await p.type('input[type=email],#email','t'+Date.now()+'@x.com'); const inputs=await p.$$('input'); console.log(n,'inputs',inputs.length);
  console.log(n,'errors',errs.join('|'));
}
await br.close();
