import { checkQuestion } from '../lib/generate.js';
const mk = (t) => ({ id: 'x', options: t.map((x, i) => ({ text: x, correct: i === 0, remedial: { body: 'b' } })) });
const bad = [['2.25 : 1', '9 : 4', '1.25 : 1', '1.5 : 1'], ['20 m/s', '20.0 m/s', '10 m/s', '5 m/s'], ['1/2', '0.5', '1/3', '1/4']];
const good = [['2.25 : 1', '4 : 9', '1.25 : 1', '1.5 : 1'], ['45\u00b0', '30\u00b0', '60\u00b0', '90\u00b0']];
for (const o of bad) { let threw = false; try { checkQuestion(mk(o)); } catch { threw = true; } if (!threw) { console.error('FAIL equivalent options accepted', o); process.exit(1); } }
for (const o of good) checkQuestion(mk(o));
console.log('PASS equivalent options rejected');
