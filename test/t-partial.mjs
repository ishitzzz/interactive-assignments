// A lesson is served one concept at a time. These assert the three pieces that make that safe:
// the publisher hands over each finished concept, the page can see that more is coming, and the
// partial lesson is written by the same path that validates each concept.
import fs from 'node:fs';
const gen = fs.readFileSync(new URL('../lib/generate.js', import.meta.url), 'utf8');
const shared = fs.readFileSync(new URL('../lib/shared.js', import.meta.url), 'utf8');
const page = fs.readFileSync(new URL('../public/a.html', import.meta.url), 'utf8');
let pass = 0, fail = 0;
const t = (n, c) => { if (c) pass++; else fail++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}`); };
t('a concept is handed over the moment it validates', /blocks\.push\(\.\.\.r\.blocks\);\s*models\.push\(r\.model\);[\s\S]{0,400}?if \(onConcept\)/.test(gen));
t('the handover says whether more is still coming', /partial: concepts\.length > 1 && concepts\.indexOf\(c\) < concepts\.length - 1/.test(gen));
t('a failure to publish never fails the build', /catch \(e\) \{ console\.warn\('\[generate\] publish of concept'/.test(gen));
t('the build flips to ready on the first concept', /UPDATE assignments SET status='ready', lesson=\?, progress=\? WHERE id=\?"\)\s*\n\s*\.run\(JSON\.stringify\(\{ \.\.\.partial/.test(shared));
t('the first concept is timed on its own', /setJob\(id, 'firstconcept', 'running', ''\)/.test(shared) && /if \(conceptsLive === 1\) setJob\(id, 'firstconcept', 'done'/.test(shared));
t('the finished lesson drops the partial marker', /delete lesson\.partial;/.test(shared));
t('the student payload says a lesson is partial', /partial: !!l\.partial,/.test(shared));
t('the page looks again quickly while a lesson is partial', /A\.partial\?4000:30000/.test(page));
t('the page reloads itself when more concepts land', /if\(A\.partial\)\{ location\.reload\(\); return; \}/.test(page));
console.log(`\n${pass}/${pass + fail} passed`);
if (fail) process.exit(1);
