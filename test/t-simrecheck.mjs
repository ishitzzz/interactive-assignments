// Publishing a version has to re-run the check, because the verdict on the old bytes says nothing
// about the new ones, and so does building a sim now that the browser is off the build path. Both go
// through one helper, so this asserts the helper and both callers.
import fs from 'node:fs';
let pass = 0, fail = 0;
const t = (n, c, x = '') => { if (c) pass++; else fail++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${c ? '' : ' ' + x}`); };
const helper = fs.readFileSync(new URL('../lib/simrecheck.js', import.meta.url), 'utf8');
const editor = fs.readFileSync(new URL('../routes/editor.js', import.meta.url), 'utf8');
const shared = fs.readFileSync(new URL('../lib/shared.js', import.meta.url), 'utf8');
t('there is a queueing helper', /export function queueSimCheck\(aid, simId, html\)/.test(helper));
t('it runs the real check on the wrapped sim', /checkSim\(wrapSim\(html\)\)/.test(helper));
t('a pass is recorded as verified', /problems\.length \? 0 : 1/.test(helper));
t('the note says what happened, not that the sim hung', /'passed the check'/.test(helper) && /'failed the check: '/.test(helper));
t('the note keeps the lane it was built in', /shape \[a-z\]\+\|freeform/.test(helper) && /lane \? lane\[1\]/.test(helper));
t('the round counter still moves', /\(Number\(row\.rounds\) \|\| 0\) \+ 1/.test(helper));
t('a check that throws does not break the caller', /\.catch\(\(e\) => console\.warn\('\[simcheck\] could not run'/.test(helper));
t('publishing queues a check', /verdict=NULL[\s\S]{0,240}?queueSimCheck\(m\[1\], m\[2\], v\.html\);/.test(editor));
t('building a sim queues a check, after the row exists', /INSERT OR REPLACE INTO sim_versions\(aid,sim_id,v,html,note,ts\)[\s\S]{0,400}?queueSimCheck\(id, b\.id, html\);/.test(shared));
const page = fs.readFileSync(new URL('../public/e.html', import.meta.url), 'utf8');
t('the editor copy talks about the version students see', /has not passed for the version students are seeing/.test(page));
console.log(`\n${pass}/${pass + fail} passed`);
if (fail) process.exit(1);
