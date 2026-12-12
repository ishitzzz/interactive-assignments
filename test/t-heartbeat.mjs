// The sim beats, the page decides. These assert that the iframe never stops itself, that the page
// records a beat per frame, and that only a stopped heartbeat marks a sim as paused.
import fs from 'node:fs';
import { wrapSim } from '../lib/generate.js';
const page = fs.readFileSync(new URL('../public/a.html', import.meta.url), 'utf8');
let pass = 0, fail = 0;
const t = (n, c, why = '') => { if (c) pass++; else fail++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${c ? '' : ' - ' + why}`); };
const out = wrapSim('<html><body><canvas width="300" height="200"></canvas></body></html>');
t('the sim beats on load', /function beat\(\)\{try\{parent\.postMessage\(\{ia:'beat'\}/.test(out), 'no beat function');
t('it beats on every frame', /return raf\(function\(t\)\{beat\(\);/.test(out), 'no beat in rAF');
t('it beats on every timer tick', /return si\(function\(\)\{beat\(\);/.test(out), 'no beat in setInterval');
t('it beats when the student touches it', /\['input','change','click','pointerdown','keydown'\]\.forEach/.test(out), 'no input beats');
t('the iframe never stops itself', !/BUDGET=/.test(out) && !/steps>MAX/.test(out) && !/did not finish/.test(out), 'self-stop still present');
t('the page records the beat', /if\(d\.ia==='beat'\)\{ simBeats\.set\(e\.source,Date\.now\(\)\); return; \}/.test(page), 'page does not record beats');
t('the page checks every second', /watchSimBeats\(\)\{ setInterval\(\(\)=>/.test(page), 'no monitor');
t('only a stopped heartbeat marks a sim', /Date\.now\(\)-last>4000/.test(page), 'no threshold');
t('the mark is said in words', /stopped responding, so it has been paused/.test(page), 'no sentence');
t('the monitor walks the frames it actually has', /for\(const \[bid,el\] of frameEls\)/.test(page), 'wrong iteration');
console.log(`\n${pass}/${pass + fail} passed`);
if (fail) process.exit(1);
