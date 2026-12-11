// Does a spec-rendered sim pass the real browser check, ignoring the static source rules that were
// written for model-written markup?
import { buildSpecSim } from '../lib/generate.js';
import { checkSim } from '../lib/simcheck-core.js';

const topics = [
  { title: "Ohm's law: voltage, current and resistance", level: 'Class 10', block: { title: 'Current against voltage', spec: 'Show how current changes with voltage for a fixed resistance; sliders for voltage and resistance; readouts for current.' } },
  { title: 'Supply and demand: where the price settles', level: 'Class 12', block: { title: 'Demand curve', spec: 'Show quantity demanded falling as price rises; slider for price; readout of quantity.' } },
  { title: 'The simple pendulum', level: 'Class 11', block: { title: 'Period against length', spec: 'Show how the period of a pendulum changes with its length; slider for length; readout of period.' } },
  { title: "Refraction and Snell's law", level: 'Class 12', block: { title: 'Angle of refraction', spec: 'Show the angle of refraction as the angle of incidence changes for a fixed refractive index; slider for incidence angle; readout of refraction angle.' } },
  { title: 'Levers and moments', level: 'Class 9', block: { title: 'Balancing a lever', spec: 'Show the moment of a force as its distance from the pivot changes; sliders for force and distance; readout of moment.' } },
  { title: 'Cost of notebooks at the same rate', level: 'Class 6', block: { title: 'Cost against number', spec: 'Show the total cost rising with the number of notebooks at a fixed price each; slider for number; readout of cost.' } },
];

let pass = 0;
const gens = [], checks = [];
for (const t of topics) {
  const t0 = Date.now();
  const r = await buildSpecSim(t.block, { title: t.title, level: t.level });
  gens.push(Date.now() - t0);
  if (!r.html) { console.log(JSON.stringify({ topic: t.title.slice(0, 30), ok: false, why: r.problems && r.problems[0] })); continue; }
  const t1 = Date.now();
  let problems = [];
  try { problems = await checkSim(r.html); } catch (e) { problems = ['threw: ' + e.message]; }
  checks.push(Date.now() - t1);
  if (!problems.length) pass++;
  console.log(JSON.stringify({ topic: t.title.slice(0, 30), type: r.spec.type, ok: !problems.length, problems: problems.slice(0, 2).map((p) => String(p).slice(0, 100)) }));
}
const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
console.log('SUMMARY spec path, browser check only:', pass, 'of', topics.length, 'passed');
console.log('generation ms median', med(gens), 'max', Math.max(...gens));
console.log('browser check ms median', med(checks), 'max', Math.max(...checks));
process.exit(0);
