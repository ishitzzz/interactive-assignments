import puppeteer from '/home/sandbox/ia/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';
const AID=process.argv[2], B='http://localhost:3402';
const br=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox'],headless:'new'});
const p=await br.newPage(); await p.setViewport({width:390,height:800,isMobile:true,hasTouch:true}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
for (const [n,u] of [['t',`/t/${AID}?key=k${AID}`],['e',`/e/${AID}?key=k${AID}`],['login','/login'],['land','/']]) { await p.goto(B+u); await new Promise(r=>setTimeout(r,900)); const ov=await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2); console.log(n,'overflowX',ov); await p.screenshot({path:`/tmp/shots/m-${n}.png`,fullPage:true}); }
console.log('errs',errs.join('|')); await br.close();
