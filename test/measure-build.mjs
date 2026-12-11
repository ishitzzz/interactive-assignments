// End to end on the real buildSim: which path each topic took, whether the browser check passed it,
// and how long it took. Real Chrome, real model calls.
import { buildSim } from '../lib/generate.js';

const topics = [
  [{ title: "Ohm's law: voltage, current and resistance", level: 'Class 10' }, { title: 'Current against voltage', spec: 'Show how current changes with voltage for a fixed resistance; sliders for voltage and resistance; readout of current.' }],
  [{ title: 'Supply and demand: where the price settles', level: 'Class 12' }, { title: 'Demand and price', spec: 'Show quantity demanded falling as price rises; slider for price; readout of quantity.' }],
  [{ title: 'The simple pendulum', level: 'Class 11' }, { title: 'Period against length', spec: 'Show how the period changes with length; slider for length; readout of period.' }],
  [{ title: "Refraction and Snell's law", level: 'Class 12' }, { title: 'Angle of refraction', spec: 'Show how light bends as it enters glass; slider for the angle of incidence; readout of the angle of refraction.' }],
  [{ title: 'Levers and moments', level: 'Class 9' }, { title: 'Balancing a lever', spec: 'Show the moment of a force as its distance from the pivot changes; sliders for force and distance; readout of moment.' }],
  [{ title: 'Photosynthesis: light and the rate of bubbling', level: 'Class 10' }, { title: 'Bubbles against light', spec: 'Show how the rate of bubbling changes as light intensity changes; slider for light intensity; readout of rate.' }],
];

let pass = 0;
const rows = [];
for (const [lesson, block] of topics) {
  const t0 = Date.now();
  let row;
  try {
    const r = await buildSim(block, lesson);
    row = { topic: lesson.title.slice(0, 34), path: r.path, verified: !!r.verified, ms: Date.now() - t0 };
    if (r.verified) pass++;
  } catch (e) {
    row = { topic: lesson.title.slice(0, 34), path: 'failed', verified: false, ms: Date.now() - t0, why: String(e.message).slice(0, 120) };
  }
  rows.push(row);
  console.log('ROW ' + JSON.stringify(row));
}
const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
const okMs = rows.filter((r) => r.verified).map((r) => r.ms);
console.log('SUMMARY buildSim: ' + pass + ' of ' + topics.length + ' passed the browser check');
console.log('paths: ' + JSON.stringify(rows.reduce((m, r) => { m[r.path] = (m[r.path] || 0) + 1; return m; }, {})));
console.log('seconds per passing sim: median ' + (okMs.length ? (med(okMs) / 1000).toFixed(1) : 'n/a') + ' max ' + (okMs.length ? (Math.max(...okMs) / 1000).toFixed(1) : 'n/a'));
process.exit(0);
