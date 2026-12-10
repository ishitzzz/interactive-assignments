import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkSim } from '../lib/simcheck-core.js';
import { wrapSim } from '../lib/generate.js';
if (process.env.IA_SIM_FIT !== '1') { console.log('skip: set IA_SIM_FIT=1 to run the browser checks'); process.exit(0); }
const run = (f) => checkSim(wrapSim(readFileSync(f, 'utf8')));
assert.deepEqual(await run('/tmp/good_sim.html'), [], 'a compliant sim must pass');
const late = await run('/tmp/late_sim.html');
assert.ok(late.some((p) => /only starts if the page has not finished loading/.test(p)), 'DOMContentLoaded-only sim: ' + JSON.stringify(late));
const rc = await run('/tmp/rc_sim.html');
assert.ok(rc.some((p) => /never called the provided axes\(\)/.test(p)), 'undeclared axes: ' + JSON.stringify(rc));
assert.ok(rc.some((p) => /repeats the student task/.test(p)), 'duplicated task: ' + JSON.stringify(rc));
assert.ok(rc.some((p) => /cut off/.test(p)), 'frame overflow: ' + JSON.stringify(rc));
console.log('Sim contract: compliant sim passes, DOMContentLoaded, axes, duplicated task and frame overflow all rejected');
process.exit(0);
