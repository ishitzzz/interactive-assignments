const p=require('puppeteer-core');const B='https://ia-demo-host.onrender.com';
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{
const key=process.argv[2];
const L=await fetch(B+'/api/assignments/demo0001/lesson?key='+process.argv[2]).then(r=>r.json());
const right={}; L.blocks.filter(b=>b.type==='question').forEach(b=>{ right[b.id]=b.options.findIndex(o=>o.correct); });
console.log('right',JSON.stringify(right));
const b=await p.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox']});
const A=await b.newPage();await A.setViewport({width:1200,height:950});
const errs=[];A.on('pageerror',e=>errs.push(e.message));
await A.goto(B+'/a/demo0001?fresh=1',{waitUntil:'domcontentloaded'});await A.waitForSelector('#st');
await A.$eval('#nm',e=>e.value='Perfect');await A.click('#st');await sleep(3000);
async function trySim(){for(const f of A.frames()){try{const ok=await f.evaluate(()=>{const r=document.querySelector('input[type=range]');if(!r)return 0;const mn=Number(r.min||0),mx=Number(r.max||100);r.value=String(mn+(mx-mn)*0.27);r.dispatchEvent(new Event('input',{bubbles:true}));r.dispatchEvent(new Event('change',{bubbles:true}));return 1;});if(ok)return true;}catch(e){}}return false;}
const st=()=>A.evaluate(()=>({hid:document.getElementById('qbar').hidden,fin:!!document.getElementById('fin'),bid:(window.S&&S.blocks[S.idx])?S.blocks[S.idx].bid:null}));
for(let i=0;i<90;i++){const s=await st();if(s.fin)break;
 if(!s.hid){const k=right[s.bid]!==undefined?right[s.bid]:0;
   await A.evaluate((k)=>{const o=[...document.querySelectorAll('.opt')].filter(x=>x.offsetParent&&!x.disabled);if(o[k])o[k].click();},k);await sleep(200);
   await A.evaluate(()=>{const c=document.getElementById('qbc');if(c&&!c.disabled)c.click();});await sleep(900);continue;}
 const c=await A.evaluate(()=>{const n=[...document.querySelectorAll('.nxt button')].filter(x=>x.offsetParent);if(!n.length)return 0;const bt=n[n.length-1];if(bt.disabled)return bt.dataset.sim?'gated':'off';bt.click();return 1;});
 if(c==='gated'){await trySim();await sleep(800);}else await sleep(800);}
const card=await A.evaluate(()=>document.getElementById('fin').innerText.split('\n').filter(l=>/First try|Skipped|finished/.test(l)));
console.log('CARD',JSON.stringify(card));
await A.screenshot({path:'/tmp/shots/live-swap-card.png'});
const r=await fetch(B+'/api/assignments/demo0001/results?key='+key).then(x=>x.json());
console.log('CONCEPTS',JSON.stringify(r.concept_stats.map(c=>[c.name,c.avg,c.answered,c.total])));
for(const s of r.students) console.log('ROW',s.name,s.questions.map(q=>q.status+(q.swapped?'(swap)':'')).join(','),'mastery',JSON.stringify(s.concepts.map(c=>[c.mastery,c.answered,c.total])));
console.log('QAGG',r.questions.map(q=>`${q.id}:${q.first_try}/${q.answered}`).join(' '));
const g=await b.newPage();await g.setViewport({width:1200,height:1000});
await g.goto(B+'/t/demo0001?key='+key,{waitUntil:'domcontentloaded'});await sleep(3000);
const txt=await g.evaluate(()=>document.body.innerText.split('\n').filter(l=>/not asked|answered on this topic|not started/.test(l)));
console.log('TEACHER',JSON.stringify(txt.slice(0,8)));
await g.screenshot({path:'/tmp/shots/live-swap-teacher.png'});
console.log('errors',JSON.stringify(errs));
await b.close();})();
