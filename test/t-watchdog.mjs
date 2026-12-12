// The watchdog stops a sim that has stopped working, not a sim that works slowly. These assert the
// three properties that make that true: a generous budget, progress measured by drawing, and a stop
// that needs both the budget and idleness.
import fs from 'node:fs';
import { wrapSim } from '../lib/generate.js';
let pass = 0, fail = 0;
const t = (n, c, why = '') => { if (c) pass++; else fail++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${c ? '' : ' - ' + why}`); };
const out = wrapSim('<html><body><canvas width="300" height="200"></canvas></body></html>');
t('the budget is generous, not four seconds', /BUDGET=20000/.test(out), 'no BUDGET=20000');
t('drawing is counted', /window\.__iaDraws/.test(out) && /fillRect/.test(out), 'no draw counter');
t('progress is what resets the clock', /if\(d!==lastDraws\)\{lastDraws=d;lastProgress=Date.now\(\);\}/.test(out), 'no progress reset');
t('a stop needs the budget and no progress', /Date\.now\(\)-T0>BUDGET&&Date\.now\(\)-lastProgress>IDLE/.test(out), 'no combined test');
t('a sim waiting for the student is never stopped', /&&Date\.now\(\)-lastFrame<400\)\{fail\('stopped drawing'\)/.test(out), 'no frame-rate guard');
t('frames are stamped when they are asked for', /lastFrame=Date\.now\(\);return raf\(/.test(out) && /lastFrame=Date\.now\(\);return si\(/.test(out), 'no frame stamping');
t('there is still a hard step ceiling', /steps>MAX/.test(out), 'no MAX');
t('the student still gets the sentence', /did not finish, so it has been stopped/.test(out), 'no sentence');
const gen = fs.readFileSync(new URL('../lib/generate.js', import.meta.url), 'utf8');
t('a synchronous endless loop is still refused statically', /unbounded loop \(while\(true\) or for\(;;\)\)/.test(gen), 'rule 1b missing');
console.log(`\n${pass}/${pass + fail} passed`);
if (fail) process.exit(1);
