// The staged build's text prompt and the depth gate it depends on. No model call: this checks the
// text-stage prompt really has the question and sim instructions removed, and that a lesson with no
// questions yet passes validateLesson only when the stage allows it.
import { LESSON_TEXT_SYSTEM, validateLesson } from '../lib/generate.js';
import { checkLessonDepth } from '../lib/lesson-depth.js';
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name); } };

ok('text prompt has no question shape', !/\{"type":"question"/.test(LESSON_TEXT_SYSTEM));
ok('text prompt has no sim shape', !/\{"type":"sim"/.test(LESSON_TEXT_SYSTEM));
ok('text prompt drops the question-count rule', !/4 to 6 questions/.test(LESSON_TEXT_SYSTEM));
ok('text prompt states the worked_example keys', /exact keys/.test(LESSON_TEXT_SYSTEM));

const BODY = 'the first paragraph explains the idea in plain words a student of this class already knows, and it says why the idea works at all in the first place, before any formula appears.\n\n'
  + 'the second paragraph shows how to use the idea in a real situation with the units and the numbers spelled out clearly for the student so the arithmetic can be followed step by step.\n\n'
  + 'the third paragraph names the common mistake students make here and says where the idea stops being true in practice, and what to check before trusting it.';
const EX = { heading: 'Worked example', setup: 'a concrete setup with real numbers a student can follow', steps: ['first, substitute the numbers into the formula and simplify', 'second, compare the result with the units the question asked for'], result: 'what the answer means for the student in this situation' };
const mk = (mode, extra) => ({ title: 'T', concepts: [{ id: 'c1', name: 'C1', teaching_mode: mode, reteach: { body: 'b' } }], blocks: [{ type: 'text', concept: 'c1', heading: 'h', body: BODY, worked_example: EX }, ...(extra || [])] });

try { validateLesson(mk('visual'), { depth: true }); ok('no questions rejected by default', false); } catch (e) { ok('no questions rejected by default', /too few questions/.test(e.message)); }
try { validateLesson(mk('visual'), { depth: true, allowNoQuestions: true }); ok('no questions allowed when the stage asks', true); } catch (e) { ok('no questions allowed when the stage asks', false); }

const table = { type: 'table', concept: 'c1', head: ['A', 'B'], rows: [['0', '1']] };
try { checkLessonDepth(mk('dynamic', [table]), { stagedText: true }); ok('dynamic concept passes on a table in the text stage', true); } catch (e) { ok('dynamic concept passes on a table in the text stage', false); }
try { checkLessonDepth(mk('dynamic', [table]), {}); ok('dynamic concept still needs its interaction outside the text stage', false); } catch (e) { ok('dynamic concept still needs its interaction outside the text stage', /interaction/.test(e.message)); }
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
