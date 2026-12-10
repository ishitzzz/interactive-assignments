const p=require('puppeteer-core');const B='http://localhost:3450';
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{
const b=await p.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox']});
const A=await b.newPage();await A.setViewport({width:1200,height:950});
const errs=[];A.on('pageerror',e=>errs.push(e.message));
const seen=[];
const grab=async()=>{const t=await A.evaluate(()=>document.body.innerText);seen.push(t);};
await A.goto(B+'/a/engwalk1?fresh=1',{waitUntil:'domcontentloaded'});await A.waitForSelector('#st');
await A.$eval('#nm',e=>e.value='English Walk');await A.click('#st');await sleep(3000);await grab();
async function trySim(){for(const f of A.frames()){try{const ok=await f.evaluate(()=>{const r=document.querySelector('input[type=range]');if(!r)return 0;const mn=Number(r.min||0),mx=Number(r.max||100);r.value=String(mn+(mx-mn)*0.31);r.dispatchEvent(new Event('input',{bubbles:true}));r.dispatchEvent(new Event('change',{bubbles:true}));return 1;});if(ok)return true;}catch(e){}}return false;}
const st=()=>A.evaluate(()=>({hid:document.getElementById('qbar').hidden,fin:!!document.getElementById('fin'),bid:(window.S&&S.blocks[S.idx])?S.blocks[S.idx].bid:null}));
let answered=0;
for(let i=0;i<120;i++){const s=await st();if(s.fin)break;
 if(!s.hid){await A.evaluate(()=>{const o=[...document.querySelectorAll('.opt')].filter(x=>x.offsetParent&&!x.disabled);if(o[0])o[0].click();});await sleep(150);await grab();
   await A.evaluate(()=>{const c=document.getElementById('qbc');if(c&&!c.disabled)c.click();});await sleep(800);await grab();answered++;continue;}
 const c=await A.evaluate(()=>{const n=[...document.querySelectorAll('.nxt button')].filter(x=>x.offsetParent);if(!n.length)return 0;const bt=n[n.length-1];if(bt.disabled)return bt.dataset.sim?'gated':'off';bt.click();return 1;});
 if(c==='gated'){await trySim();await sleep(800);}else await sleep(700);
 await grab();}
const dev=(s)=>/[\u0900-\u097F]/.test(s);
const bad=seen.filter(dev);
console.log('steps',seen.length,'questions_answered',answered,'pages_with_devanagari',bad.length);
if(bad.length)console.log('SAMPLE',bad[0].slice(0,200));
console.log('has_any_devanagari',dev(seen.join('\n')));
console.log('card',JSON.stringify(await A.evaluate(()=>document.getElementById('fin')?document.getElementById('fin').innerText.split('\n').filter(l=>/First try|finished/.test(l)):[])));
await A.screenshot({path:'/tmp/shots/engwalk-finish.png'});
console.log('errors',JSON.stringify(errs));
await b.close();})();
