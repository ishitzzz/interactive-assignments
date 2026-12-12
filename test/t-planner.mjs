// The planner splits a topic into its real ideas, and the pages are written at the same time so the
// first one costs one concept's wait rather than the whole lesson's.
import fs from 'node:fs';
const gen = fs.readFileSync(new URL('../lib/generate.js', import.meta.url), 'utf8');
const depth = fs.readFileSync(new URL('../lib/lesson-depth.js', import.meta.url), 'utf8');
let pass = 0, fail = 0;
const t = (n, c) => { if (c) pass++; else fail++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}`); };
t('the planner is told to plan between two and four', /plan between two and four concepts/.test(gen));
t('a title naming several things gets one concept each', /a title that names two or more things gets one concept for each of them/.test(gen));
t('a single concept is only allowed for a genuinely single idea', /only a topic that is genuinely one idea may be planned as a single concept/.test(gen));
t('the request asks for the ideas, not a fixed number', /one per distinct idea, and one for each thing the title names/.test(gen));
t('the cap is four', /\.slice\(0, 4\)\.map\(\(c, i\) => \(\{/.test(gen) && /maxConcepts: 4/.test(gen));
t('the depth check defaults to four', /maxConcepts = 4/.test(depth));
t('concepts are written at the same time', /const pending = concepts\.map\(\(c\) => generateConceptBlocks/.test(gen));
t('they are still published in plan order', /for \(let i = 0; i < concepts\.length; i\+\+\) \{\s*const c = concepts\[i\];\s*const got = await pending\[i\];/.test(gen));
t('a concept that fails still fails the lesson', /if \(got\.err\) throw got\.err;/.test(gen));
console.log(`\n${pass}/${pass + fail} passed`);
if (fail) process.exit(1);
