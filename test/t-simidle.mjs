// The one that would have failed this morning: a sim that draws once and then waits for the student
// must still be running a minute later. It used to be killed at four seconds.
import puppeteer from 'puppeteer-core';
import { wrapSim } from '../lib/generate.js';
const sim = wrapSim(`<!doctype html><html><body style="margin:0">
<canvas id="c" width="300" height="200"></canvas>
<input type="range" id="r" min="0" max="10" value="3">
<div id="out">Nodes: 0</div>
<script>
window.__ticks=0; window.__drawn=0;
function draw(){var x=document.getElementById('c').getContext('2d');x.fillRect(10,10,40,40);window.__drawn++;}
draw();
setInterval(function(){window.__ticks++;},100);
</script></body></html>`);
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], protocolTimeout: 120000 });
let pass = 0, fail = 0;
const t = (n, c, why = '') => { if (c) pass++; else fail++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${c ? '' : ' - ' + why}`); };
try {
  const p = await b.newPage();
  await p.setContent(sim, { waitUntil: 'domcontentloaded' });
  const before = await p.evaluate(() => window.__ticks);
  await new Promise((r) => setTimeout(r, 65000));
  const after = await p.evaluate(() => window.__ticks);
  const body = await p.evaluate(() => document.body.innerText);
  t('a sim that idles for a minute is still running', after > before + 400, `ticks ${before} -> ${after}`);
  t('it was never stopped', !/did not finish|stopped responding/.test(body), body.slice(0, 80));
  t('its drawing is still on the canvas', (await p.evaluate(() => window.__drawn)) > 0, 'nothing drawn');
} catch (e) {
  t('the run completed', false, e.message);
}
await b.close();
console.log(`\n${pass}/${pass + fail} passed`);
if (fail) process.exit(1);
