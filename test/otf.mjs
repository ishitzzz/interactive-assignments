import puppeteer from 'puppeteer-core';
const B=process.env.BASE, AID=process.env.AID; const sl=ms=>new Promise(r=>setTimeout(r,ms));
const br=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox'],headless:'new'});
const p=await (await br.createBrowserContext()).newPage(); await p.setViewport({width:1000,height:1000}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.goto(`${B}/a/${AID}`); await p.waitForSelector('#nm'); await p.type('#nm','Otf'); await p.click('#st'); await p.waitForSelector('#flow .card');
for(let i=0;i<8&&!(await p.$('.opt'));i++){ await p.waitForSelector('.nxt button:not(:disabled)'); await p.click('.nxt button'); await sl(500); }
const t0=Date.now();
// click options until a wrong one shows remedial
for(let k=0;k<4&&!(await p.$('.remedial'));k++){ await p.evaluate(()=>{const o=[...document.querySelectorAll('#flow > section:last-child .opt')].filter(x=>!x.disabled); if(o.length)o[o.length-1].click();}); await sl(600); }
console.log('remedial',!!(await p.$('.remedial'))); await sl(1500); for(let k=0;k<4&&!(await p.$('#flow > section:last-child .opt.right'));k++){ await p.evaluate(()=>{const o=[...document.querySelectorAll('#flow > section:last-child .opt')].filter(x=>!x.disabled); if(o.length)o[0].click();}); await sl(600);} await p.waitForSelector('.nxt button:not(:disabled)'); await p.click('.nxt button'); await sl(800);
await sl(4000); console.log(await p.evaluate(()=>JSON.stringify({n:document.querySelectorAll('.reteach').length,dom:document.querySelector('.reteach')?.innerHTML.slice(-300)}))); await p.waitForFunction(()=>document.querySelector('.reteach .otf canvas, .reteach .otf .vz'),{timeout:20000}).then(()=>console.log('viz appeared after',Math.round((Date.now()-t0)/1000)+'s')).catch(()=>console.log('no viz'));
console.log(await p.evaluate(()=>document.querySelector('.reteach .otf')?.innerText.slice(0,200)));
await p.evaluate(()=>document.querySelector('.reteach')?.scrollIntoView()); await sl(300); await p.screenshot({path:'/tmp/shots/otf.png'});
console.log('errs',errs.join('|')); await br.close();
