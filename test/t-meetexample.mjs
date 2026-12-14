// Every meet sim was the same market with different labels, because the prompt's worked example has
// four fixed prices and a model given four numbers copies them. The example's exact four are refused.
import { checkMeet } from '../lib/meetspec.mjs';
let pass = 0, fail = 0; const ok = (n, c, x = '') => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + x)); };
const base = (d0, d1, s0, s1) => ({
  type: 'meet', kind: 'supply-demand', title: 'Where the price settles', task: 'Move the demand shift and watch the crossing.',
  x: { label: 'Quantity', unit: 'cups', min: 0, max: 100, step: 1, value: 50 },
  y: { label: 'Price', unit: 'rupees', min: 0, max: 100 },
  lines: [{ name: 'Demand', role: 'demand', atMin: d0, atMax: d1 }, { name: 'Supply', role: 'supply', atMin: s0, atMax: s1 }],
  shift: { line: 'Demand', by: 'price', min: -20, max: 20, step: 5, value: 0 },
});
const ex = checkMeet(base(90, 10, 20, 60));
ok('the example\'s four prices are refused', ex.problems.some((p) => p.code === 'example-numbers'), JSON.stringify(ex.problems.map((p) => p.code)));
ok('and the reason says they are the example', /worked example/.test((ex.problems.find((p) => p.code === 'example-numbers') || {}).msg || ''));
const own = checkMeet(base(40, 8, 6, 26));
ok('prices that suit the topic are accepted', !own.problems.some((p) => p.code === 'example-numbers'), JSON.stringify(own.problems.map((p) => p.code)));
const near = checkMeet(base(90, 10, 20, 61));
ok('one number off is not the example', !near.problems.some((p) => p.code === 'example-numbers'));
console.log(`\n${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
