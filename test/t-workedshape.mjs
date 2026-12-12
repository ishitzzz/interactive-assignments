// The worked-example verifier has to read both shapes a lesson can use: the example inside a text
// block, and a block of its own with type worked_example, which the depth validator demands. Reading
// only the first shape failed every lesson that satisfied the validator with "No worked examples to
// verify", which killed three topics in a row at the lesson stage.
import { checkWorkedExamples } from '../lib/worked-example-check.js';
let pass = 0, fail = 0;
const t = (n, c, x = '') => { if (c) pass++; else fail++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${c ? '' : ' ' + x}`); };
const reader = async (msgs) => ({ text: JSON.stringify({ checks: JSON.parse(msgs[1].content).map((x) => ({ id: x.id, independent_result: 'ok', valid: true, issue: '' })) }), model: 'openai/gpt-oss-120b' });
const inText = { blocks: [{ type: 'text', concept: 'c1', worked_example: { problem: 'p', steps: ['a', 'b'], result: 'r' } }] };
const ownBlock = { blocks: [{ type: 'worked_example', concept: 'c1', problem: 'p', steps: ['a', 'b'], result: 'r' }] };
for (const [name, lesson] of [['a text block carrying worked_example', inText], ['a worked_example block of its own', ownBlock]]) {
  let err = '';
  try { await checkWorkedExamples(lesson, 'qwen/qwen3.8-27b', { ask: reader }); } catch (e) { err = e.message; }
  t(name + ' is verified, not refused', err === '', err);
}
let none = '';
try { await checkWorkedExamples({ blocks: [{ type: 'text', concept: 'c1', body: 'no example here' }] }, 'qwen/qwen3.8-27b', { ask: reader }); } catch (e) { none = e.message; }
t('a lesson with no worked example at all is still refused', /No worked examples to verify/.test(none), none);
console.log(`\n${pass}/${pass + fail} passed`);
if (fail) process.exit(1);
