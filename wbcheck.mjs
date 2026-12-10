import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import { stringsFor } from '/home/sandbox/ia/lib/lang.js';
const hi = stringsFor('Hindi');
// simulate the real bug shape: a language table that is missing the whiteboard keys
const miss = { ...hi }; for (const k of ['wb_pen','wb_note','wb_clear','wb_eraser','wb_hint','wb_your_colour','wb_area']) delete miss[k];
const html = (which) => `<!doctype html><meta name=viewport content="width=390"><link rel=stylesheet href="/style.css"><body style="padding:10px">
<div id="board" style="width:370px"></div>
<div id="g" style="width:370px"></div>
<script type="module">
${which === 'board' ? `
import { mountBoard } from '/board.js';
const S = ${JSON.stringify(miss)};
mountBoard(document.getElementById('board'), 'me@x', ()=>{}, ()=>{}, (k,d)=>{ const v=S[k]; return (v==null||v==='')?d:v; });
` : `
import { mountGraph } from '/graph.js';
const b = { kind:'projectile', xmin:0, xmax:45, ymin:0, ymax:45, yfit:true, params:[{name:'u',label:'u',min:5,max:30,step:1,value:5},{name:'theta',label:'theta',min:5,max:75,step:1,value:10}],
  fns:[ (v)=>{ const a=v.theta*Math.PI/180; const x=Math.max(0,v.u*Math.cos(a)*2*v.u*Math.sin(a)/9.8); return 0; } ] };
// use the app's own projectile spec
const spec = { xmin:0, xmax:45, ymin:0, ymax:45, yfit:true,
  params:[{name:'u',label:'u',min:5,max:30,step:1,value:${which==='glo'?5:30}},{name:'theta',label:'theta',min:5,max:75,step:1,value:${which==='glo'?10:75}}],
  series:[{ label:'projectile path', f:(x,v)=>{ const a=v.theta*Math.PI/180; const u=v.u; const t=x/(u*Math.cos(a)); return u*Math.sin(a)*t-4.9*t*t; } }] };
mountGraph(document.getElementById('g'), spec, {}, ()=>{});
`}
</script></body>`;
const browser = await puppeteer.launch({ executablePath: '/opt/google/chrome/chrome', args:['--no-sandbox','--disable-dev-shm-usage'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 620, deviceScaleFactor: 2 });
for (const which of ['board','ghi','glo']) {
  fs.writeFileSync('public/_wb.html', html(which));
  await page.goto('http://localhost:3451/_wb.html', { waitUntil: 'load' });
  await new Promise(r => setTimeout(r, 1500));
  const errs = await page.evaluate(() => document.body.innerText.slice(0, 300));
  console.log(which, '|', JSON.stringify(errs.replace(/\s+/g,' ').slice(0,160)));
  await page.screenshot({ path: `/tmp/shots/wb-${which}.png` });
}
await browser.close();
