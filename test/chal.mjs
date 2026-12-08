import puppeteer from 'puppeteer-core';
const B=process.env.BASE, AID=process.env.AID; const sl=ms=>new Promise(r=>setTimeout(r,ms));
const br=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox'],headless:'new'});
const mk=async()=>{const p=await (await br.createBrowserContext()).newPage(); await p.setViewport({width:1000,height:900}); p.errs=[]; p.on('pageerror',e=>p.errs.push(e.message)); return p;};
const j=await (await fetch(`${B}/api/assignments/${AID}/challenge`,{method:'POST',body:JSON.stringify({minutes:3,name:'Teacher'})})).json(); console.log('challenge',j);
const play=async(name,wrongFirst)=>{ const p=await mk(); await p.goto(`${B}/a/${AID}?c=${j.code}`); await p.waitForSelector('#nm'); await p.type('#nm',name); await p.click('#st'); await p.waitForSelector('#flow .card');
  for(let i=0;i<10;i++){ if(await p.$('#fin'))break; if(await p.$('#flow > section:last-child .opt')){ const done=await p.evaluate(()=>!!document.querySelector('#flow > section:last-child .opt.right')); if(!done){ for(let k=0;k<4;k++){ if(await p.evaluate(()=>!!document.querySelector('#flow > section:last-child .opt.right')))break; await p.evaluate((w)=>{const o=[...document.querySelectorAll('#flow > section:last-child .opt')].filter(x=>!x.disabled); if(o.length)o[w&&o.length>1?o.length-1:0].click();},wrongFirst&&k===0); await sl(500);} } }
    if(await p.$('.nxt button:not(:disabled)')){ await p.click('.nxt button'); await sl(450);} else await sl(300); }
  return p; };
const a=await play('Asha',false); const b=await play('Ben',true);
await sl(4500);
console.log(JSON.stringify((await (await fetch(`${B}/api/challenge/${j.code}`)).json()).rows));
await a.screenshot({path:'/tmp/shots/chal-a.png'});
console.log('errs',[...a.errs,...b.errs].join('|')); await br.close();
