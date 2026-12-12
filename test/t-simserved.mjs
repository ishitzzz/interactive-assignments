// The verdict is recorded, not obeyed. A failing sim is served; only a sim with nothing to show
// (still building, or never built) gets the notice. The static gates that catch a dead box stay.
import fs from 'node:fs';
const stu = fs.readFileSync(new URL('../routes/student.js', import.meta.url), 'utf8');
const st = fs.readFileSync(new URL('../lib/simstate.js', import.meta.url), 'utf8');
const shared = fs.readFileSync(new URL('../lib/shared.js', import.meta.url), 'utf8');
const gen = fs.readFileSync(new URL('../lib/generate.js', import.meta.url), 'utf8');
let pass = 0, fail = 0;
const t = (n, c) => { if (c) pass++; else fail++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}`); };
t('the serve path no longer reads the verdict', !/s\.verdict !== 'pass'/.test(stu));
t('the serve path still refuses a sim with nothing to show', /SIM_PLACEHOLDER\.test\(s\.html\) \|\| SIM_UNAVAILABLE\.test\(s\.html\)/.test(stu));
t('unavailable means the placeholder or the notice, nothing else', /return SIM_PLACEHOLDER\.test\(x\.html\) \|\| SIM_UNAVAILABLE\.test\(x\.html\);/.test(st));
t('a sim with no row at all is still unavailable', /if \(!x \|\| !x\.html\) return true;/.test(st));
t('a failing sim is not rebuilt on every pass', !/return !\(x\.verdict === 'pass'/.test(shared));
t('the static dead-box check is untouched', /simSourceProblems/.test(gen));
console.log(`\n${pass}/${pass + fail} passed`);
if (fail) process.exit(1);
