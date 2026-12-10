const p=require('puppeteer-core');const B='http://localhost:3450';
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{
const L=await fetch(B+'/api/assignments/engswap1/lesson?key=k1').then(r=>r.json());
const right={}; (L.blocks||[]).filter(b=>b.type==='question').forEach(b=>{right[b.id]=b.options.findIndex(o=>o.correct);});
for(const b of (L.bank||[])) right[b.id]=b.options.findIndex(o=>o.correct);
const b=await p.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox']});
const A=await b.newPage();await A.setViewport({width:1200,height:950});
const errs=[];A.on('pageerror',e=>errs.push(e.message));
const seen=[];
const grab=async()=>seen.push(await A.evaluate(()=>document.body.innerText));
await A.goto(B+'/a/engswap1?fresh=1',{waitUntil:'domcontentloaded'});await A.waitForSelector('#st');
await A.$eval('#nm',e=>e.value='Strong Solo');await A.click('#st');await sleep(2500);await grab();
async function trySim(){for(const f of A.frames()){try{const ok=await f.evaluate(()=>{const r=document.querySelector('input[type=range]');if(!r)return 0;const mn=Number(r.min||0),mx=Number(r.max||100);r.value=String(mn+(mx-mn)*0.33);r.dispatchEvent(new Event('input',{bubbles:true}));return 1;});if(ok)return true;}catch(e){}}return false;}
const st=()=>A.evaluate(()=>({hid:document.getElementById('qbar').hidden,fin:!!document.getElementById('fin'),bid:(window.S&&S.blocks[S.idx])?S.blocks[S.idx].bid:null,swaps:Object.keys((window.S&&S.swaps)||{})}));
let answered=0;
for(let i=0;i<140;i++){const s=await st();if(s.fin)break;
 if(!s.hid){const k=right[s.bid]!==undefined?right[s.bid]:0;
  await A.evaluate((k)=>{const o=[...document.querySelectorAll('.opt')].filter(x=>x.offsetParent&&!x.disabled);if(o[k])o[k].click();},k);await sleep(150);
  await A.evaluate(()=>{const c=document.getElementById('qbc');if(c&&!c.disabled)c.click();});await sleep(700);await grab();answered++;continue;}
 const c=await A.evaluate(()=>{const n=[...document.querySelectorAll('.nxt button')].filter(x=>x.offsetParent);if(!n.length)return 0;const bt=n[n.length-1];if(bt.disabled)return bt.dataset.sim?'gated':'off';bt.click();return 1;});
 if(c==='gated'){await trySim();await sleep(700);}else await sleep(600);
 await grab();}
const dev=(s)=>/[\u0900-\u097F]/.test(s);
console.log('answers',answered,'pages_with_devanagari',seen.filter(dev).length,'swaps',JSON.stringify((await st()).swaps));
console.log('card',JSON.stringify(await A.evaluate(()=>document.getElementById('fin')?document.getElementById('fin').innerText.split('\n').filter(l=>/First try|finished/.test(l)):[])));
console.log('errors',JSON.stringify(errs));
await A.screenshot({path:'/tmp/shots/swap-lang.png'});
await b.close();})();
