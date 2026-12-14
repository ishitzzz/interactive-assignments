// The watchdog stops a sim that has stopped working, not a sim that works slowly. It used to live
// inside the wrapped page and stop itself; that mechanism was removed, and this file kept asserting
// its markers ("ia-timeout", "ia:simtimeout", BUDGET), so it was permanently red while the real
// mechanism was green in test/t-heartbeat.mjs. Rewritten against what exists: the iframe never stops
// itself, it reports its errors and its draws to the page, and the PAGE decides that a sim has
// stopped responding. A test for a marker that no longer exists is worse than no test.
import fs from 'node:fs';
import { wrapSim } from '../lib/generate.js';
let pass = 0, fail = 0;
const t = (n, c, why = '') => { if (c) pass++; else fail++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${c ? '' : ' - ' + why}`); };
const out = wrapSim('<html><body><canvas width="300" height="200"></canvas></body></html>');
const page = fs.readFileSync(new URL('../public/a.html', import.meta.url), 'utf8');
const gen = fs.readFileSync(new URL('../lib/generate.js', import.meta.url), 'utf8');

// The iframe side: it reports, it does not judge.
t('the wrapped page never stops itself', !/BUDGET=/.test(out) && !/ia-timeout/.test(out) && !/did not finish, so it has been stopped/.test(out), 'self-stop still in the wrapper');
t('the wrapped page reports its errors to the page', /ia:'simerror'/.test(out), 'no simerror report');
t('the wrapped page beats, so the page can tell slow from stopped', /ia:'beat'/.test(out), 'no beat');
t('labels drawn at the canvas edge are pulled back inside', /__iaClamp/.test(out), 'no text clamp');

// The page side: the decision, the threshold, and the sentence the student reads.
t('the page holds the stop decision', /stopped responding, so it has been paused/.test(page), 'no pause sentence in the page');
t('the page needs a stopped heartbeat, not a slow frame', /Date\.now\(\)-last>4000/.test(page), 'no idle threshold');
t('the page keeps checking', /watchSimBeats\(\)\{ setInterval\(\(\)=>/.test(page), 'no monitor');

// The one rule that still lives in the generator: a loop the checker can see is refused outright.
t('a synchronous endless loop is still refused statically', /unbounded loop \(while\(true\) or for\(;;\)\)/.test(gen), 'rule 1b missing');
console.log(`\n${pass}/${pass + fail} passed`);
if (fail) process.exit(1);
