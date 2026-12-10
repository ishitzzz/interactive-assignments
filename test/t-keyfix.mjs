// The answer-key fixer must never move a key on a question whose options carry more than one
// number: this is the shape that silently shipped wrong keys and made every student look wrong.
import assert from 'node:assert/strict';
import { fixAnswerKey } from '../lib/keyfix.js';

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
  const r = fixAnswerKey(twoQuantity);
  assert.equal(r, null);
  assert.deepEqual(twoQuantity.options.map((o) => !!o.correct), before);
});

ok('a single-number question with a genuinely mismatched key is still corrected', () => {
  const q = { id: 'q2', type: 'question', stem: 'A car travels 150 m in 30 s. What is its speed?', explanation: 'Speed = distance / time = 150 / 30 = 5 m/s.', options: [{ text: '3 m/s', correct: true }, { text: '5 m/s', correct: false }, { text: '12 m/s', correct: false }, { text: '45 m/s', correct: false }] };
  const r = fixAnswerKey(q);
  assert.ok(r && r.moved, 'expected a correction');
  assert.equal(q.options[1].correct, true);
  assert.equal(q.options[0].correct, false);
});

ok('a single-number question that already matches is untouched', () => {
  const q = { id: 'q3', type: 'question', stem: 'A car travels 150 m in 30 s. What is its speed?', explanation: 'Speed = distance / time = 150 / 30 = 5 m/s.', options: [{ text: '5 m/s', correct: true }, { text: '3 m/s', correct: false }] };
  assert.equal(fixAnswerKey(q), null);
});

console.log('\n' + pass + ' answer-key tests passed');
