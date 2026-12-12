// The two specimens in the sim prompt are the shape the model copies, so they must pass the same
// static gate the model's own sims must pass. A specimen that fails the gate teaches a failing
// shape, which is exactly how five rounds went by with one reason every time.
import { simSourceProblems, SIM_EXAMPLE, SIM_EXAMPLE_STATE } from '../lib/generate.js';
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('ok   ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' - ' + x : '')); } };
for (const [name, html] of [['plot specimen', SIM_EXAMPLE], ['state specimen', SIM_EXAMPLE_STATE]]) {
  const p = simSourceProblems(html);
  ok(p.length === 0, name + ' passes the static gate', p.join(' | '));
  ok(/<canvas/i.test(html), name + ' has a canvas');
  ok(/report\s*\(/.test(html), name + ' calls report()');
  ok(!/function\s+report\s*\(|window\.report\s*=/.test(html), name + ' never defines report()');
  ok(!/setInterval|while\s*\(\s*true|for\s*\(\s*;\s*;/.test(html), name + ' has no unbounded loop or timer');
}
ok(/axes\s*\(\s*\{/.test(SIM_EXAMPLE), 'the plot specimen declares its axes');
ok(SIM_EXAMPLE.indexOf('axes(') < SIM_EXAMPLE.indexOf('function draw'), 'the plot specimen calls axes() before it draws');
ok(!/axes\s*\(\s*\{/.test(SIM_EXAMPLE_STATE), 'the state specimen plots nothing, so it declares no axes');
console.log(`\n${pass}/${pass + fail} passed`);
if (fail) process.exit(1);
