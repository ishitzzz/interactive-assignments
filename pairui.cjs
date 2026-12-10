const p=require('puppeteer-core');const B='http://localhost:3450';
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{
const key=process.argv[2];
const b=await p.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox']});
const A=await b.newPage();await A.setViewport({width:1200,height:950});
await A.goto(B+'/a/demo0001?fresh=1',{waitUntil:'domcontentloaded'});await A.waitForSelector('#st');
await A.$eval('#nm',e=>e.value='PairA');await A.click('#st');await sleep(3000);
const rid=await A.evaluate(()=>typeof RID!=='undefined'?RID:new URLSearchParams(location.search).get('r'));
console.log('rid',rid);
const ctl=new AbortController(); fetch(B+'/api/room/'+rid+'/stream?name=PairB',{signal:ctl.signal}).then(r=>r.body.cancel()).catch(()=>{}); await sleep(2500);
const st=()=>A.evaluate(()=>({hid:document.getElementById('qbar').hidden,fin:!!document.getElementById('fin'),btn:document.getElementById('qbc')?document.getElementById('qbc').textContent.trim():''}));
async function trySim(){for(const f of A.frames()){try{const ok=await f.evaluate(()=>{const r=document.querySelector('input[type=range]');if(!r)return 0;const mn=Number(r.min||0),mx=Number(r.max||100);r.value=String(mn+(mx-mn)*0.27);r.dispatchEvent(new Event('input',{bubbles:true}));r.dispatchEvent(new Event('change',{bubbles:true}));return 1;});if(ok)return true;}catch(e){}}return false;}
for(let i=0;i<80;i++){const s=await st();if(s.fin)break;
 if(!s.hid){await A.evaluate(()=>{const o=[...document.querySelectorAll('.opt')].filter(x=>x.offsetParent&&!x.disabled);if(o[0])o[0].click();});await sleep(200);
   await A.evaluate(()=>{const c=document.getElementById('qbc');if(c&&!c.disabled)c.click();});await sleep(900);continue;}
 const c=await A.evaluate(()=>{const n=[...document.querySelectorAll('.nxt button')].filter(x=>x.offsetParent);if(!n.length)return 0;const bt=n[n.length-1];if(bt.disabled)return bt.dataset.sim?'gated':'off';bt.click();return 1;});
 if(c==='gated'){await trySim();await sleep(800);}else await sleep(800);}
const members=await A.evaluate(()=>typeof S!=='undefined'?Object.keys(S.members||{}):null);
console.log('members on A',JSON.stringify(members));
await A.screenshot({path:'/tmp/shots/pairA-fin.png'});
const r=await fetch(B+'/api/assignments/demo0001/results?key='+key).then(x=>x.json());
console.log('joined',r.total_students,'finished',r.completed);
for(const s of r.students) console.log('ROW',JSON.stringify({name:s.name,members:s.members,done:s.completed,st:s.questions.map(q=>q.status),m:s.concepts.map(c=>c.mastery)}));
console.log('needs_help',JSON.stringify(r.needs_help));
console.log('strong',JSON.stringify(r.strong));
console.log('concept_stats',JSON.stringify(r.concept_stats.map(c=>[c.name,c.rooms,c.avg])));
await b.close();})();
