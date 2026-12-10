import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
fs.writeFileSync('public/_g.html', `<!doctype html><meta charset="utf-8"><meta name=viewport content="width=390">
<link rel="stylesheet" href="/style.css"><body style="margin:0;font-family:system-ui"><div id="g"></div>
<script type="module">
import { mountGraph } from '/graph.js';
// projectile: y = x tan(t) - g x^2 / (2 u^2 cos^2 t), u=30, t=10 deg -> peak ~1.4 m
const b = { title:'प्रक्षेप्य का पथ', caption:'', xlabel:'x (m)', ylabel:'height (m)', xmin:0, xmax:200, ymin:0, ymax:20,
  params:[{name:'u',label:'speed',min:5,max:40,step:1,value:30},{name:'t',label:'angle',min:5,max:60,step:1,value:10}],
  series:[{label:'path', expr:'x*tan(t*pi/180) - 9.8*x^2/(2*u^2*cos(t*pi/180)^2)'}] };
mountGraph(document.getElementById('g'), b, {u:+(new URLSearchParams(location.search).get('u')||30), t:10});
window.__ready = true;
</script>`);
const br = await puppeteer.launch({ executablePath: '/opt/google/chrome/chrome', args: ['--no-sandbox'] });
const p = await br.newPage();
await p.setViewport({ width: 390, height: 700, deviceScaleFactor: 2 });
const errs = []; p.on('pageerror', (e) => errs.push(String(e.message || e)));
await p.goto('http://localhost:3451/_g.html?v=' + Date.now(), { waitUntil: 'load' });
await p.waitForFunction('window.__ready === true', { timeout: 10000 });
await new Promise((r) => setTimeout(r, 600));
const out = await p.evaluate(() => {
  const cv = document.querySelector('canvas.gcv');
  const dom = (cv.dataset.domain || '').split(',').map(Number);
  const ctx = cv.getContext('2d');
  const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
  let minY = cv.height, maxY = 0;
  for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) {
    const i = (y * cv.width + x) * 4;
    if (d[i] < 200 && d[i + 3] > 0) { if (y < minY) minY = y; if (y > maxY) maxY = y; }
  }
  return { debug: cv.dataset.debug, domain: dom, ymax: dom[1], inkTopPct: +(minY / cv.height * 100).toFixed(1), inkBottomPct: +(maxY / cv.height * 100).toFixed(1) };
});
const apex = Number((out.debug || '0,0').split(',')[0]);
// The apex must sit inside the frame's top 4 to 8 steps: the top is the apex rounded up
// to one step, never a fixed scale.
const steps = out.ymax / (apex || 1);
const pass = out.ymax >= apex && steps >= 1 && steps <= 1.4 && out.inkBottomPct > 90;
console.log((pass ? 'PASS' : 'FAIL'), JSON.stringify(out), 'errors', errs.length);
await p.screenshot({ path: '/tmp/shots/graph-yfit-390.png', fullPage: true });
await br.close();
process.exit(pass ? 0 : 1);
