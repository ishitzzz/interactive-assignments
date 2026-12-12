// The build now asks for one concept per call and runs the same validators on that one concept. This
// holds the per-concept path to the real validators, using the specimen as the concept, so the split
// cannot drift from the checker the way the single-call prompt did.
import { LESSON_SPECIMEN, validateLesson } from '../lib/generate.js';
import { checkLessonDepth } from '../lib/lesson-depth.js';
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('ok   ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' - ' + x : '')); } };
const oneConcept = () => {
  const l = JSON.parse(JSON.stringify(LESSON_SPECIMEN));
  const c = l.concepts[0];
  l.concepts = [c];
  l.blocks = l.blocks.filter((b) => b.concept === c.id && ['text', 'table', 'worked_example'].includes(b.type));
  return l;
};
const run = (l) => { const v = validateLesson(JSON.parse(JSON.stringify(l)), { depth: true, allowNoQuestions: true }); checkLessonDepth(v, { maxConcepts: 1, stagedText: true }); return v; };
try { run(oneConcept()); ok(true, 'one concept on its own passes the validators the split path uses'); }
catch (e) { ok(false, 'one concept on its own passes the validators the split path uses', e.message); }
{
  const l = oneConcept(); l.blocks = l.blocks.filter((b) => b.type !== 'table');
  let msg = ''; try { run(l); } catch (e) { msg = e.message; }
  ok(/visual before the questions/.test(msg), 'a concept with no visual is refused on its own', msg);
}
{
  const l = oneConcept(); l.blocks = l.blocks.filter((b) => b.type !== 'worked_example');
  let msg = ''; try { run(l); } catch (e) { msg = e.message; }
  ok(/worked_example block/.test(msg), 'a concept with no worked_example block is refused on its own', msg);
}
console.log(`\n${pass}/${pass + fail} passed`);
if (fail) process.exit(1);
