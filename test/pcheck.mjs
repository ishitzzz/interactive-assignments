import puppeteer from 'puppeteer-core';
const B=process.env.BASE, AID=process.env.AID; const sl=ms=>new Promise(r=>setTimeout(r,ms));
const br=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox'],headless:'new'});
const mk=async()=>{const p=await (await br.createBrowserContext()).newPage(); await p.setViewport({width:1000,height:1000}); p.errs=[]; p.on('pageerror',e=>p.errs.push(e.message)); return p;};
const A=await mk(), Bp=await mk();
await A.goto(`${B}/a/${AID}`); await A.waitForSelector('#nm'); await A.type('#nm','Asha'); await A.click('#st'); await A.waitForFunction(()=>location.search.includes('r=')&&document.querySelector('#flow .card'));
const rid=new URL(A.url()).searchParams.get('r');
await Bp.goto(`${B}/a/${AID}?r=${rid}`); await Bp.waitForSelector('#nm'); await Bp.type('#nm','Ben'); await Bp.click('#st'); await Bp.waitForFunction(()=>document.querySelector('#flow .card'));
for(let i=0;i<8&&!(await A.$('.opt'));i++){ await A.waitForSelector('.nxt button:not(:disabled)'); await A.click('.nxt button'); await sl(500); }
await A.waitForSelector('.opt');
for(let k=0;k<4;k++){ const done=await A.evaluate(()=>!!document.querySelector('.opt.right')); if(done)break; await A.evaluate((k)=>{const o=[...document.querySelectorAll('.opt')].filter(x=>!x.disabled); if(o[0])o[0].click();}); await sl(500); }
await sl(1200);
console.log('B pcheck visible:', await Bp.evaluate(()=>!!document.querySelector('#pcbox .pc .opt')));
await Bp.screenshot({path:'/tmp/shots/pc-b.png'});
await Bp.evaluate(()=>document.querySelector('#pcbox .opt').click()); await sl(1200);
console.log('B feedback:', await Bp.evaluate(()=>document.querySelector('#pcbox')?.innerText.slice(0,160)));
await Bp.screenshot({path:'/tmp/shots/pc-b2.png'});
await A.screenshot({path:'/tmp/shots/pc-a.png'});
console.log('mast A:', await A.evaluate(()=>[...document.querySelectorAll('.cm')].map(x=>x.innerText.replace(/\n/g,' ')).join(' | ')));
console.log('errs',[...A.errs,...Bp.errs].join('|')); await br.close();
