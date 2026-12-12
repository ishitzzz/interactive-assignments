// The check's own phases (load, drive, late mount, drive again) take a few seconds on a small box;
// a 4s budget made this test fail on its own clock rather than on the sim. 8s leaves it honest.
process.env.IA_SIMCHECK_MS='8000';
import { checkSim, canCheck } from '../lib/simcheck.js';
process.env.IA_SIMCHECK_MS = process.env.IA_SIMCHECK_MS || '4000';
let pass = 0, fail = 0;
const ok = (n, c, x = '') => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + x)); };
// The response has to be something a student can see that is not the slider's own number in a
// label: an echo is exactly what the rule refuses. This one says what the setting does.
const good = '<!doctype html><html><body><input type=range id=a min=0 max=10 value=2><p id=o></p><script>const a=document.getElementById("a");function u(){document.getElementById("o").textContent=Number(a.value)>=5?"the water boils":"the water is calm";if(window.report)report(a.value)}a.addEventListener("input",u);u()</script></body></html>';
const loop = '<!doctype html><html><body><script>while(true){}</script></body></html>';
const bad = '<!doctype html><html><body><script>throw new Error("boom")</script></body></html>';
// The shape that shipped on the economics lesson: the canvas and a slider share an id, so the slider
// reads the canvas, every computed number is NaN, and the readout says so. It responds to the slider,
// so the response test passed it; the words on screen are the evidence.
const nan = '<!doctype html><html><body><canvas id="c" width="300" height="200"></canvas><input type=range id="c" min=0 max=10 value=5><p id=o></p><script>var cv=document.getElementById("c"),el=document.getElementById("c"),o=document.getElementById("o");function u(){var v=Number(el.value);o.textContent="price "+v.toFixed(2)+" per unit"}el.addEventListener("input",u);u();if(window.axes)window.axes({xlabel:"x",ylabel:"y"})</script></body></html>';
ok('canCheck true with jsdom', canCheck());
const t0 = Date.now();
const [rg, rl, rb, rn] = await Promise.all([checkSim(good), checkSim(loop), checkSim(bad), checkSim(nan)]);
ok('good sim has no problems', Array.isArray(rg) && rg.length === 0, JSON.stringify(rg));
// The message may not claim the simulation hung: the check only knows its own clock ran out. It
// has to say it ran out of time, how long it took, and where it was when it stopped.
ok('endless loop is stopped and reported honestly', rl.length === 1 && /ran out of time after \d+ ms/.test(rl[0]) && /while /.test(rl[0]) && !/never finished running/.test(rl[0]), JSON.stringify(rl));
ok('script error reported', rb.some((x) => /boom/.test(x)), JSON.stringify(rb));
ok('two elements sharing an id is reported', rn.some((x) => /share the id/.test(x)), JSON.stringify(rn));
let ticks = 0; const iv = setInterval(() => ticks++, 100);
const r2 = await checkSim(loop); clearInterval(iv);
ok('main loop kept ticking during the endless loop (>=30 ticks)', ticks >= 30, 'ticks ' + ticks);
console.log('pass', pass, 'fail', fail, 'ms', Date.now() - t0);
process.exit(fail ? 1 : 0);
