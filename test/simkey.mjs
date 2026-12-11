// The sim-versus-answer-key check decides whether a question is checkable at all before any browser
// is opened: the stem must ask for a maximum or a minimum, the keyed option must carry a number and
// a unit, and the sim must have a slider labelled with that unit. Getting that decision wrong either
// flags a sim that was never checkable or skips one that was, so it is tested without a browser.
import { keyedFromQuestion, KEY_DRIVE } from '../lib/simkey.js';
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' | ' + x : '')); } };
const q = (stem, opts) => ({ stem, options: opts.map((t, i) => ({ text: t, correct: i === 0 })) });

const angle = keyedFromQuestion(q('At which angle is the range maximum?', ['45 degrees', '30 degrees', '60 degrees', '90 degrees']));
ok(!!angle && angle.value === 45, 'the keyed 45 is read out of the correct option', JSON.stringify(angle));
ok(!!angle && angle.unit === 'deg', 'a degree answer is unit deg', angle && angle.unit);
ok(!!angle && angle.dir === 'max', 'a maximum question asks for the peak', angle && angle.dir);

const min = keyedFromQuestion(q('What is the minimum time of flight?', ['2 s', '3 s', '4 s', '5 s']));
ok(!!min && min.dir === 'min', 'a minimum question asks for the trough', JSON.stringify(min));
ok(!!min && min.unit === 's', 'a second answer is unit s', min && min.unit);

ok(keyedFromQuestion(q('Which angle gives the longest range?', ['45 degrees', '30 degrees', '60 degrees', '90 degrees'])).dir === 'max', 'longest counts as a maximum');
ok(keyedFromQuestion(q('What is the range of the projectile?', ['45 degrees', '30 degrees', '60 degrees', '90 degrees'])) === null, 'a question that asks for no maximum or minimum is not checkable');
ok(keyedFromQuestion(q('At which angle is the range maximum?', ['45', '30', '60', '90'])) === null, 'an answer with no unit is not checkable');
ok(keyedFromQuestion(q('At which angle is the range maximum?', ['forty five degrees', '30 degrees'])) === null, 'an answer with no number is not checkable');
ok(keyedFromQuestion({ stem: 'At which angle is the range maximum?', options: [] }) === null, 'a question with no options is not checkable');
ok(keyedFromQuestion(null) === null, 'no question is not checkable');

// The driver must say which side disagrees and must never claim to fix anything.
ok(/disagrees with the answer key/.test(KEY_DRIVE), 'the driver names the disagreement in its own words');
ok(/the question says/.test(KEY_DRIVE), 'the driver reports the keyed value next to the sim value');
ok(!/correct\s*=|\.correct/.test(KEY_DRIVE), 'the driver never touches an option key');
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
