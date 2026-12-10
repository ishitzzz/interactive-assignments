import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkSim } from '../lib/simcheck-core.js';
if (process.env.IA_SIM_FIT !== '1') { console.log('skip: set IA_SIM_FIT=1 to run the browser checks'); process.exit(0); }
const rc = await checkSim(readFileSync('/tmp/rc_sim.html', 'utf8'));
assert.ok(rc.some((p) => /cut off/.test(p)), 'the overflowing sim must be rejected: ' + JSON.stringify(rc));
console.log('Sim frame fit: rejected the 992px sim in a 620px frame');
