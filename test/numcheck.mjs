import { readFileSync } from 'node:fs';
import { checkAnswer } from '../lib/numcheck.js';

const demo = JSON.parse(readFileSync('/tmp/lesson.json', 'utf8')).lesson;
const more = JSON.parse(readFileSync('/tmp/more.json', 'utf8'));
const ratio = more.find((l) => l.id === 'ratio001').lesson;
const q = (L, id) => L.blocks.find((b) => b.id === id);
const clone = (o) => JSON.parse(JSON.stringify(o));
const row = (tag, x) => { const r = checkAnswer(x); console.log(tag.padEnd(44), r.status.padEnd(11), String(r.detail).slice(0, 120)); };

console.log('--- as generated');
for (const id of ['q1', 'q2', 'q3', 'q4']) row('demo ' + id, q(demo, id));
for (const id of ['q1', 'q2', 'q3', 'q4']) row('ratio ' + id, q(ratio, id));

console.log('\n--- planted errors');
const k = clone(q(demo, 'q2'));
k.options.forEach((o) => { o.correct = o.text === '40 m'; });
row('demo q2 key moved to the 40 m option', k);

const f = clone(q(demo, 'q2'));
f.explanation = 'R = u² sin(θ) / g = (20)² × sin(30°) / 10 = 20 m.';
row('demo q2 formula uses sin(theta)', f);

const r = clone(q(demo, 'q2'));
r.explanation = 'R = u² sin(2θ) / g = (20)² × sin(60) / 10 = 400 × (-0.305) / 10 = -12.2 m.';
row('demo q2 sin evaluated in radians', r);

const a = clone(q(demo, 'q2'));
a.explanation = 'R = u² sin(2θ) / g = (20)² × sin(60°) / 9.8 = 35.3 m.';
row('demo q2 arithmetic uses g = 9.8', a);

const w3 = clone(q(ratio, 'q3'));
w3.explanation = 'One notebook costs 175 / 5 = Rs 35, so 8 cost 8 x 35 = Rs 250.';
row('ratio q3 last step multiplies to 250', w3);

const w4 = clone(q(ratio, 'q4'));
w4.explanation = 'Speed is 180 / 3 = 50 km per hour, so in 5 hours the car covers 5 x 50 = 300 km.';
row('ratio q4 speed divided to 50', w4);

const k4 = clone(q(ratio, 'q4'));
k4.options.forEach((o) => { o.correct = o.text === '270 km'; });
row('ratio q4 key moved to the 270 km option', k4);

const k3 = clone(q(ratio, 'q3'));
k3.options.forEach((o) => { o.correct = o.text === 'Rs 240'; });
row('ratio q3 key moved to the Rs 240 option', k3);
