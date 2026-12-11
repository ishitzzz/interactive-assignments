// Per-student concept state: the fields a later recheck decision would need, and the rule that only
// a first-try success extends a streak. Nothing here schedules anything.
import { conceptState, emptyConceptState, markAnswer } from '../lib/concept-state.js';
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' | ' + x : '')); } };

const st = {};
const a = conceptState(st, 'Asha', 'c1');
ok(JSON.stringify(a) === JSON.stringify(emptyConceptState()), 'a new concept starts empty', JSON.stringify(a));
ok(a.lastSuccess === null && a.streak === 0 && a.horizon === null && a.nextDue === null, 'the four fields exist and are null or zero');

markAnswer(st, 'Asha', 'c1', { correct: true, first: true, now: 1000, horizon: 21 });
const b = conceptState(st, 'Asha', 'c1');
ok(b.lastSuccess === 1000 && b.streak === 1, 'a first-try success records the time and starts the streak', JSON.stringify(b));
ok(b.horizon === 21, 'the horizon is stored when it is known', String(b.horizon));
ok(b.nextDue === null, 'nothing sets a due date', String(b.nextDue));

markAnswer(st, 'Asha', 'c1', { correct: true, first: true, now: 2000, horizon: 21 });
ok(conceptState(st, 'Asha', 'c1').streak === 2, 'a second first-try success extends the streak');
ok(conceptState(st, 'Asha', 'c1').lastSuccess === 2000, 'the last success moves forward');

markAnswer(st, 'Asha', 'c1', { correct: true, first: false, now: 3000 });
const c = conceptState(st, 'Asha', 'c1');
ok(c.streak === 0, 'a right answer after a wrong try ends the streak', String(c.streak));
ok(c.lastSuccess === 2000, 'a non-first-try success does not count as the last success', String(c.lastSuccess));

markAnswer(st, 'Asha', 'c1', { correct: false, first: true, now: 4000 });
ok(conceptState(st, 'Asha', 'c1').streak === 0, 'a wrong answer ends the streak');
ok(conceptState(st, 'Asha', 'c1').horizon === 21, 'the horizon is not overwritten by a later answer');

markAnswer(st, 'Ben', 'c1', { correct: true, first: true, now: 5000 });
ok(conceptState(st, 'Ben', 'c1').streak === 1 && conceptState(st, 'Asha', 'c1').streak === 0, 'two students keep separate records');
ok(conceptState(st, 'Asha', 'c2').streak === 0, 'two concepts keep separate records');

const legacy = { cs: { Asha: { c9: { streak: 3 } } } };
const filled = conceptState(legacy, 'Asha', 'c9');
ok(filled.streak === 3 && filled.lastSuccess === null && filled.nextDue === null, 'an older partial record is filled in, not dropped', JSON.stringify(filled));

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
