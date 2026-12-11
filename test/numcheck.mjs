import { readFileSync, existsSync } from 'node:fs';
// The fixture lessons are seed output, not part of the repo: skip loudly rather than fail a suite
// for a missing file that means nothing about the code.
if (!existsSync('/tmp/lesson.json') || !existsSync('/tmp/more.json')) { console.log('SKIP test/numcheck.mjs: seed fixtures missing (/tmp/lesson.json, /tmp/more.json)'); process.exit(0); }
import { checkAnswer } from '../lib/numcheck.js';

const demo = JSON.parse(readFileSync('/tmp/lesson.json', 'utf8')).lesson;
const more = JSON.parse(readFileSync('/tmp/more.json', 'utf8'));
const ratio = more.find((l) => l.id === 'ratio001').lesson;
const q = (L, id) => L.blocks.find((b) => b.id === id);
const clone = (o) => JSON.parse(JSON.stringify(o));
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' | ' + String(x).slice(0, 140) : '')); } };
const row = (tag, x) => { const r = checkAnswer(x); console.log(('  ' + tag).padEnd(46), r.status.padEnd(11), String(r.detail).slice(0, 110)); return r; };

// The lesson as generated: the numeric questions agree with their keys, the non-numeric ones come
// back unchecked and are never flagged. A false flag on a good question is the failure that would
// make a teacher distrust every flag.
const gen = [q(demo, 'q1'), q(demo, 'q2'), q(demo, 'q3'), q(demo, 'q4'), q(ratio, 'q1'), q(ratio, 'q2'), q(ratio, 'q3'), q(ratio, 'q4')].map((x) => checkAnswer(x));
ok(!gen.some((r) => r.status === 'disagrees'), 'no generated question is flagged', gen.map((r) => r.status).join(','));
ok(gen.filter((r) => r.status === 'agrees').length === 5, 'five generated questions are checkable and agree', String(gen.filter((r) => r.status === 'agrees').length));
ok(gen.filter((r) => r.status === 'unchecked').length === 3, 'the three non-numeric questions are unchecked, not flagged', String(gen.filter((r) => r.status === 'unchecked').length));

// Planted errors must be caught, and the detail must name the disagreement rather than just a code.
const k = clone(q(demo, 'q2')); k.options.forEach((o) => { o.correct = o.text === '40 m'; });
const f = clone(q(demo, 'q2')); f.explanation = 'R = u² sin(θ) / g = (20)² × sin(30°) / 10 = 20 m.';
const rad = clone(q(demo, 'q2')); rad.explanation = 'R = u² sin(2θ) / g = (20)² × sin(60) / 10 = 400 × (-0.305) / 10 = -12.2 m.';
const g98 = clone(q(demo, 'q2')); g98.explanation = 'R = u² sin(2θ) / g = (20)² × sin(60°) / 9.8 = 35.3 m.';
const w3 = clone(q(ratio, 'q3')); w3.explanation = 'One notebook costs 175 / 5 = Rs 35, so 8 cost 8 x 35 = Rs 250.';
const w4 = clone(q(ratio, 'q4')); w4.explanation = 'Speed is 180 / 3 = 50 km per hour, so in 5 hours the car covers 5 x 50 = 300 km.';
const k4 = clone(q(ratio, 'q4')); k4.options.forEach((o) => { o.correct = o.text === '270 km'; });
const k3 = clone(q(ratio, 'q3')); k3.options.forEach((o) => { o.correct = o.text === 'Rs 240'; });
const planted = [
  ['key moved to the 40 m option', k], ['formula uses sin(theta)', f], ['sin evaluated in radians', rad],
  ['arithmetic uses g = 9.8', g98], ['last step multiplies to 250', w3], ['speed divided to 50', w4],
  ['key moved to the 270 km option', k4], ['key moved to the Rs 240 option', k3],
];
for (const [name, x] of planted) {
  const r = row(name, x);
  ok(r.status === 'disagrees', 'caught: ' + name, r.status);
  ok(!!r.detail && r.detail.length > 12, 'names the disagreement: ' + name, r.detail);
}
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
