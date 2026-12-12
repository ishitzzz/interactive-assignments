// The lesson specimen in the prompt is the shape the model copies, so it must pass the real
// validators, not a description of them. This is the same rule the sim specimen learned the hard
// way: a specimen that fails our own gate teaches a failing shape.
import { LESSON_SPECIMEN, LESSON_TEXT_SYSTEM, validateLesson } from '../lib/generate.js';
import { checkLessonDepth, putWorkedExamplesOnPage } from '../lib/lesson-depth.js';
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('ok   ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' - ' + x : '')); } };
const clone = () => JSON.parse(JSON.stringify(LESSON_SPECIMEN));
try {
  const l = validateLesson(clone(), { depth: true });
  checkLessonDepth(l, { maxConcepts: 2 });
  ok(true, 'the lesson specimen passes validateLesson and checkLessonDepth');
} catch (e) { ok(false, 'the lesson specimen passes validateLesson and checkLessonDepth', e.message); }
// The specimen must show the things the failures were about, or it teaches nothing.
const c = LESSON_SPECIMEN.concepts[0];
ok(['visual', 'dynamic', 'abstract'].includes(c.teaching_mode), 'the specimen classifies its concept');
ok(!!(c.reteach && c.reteach.body), 'the specimen has a reteach');
const ex = LESSON_SPECIMEN.blocks.find((b) => b.type === 'worked_example');
ok(!!ex, 'the specimen carries the worked example as its own block');
ok(!!ex && Array.isArray(ex.steps) && ex.steps.length >= 2 && ex.steps.every((s) => s && s.text && s.reasoning), 'every step in the specimen carries its own reasoning');
ok(!!ex && !LESSON_SPECIMEN.blocks.find((b) => b.type === 'text').worked_example, 'the specimen does not bury the example in the prose');
const textBlock = LESSON_SPECIMEN.blocks.find((b) => b.type === 'text');
ok(!!textBlock && String(textBlock.body).split(/\n\n/).filter((p) => p.split(/\s+/).length >= 18).length >= 3, 'the specimen teaches in three paragraphs');
ok(LESSON_SPECIMEN.blocks.filter((b) => b.type === 'question').length >= 2, 'the specimen asks at least two questions');
const firstQ = LESSON_SPECIMEN.blocks.findIndex((b) => b.type === 'question');
ok(LESSON_SPECIMEN.blocks.slice(0, firstQ).some((b) => ['table', 'graph', 'viz'].includes(b.type)), 'the specimen puts a visual before the questions');
// The specimen has to reach the prompt as text. A template that interpolates the object itself puts
// "[object Object]" in the prompt, which is how the first version of this shipped and taught nothing.
ok(LESSON_TEXT_SYSTEM.includes(LESSON_SPECIMEN.title), 'the lesson prompt carries the specimen itself, not a placeholder');
ok(!LESSON_TEXT_SYSTEM.includes('[object Object]'), 'the lesson prompt has no placeholder where the specimen should be');
{
  const buried = JSON.parse(JSON.stringify(LESSON_SPECIMEN));
  const e = buried.blocks.find((b) => b.type === 'worked_example');
  const t = buried.blocks.find((b) => b.type === 'text');
  t.body += '\n\nFor example, at 20 degrees the reaction takes 80 seconds, and for every ten degrees the time halves.';
  buried.blocks = buried.blocks.filter((b) => b !== e);
  let msg = '';
  try { checkLessonDepth(validateLesson(buried, { depth: true }), { maxConcepts: 2 }); } catch (err) { msg = err.message; }
  ok(/worked_example block/.test(msg), 'an example written only in the prose is refused, and the reason names the block', msg);
}
{
  const l = validateLesson(JSON.parse(JSON.stringify(LESSON_SPECIMEN)), { depth: true });
  putWorkedExamplesOnPage(l);
  const t = l.blocks.find((b) => b.type === 'text');
  ok(!l.blocks.some((b) => b.type === 'worked_example'), 'the block is folded away before the lesson is stored');
  ok(!!t && /Doubling the rate twice/.test(String(t.body)), 'the example lands in the teaching paragraph the student reads');
  ok(!!t && !t.worked_example, 'the field is consumed on the way to the page, not left behind twice');
}
console.log(`\n${pass}/${pass + fail} passed`);
if (fail) process.exit(1);
