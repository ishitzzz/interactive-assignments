// The explanation-detector must never move an answer key. It flags the disagreement for the
// teacher and leaves the key as generated: six live questions were re-keyed by the old version and
// four ended up wrong, because the explanation usually quotes the GIVEN value, not the answer.
import assert from 'node:assert/strict';
import { flagAnswerKey } from '../lib/keyfix.js';

let pass = 0;
const ok = (n, f) => { f(); pass++; console.log('ok -', n); };

const twoQuantity = {
  id: 'q1', type: 'question',
  stem: 'What are the gradient and y-intercept of y = 3x - 4?',
  explanation: 'Comparing y = 3x - 4 with y = mx + c gives m = 3 and c = -4.',
  options: [
    { text: 'gradient = 3, y-intercept = -4', correct: true },
    { text: 'gradient = -4, y-intercept = 3', correct: false },
    { text: 'gradient = -3, y-intercept = -4', correct: false },
    { text: 'gradient = 3, y-intercept = 4', correct: false },
  ],
};

ok('a two-number option set is left exactly as it is', () => {
  const before = twoQuantity.options.map((o) => !!o.correct);
  assert.equal(flagAnswerKey(twoQuantity), null);
  assert.deepEqual(twoQuantity.options.map((o) => !!o.correct), before);
});

ok('the explanation pointing at another option only flags the question', () => {
  const q = { id: 'q2', type: 'question', stem: 'A number increased by 7 gives 25. What is the number?', explanation: 'Let the number be x. Then x + 7 = 25.', options: [{ text: '18', correct: true }, { text: '25', correct: false }, { text: '32', correct: false }] };
  const r = flagAnswerKey(q);
  assert.ok(r && r.flagged, 'expected a flag');
  assert.equal(q.options[0].correct, true, 'the key must not move');
  assert.equal(q.options[1].correct, false, 'the other option must stay wrong');
  assert.equal(q.keycheck, 'disputed');
  assert.equal(q.keyalt, 1);
  assert.equal(q.keyaltFrom, 'explanation');
});

ok('a question that already matches is untouched and unflagged', () => {
  const q = { id: 'q3', type: 'question', stem: 'A car travels 150 m in 30 s. What is its speed?', explanation: 'Speed = distance / time = 150 / 30 = 5 m/s.', options: [{ text: '5 m/s', correct: true }, { text: '3 m/s', correct: false }] };
  assert.equal(flagAnswerKey(q), null);
  assert.equal(q.keycheck, undefined);
});

ok('the same question flagged twice stays flagged and unmoved', () => {
  const q = { id: 'q4', type: 'question', stem: 'A number decreased by 5 equals 12. What is the number?', explanation: 'x - 5 = 12.', options: [{ text: '17', correct: true }, { text: '12', correct: false }] };
  flagAnswerKey(q);
  const before = q.options.map((o) => !!o.correct);
  flagAnswerKey(q);
  assert.deepEqual(q.options.map((o) => !!o.correct), before);
  assert.equal(q.keycheck, 'disputed');
});

console.log('\n' + pass + ' answer-key tests passed');
