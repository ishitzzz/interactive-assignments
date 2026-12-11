// Measure the spec fast path: generate a spec per topic, render it, run the real browser check.
import { buildSpecSim } from '../lib/generate.js';
import { checkSim } from '../lib/simcheck-core.js';

const topics = [
  { title: 'Ohm\'s law: voltage, current and resistance', level: 'Class 10', block: { title: 'Current against voltage', spec: 'Show how current changes with voltage for a fixed resistance; sliders for voltage and resistance; readouts for current.' } },
  { title: 'Supply and demand: where the price settles', level: 'Class 12', block: { title: 'Demand curve', spec: 'Show quantity demanded falling as price rises; slider for price; readout of quantity.' } },
  { title: 'The simple pendulum', level: 'Class 11', block: { title: 'Period against length', spec: 'Show how the period of a pendulum changes with its length; slider for length; readout of period.' } },
  { title: 'Refraction and Snell\'s law', level: 'Class 12', block: { title: 'Angle of refraction', spec: 'Show the angle of refraction as the angle of incidence changes for a fixed refractive index; slider for incidence angle; readout of refraction angle.' } },
  { title: 'Levers and moments', level: 'Class 9', block: { title: 'Balancing a lever', spec: 'Show the moment of a force as its distance from the pivot changes; sliders for force and distance; readout of moment.' } },
  { title: 'Cost of notebooks at the same rate', level: 'Class 6', block: { title: 'Cost against number', spec: 'Show the total cost rising with the number of notebooks at a fixed price each; slider for number; readout of cost.' } },
];

const rows = [];
let pass = 0;
for (const t of topics) {
  const lesson = { title: t.title, level: t.level };
  const t0 = Date.now();
  let r;
  try { r = await buildSpecSim(t.block, lesson); } catch (e) { r = { problems: ['threw: ' + e.message] }; }
  const genMs = Date.now() - t0;
  let problems = r.problems || [];
  let checkMs = 0;
  if (!problems.length && r.html) {
    const t1 = Date.now();
    try { problems = await checkSim(r.html); } catch (e) { problems = ['check threw: ' + e.message]; }
    checkMs = Date.now() - t1;
  }
  if (!problems.length) pass++;
  rows.push({ topic: t.title.slice(0, 34), genMs, checkMs, ok: !problems.length, problems: problems.slice(0, 2).map((p) => String(p).slice(0, 90)), specType: r.spec && r.spec.type });
}
for (const r of rows) console.log(JSON.stringify(r));
console.log('SUMMARY spec path:', pass, 'of', rows.length, 'passed');
const gens = rows.map((r) => r.genMs), checks = rows.map((r) => r.checkMs);
const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
console.log('generation ms median', med(gens), 'min', Math.min(...gens), 'max', Math.max(...gens));
console.log('check ms median', med(checks), 'min', Math.min(...checks), 'max', Math.max(...checks));
process.exit(0);
