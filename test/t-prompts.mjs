// Two prompt rules earned by real builds. Both are checked here so a later edit cannot quietly drop
// them: the spec prompt now documents the shapes it offers, and the sim prompt states the height
// budget as arithmetic the model can act on.
import { SPEC_SYSTEM, SIM_EXAMPLE, SIM_EXAMPLE_STATE, simSourceProblems } from '../lib/generate.js';
import fs from 'node:fs';
const gen = fs.readFileSync(new URL('../lib/generate.js', import.meta.url), 'utf8');
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('ok   ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' - ' + x : '')); } };
ok(/tmax/.test(SPEC_SYSTEM) && /positive number/.test(SPEC_SYSTEM), 'the spec prompt documents motion.tmax and says it must be positive');
ok(/"bars"\s*:/.test(SPEC_SYSTEM), 'the spec prompt documents the bars shape');
ok(/use type "plot", not motion/.test(SPEC_SYSTEM), 'the spec prompt steers a rate-against-control question to plot');
ok(/canvas height \+ 44px per slider \+ 70px/.test(gen), 'the sim prompt states the height budget as arithmetic');
ok(/two sliders the canvas must be no taller than 460px/.test(gen), 'the sim prompt gives the concrete canvas limit');
for (const [n, h] of [['plot specimen', SIM_EXAMPLE], ['state specimen', SIM_EXAMPLE_STATE]]) {
  const hh = Number((h.match(/<canvas[^>]*height="(\d+)"/) || [])[1] || 0);
  const rows = (h.match(/type="range"/g) || []).length;
  ok(hh > 0 && hh + rows * 44 + 70 <= 620, n + ' fits the height budget', `${hh}px + ${rows} rows`);
  ok(simSourceProblems(h).length === 0, n + ' still passes the static gate');
}
console.log(`\n${pass}/${pass + fail} passed`);
if (fail) process.exit(1);
