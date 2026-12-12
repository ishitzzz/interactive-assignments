// Publishing a version has to re-run the check, because the verdict on the old bytes says nothing
// about the new ones. Nothing else does it: the editor page has no check page and never posts a
// verdict, which is how a fixed sim kept its "failed the check in all 5 rounds" note and its warning
// chip. This asserts the publish path calls the check and writes what it found.
import fs from 'node:fs';
let pass = 0, fail = 0;
const t = (n, c, x = '') => { if (c) pass++; else fail++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${c ? '' : ' ' + x}`); };
const src = fs.readFileSync(new URL('../routes/editor.js', import.meta.url), 'utf8');
t('there is a recheck helper', /function recheckSim\(aid, simId, html\)/.test(src));
t('it runs the real check on the wrapped sim', /checkSim\(wrapSim\(html\)\)/.test(src));
t('publishing calls it', /UPDATE sims SET html=\?, verdict=NULL[\s\S]{0,240}?recheckSim\(m\[1\], m\[2\], v\.html\);/.test(src));
t('a pass is recorded as verified', /problems\.length \? 0 : 1/.test(src));
t('the note says what happened, not that the sim hung', /'passed the check'/.test(src) && /'failed the check: '/.test(src));
t('the round counter still moves', /\(Number\(row\.rounds\) \|\| 0\) \+ 1/.test(src));
t('a recheck that throws does not break the publish response', /\.catch\(\(e\) => console\.warn\('\[simcheck\] recheck failed'/.test(src));
const page = fs.readFileSync(new URL('../public/e.html', import.meta.url), 'utf8');
t('the editor copy talks about the version students see', /has not passed for the version students are seeing/.test(page));
console.log(`\n${pass}/${pass + fail} passed`);
if (fail) process.exit(1);
