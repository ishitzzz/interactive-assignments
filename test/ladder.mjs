// The fade ladder must fade: worked example first, then the same problem with the last step
// blanked, then more blanks, then the clean item, with the rule prompt on the worked step.
import { buildLadder, ladderText } from '../lib/ladder.js';
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' | ' + x : '')); } };
const q = { stem: 'For the line y = 3x - 4, what are the gradient and the y-intercept?', explanation: 'Compare with y = mx + c. Here m = 3 and c = -4. So the gradient is 3 and the y-intercept is -4.' };
const L = buildLadder(q);
const kinds = L.map((s) => s.kind);
ok(kinds[0] === 'worked', 'starts with a worked example', kinds.join(','));
ok(kinds[kinds.length - 1] === 'clean', 'ends with the clean item', kinds.join(','));
ok(kinds.includes('blank-last'), 'has the last step blanked');
ok(kinds.includes('blanks'), 'has more blanks');
ok(/\d/.test(L[0].text) && !/____/.test(L[0].text), 'the worked example keeps every number', L[0].text);
ok(/____/.test(L[1].text), 'the second step blanks a number', L[1].text);
const count = (s) => (s.match(/____/g) || []).length;
ok(count(L[2].text) > count(L[1].text), 'the third step blanks more than the second', count(L[1].text) + ' -> ' + count(L[2].text));
// A blanked step must keep its inputs: a rung that blanks the operands is an empty problem.
const frac = { stem: 'What is the sum of 1/2 + 1/4?', explanation: 'To add 1/2 and 1/4, find the common denominator, which is 4. Convert 1/2 to 2/4. Then add 2/4 + 1/4 = 3/4.' };
const F = buildLadder(frac);
const rung2 = F.find((x) => x.kind === 'blank-last');
const rung3 = F.find((x) => x.kind === 'blanks');
ok(rung2 && /2\/4 \+ 1\/4 = ____/.test(rung2.text), 'the operands stay visible when the result is blanked', rung2 && rung2.text);
ok(rung2 && count(rung2.text) === 1, 'the first faded rung blanks exactly one quantity', rung2 && String(count(rung2.text)));
ok(rung3 && /2\/4 \+ 1\/4 = ____/.test(rung3.text), 'the second faded rung still keeps the operands', rung3 && rung3.text);
ok(rung3 && count(rung3.text) === 2, 'the second faded rung blanks two quantities, one per step', rung3 && String(count(rung3.text)));
ok(/rule/i.test(L[0].rule || ''), 'the worked step asks which rule it used');
ok(!/____/.test(L[kinds.length - 1].text), 'the clean item has nothing filled in');
const text = ladderText(q);
ok(/Worked example:/.test(text) && /Your turn:/.test(text), 'the card labels every step');
ok(text.indexOf('Worked example:') < text.indexOf('Your turn:'), 'the card runs in fade order');
ok(ladderText({ stem: 'What is 1/2 + 1/4?', explanation: 'Find a common denominator.' }).includes('common denominator'), 'a one-sentence explanation still yields a ladder');
// A step that states no result has nothing to fade: it must not blank an input instead.
const km = { stem: 'When should you include the X in the group?', explanation: "Don't-care terms are used strategically to form larger groups of 1s, which results in simpler Boolean expressions. They are not mandatory to cover and should only be included if they contribute to minimization." };
const K = buildLadder(km);
ok(K.every((s) => !/____s/.test(s.text)), 'a label like 1s is never blanked', JSON.stringify(K.map((s) => s.text)));
ok(K.map((s) => s.kind).join(',') === 'worked,clean', 'no stated result gives a two-rung ladder, not a broken four-rung one', K.map((s) => s.kind).join(','));
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
