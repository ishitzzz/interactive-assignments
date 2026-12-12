// A build that ends on "time budget expired" tells a teacher nothing, and the biology topic ended
// there on its third attempt. The lesson stage must fit three full attempts, not two and a half.
import { LESSON_ATTEMPT_MS, LESSON_READER_MS, LESSON_TEXT_BUDGET_MS, QUESTIONS_ATTEMPT_MS, QUESTIONS_BUDGET_MS, LESSON_TEXT_SYSTEM } from '../lib/generate.js';
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('ok   ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' - ' + x : '')); } };
ok(LESSON_ATTEMPT_MS === 40000, 'the per-attempt cap is unchanged at 40s', String(LESSON_ATTEMPT_MS));
ok(LESSON_TEXT_BUDGET_MS >= 3 * (LESSON_ATTEMPT_MS + LESSON_READER_MS), 'the lesson budget fits three attempts AND their worked-example readers', `${LESSON_TEXT_BUDGET_MS} vs ${3 * (LESSON_ATTEMPT_MS + LESSON_READER_MS)}`);
ok(LESSON_TEXT_BUDGET_MS > 3 * (LESSON_ATTEMPT_MS + LESSON_READER_MS), 'the lesson budget leaves room beyond them');
ok(QUESTIONS_ATTEMPT_MS === 32000, 'the per-attempt questions cap is unchanged at 32s', String(QUESTIONS_ATTEMPT_MS));
ok(QUESTIONS_BUDGET_MS >= 2 * QUESTIONS_ATTEMPT_MS, 'the questions budget fits both attempts', `${QUESTIONS_BUDGET_MS} vs ${2 * QUESTIONS_ATTEMPT_MS}`);
ok(/a \\\"worked_example\\\" block/.test(LESSON_TEXT_SYSTEM) || /worked_example/.test(LESSON_TEXT_SYSTEM), 'the lesson prompt names the worked_example block as a block type');
ok(/for example/.test(LESSON_TEXT_SYSTEM) && /does not create one/.test(LESSON_TEXT_SYSTEM), 'the prompt says prose is not an example');
ok(/reasoning in the steps must agree with the answer the lesson gives later/.test(LESSON_TEXT_SYSTEM), 'the prompt says what the validator wants of the reasoning');
console.log(`\n${pass}/${pass + fail} passed`);
if (fail) process.exit(1);
