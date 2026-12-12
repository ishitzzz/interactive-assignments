// A build that ends on "time budget expired" tells a teacher nothing, and the biology topic ended
// there on its third attempt. The lesson stage must fit three full attempts, not two and a half.
import { LESSON_ATTEMPT_MS, LESSON_TEXT_BUDGET_MS } from '../lib/generate.js';
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('ok   ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' - ' + x : '')); } };
ok(LESSON_ATTEMPT_MS === 40000, 'the per-attempt cap is unchanged at 40s', String(LESSON_ATTEMPT_MS));
ok(LESSON_TEXT_BUDGET_MS >= 3 * LESSON_ATTEMPT_MS, 'the lesson budget fits three full attempts', `${LESSON_TEXT_BUDGET_MS} vs ${3 * LESSON_ATTEMPT_MS}`);
ok(LESSON_TEXT_BUDGET_MS > 3 * LESSON_ATTEMPT_MS, 'the lesson budget leaves room beyond the three attempts');
console.log(`\n${pass}/${pass + fail} passed`);
if (fail) process.exit(1);
