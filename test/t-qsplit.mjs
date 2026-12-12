// Questions are written one concept at a time when a lesson has more than one, so the clock covers a
// third of the writing instead of all of it. One concept failing does not cost the lesson its bank.
import fs from 'node:fs';
const gen = fs.readFileSync(new URL('../lib/generate.js', import.meta.url), 'utf8');
let pass = 0, fail = 0;
const t = (n, c) => { if (c) pass++; else fail++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}`); };
t('a single-concept lesson still takes one call', /if \(all\.length < 2\) return askBank\(userFor\(all\), deadline, all\);/.test(gen));
t('a multi-concept lesson asks once per concept', /Promise\.all\(all\.map\(\(c\) => askBank\(userFor\(\[c\]\), deadline, \[c\], Math\.round\(QUESTIONS_ATTEMPT_MS \* 0\.62\)\)/.test(gen));
t('one concept gets a shorter attempt than the whole lesson', /attemptMs = QUESTIONS_ATTEMPT_MS/.test(gen) && /Date\.now\(\) \+ attemptMs/.test(gen));
t('the stage clock covers both attempts for every concept', /deadline: Date\.now\(\) \+ 95000/.test(fs.readFileSync(new URL('../lib/shared.js', import.meta.url), 'utf8')));
t('the question writer never reaches for a lesson it was not given', (() => { const i = gen.indexOf('async function askBank'); const j = gen.indexOf('export async function generateQuestionsFor'); const body = gen.slice(i, j); return !/\blesson\./.test(body); })());
t('each question is tagged with its own concept', /q\.id = `\$\{g\.c\.id\}-q\$\{i \+ 1\}`; q\.concept = g\.c\.id;/.test(gen));
t('the prompt carries only that concept text', /const textOf = \(cid\) =>[\s\S]{0,320}?!cid \|\| b\.concept === cid/.test(gen));
t('one concept failing does not lose the rest', /if \(g\.err\) \{ errs\.push[\s\S]{0,220}?continue;/.test(gen));
t('two usable questions is still the floor', /if \(blocks\.length < 2\) throw new Error\('questions: '/.test(gen));
t('the single call keeps its own two-question floor', /if \(kept\.length < 2\) throw new Error\('only '/.test(gen));
console.log(`\n${pass}/${pass + fail} passed`);
if (fail) process.exit(1);
