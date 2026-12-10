// Pinned in the repo so the false accept cannot come back: two dead sliders that a call-count
// check accepted, and two live sims it must leave alone. These are the exact fixtures the
// liveness fix was measured on. Needs a real browser; test/all.js skips it when Chrome is absent.
import { readFileSync } from 'node:fs';
import { checkSim, canCheck } from '../lib/simcheck.js';
import { wrapSim } from '../lib/generate.js';

let pass = 0, fail = 0;
const ok = (cond, name, extra) => { if (cond) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name + (extra ? ' | ' + extra : '')); } };

const run = (f) => checkSim(wrapSim(readFileSync(new URL('./fixtures/' + f, import.meta.url), 'utf8')));
const DEAD = /changed nothing/;

const echo = await run('sim-echo-only.html');
ok(DEAD.test(echo.join(' ')), 'echo-only (dead slider, label echo) is rejected', JSON.stringify(echo));
const clock = await run('sim-clock-dead-slider.html');
ok(DEAD.test(clock.join(' ')), 'clock-dead-slider is rejected', JSON.stringify(clock));
const canvas = await run('sim-canvas-only.html');
ok(!DEAD.test(canvas.join(' ')), 'canvas-only (live, canvas response) is accepted on liveness', JSON.stringify(canvas));
const fake = await run('sim-fake-physics.html');
ok(!DEAD.test(fake.join(' ')), 'fake-physics (alive, wrong period) is accepted on liveness', JSON.stringify(fake));

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
