// The liveness check must judge a sim by what changes, not by how often it draws.
// A sim that redraws every frame with a dead slider still bumps a draw-call count, so a
// count-based check accepts it. These two inline sims pin both directions: the dead one
// must be rejected, the live one must be accepted.
import { checkSimLite } from '../lib/simcheck-core.js';
import { wrapSim } from '../lib/generate.js';

let pass = 0, fail = 0;
const ok = (cond, name, extra) => { if (cond) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name + (extra ? ' | ' + extra : '')); } };

const page = (body, script) => '<!doctype html><html><body>' + body + '<canvas id="c" width="300" height="200"></canvas><script>' + script + '</script></body></html>';

const HEAD = "var cv=document.getElementById('c'), ctx=cv.getContext('2d'), wIn=document.getElementById('w'), wv=document.getElementById('wv');"
  + "axes({xlabel:'Width w (cm)',ylabel:'Area A (cm2)',xticks:[1,5,10],yticks:[0,50,100]});";

// Dead: the slider writes its own value into a label; the drawing never changes.
const dead = page(
  '<label>Width <span id="wv">4</span></label><input id="w" type="range" min="1" max="10" value="4" step="0.5">',
  HEAD + "function draw(){ctx.clearRect(0,0,300,200);ctx.fillStyle='#345';ctx.fillRect(20,20,120,60);}"
  + "wIn.addEventListener('input',function(){wv.textContent=wIn.value;});draw();");

// Dead and animating: the op log moves every frame with nothing touched, so a control response
// cannot be proven either way. It must be "could not be judged", never a defect: a defect here
// would send a working sim into the repair prompt.
const deadAnim = page(
  '<label>Width <span id="wv">4</span></label><input id="w" type="range" min="1" max="10" value="4" step="0.5">',
  HEAD + "function draw(){ctx.clearRect(0,0,300,200);ctx.fillStyle='#345';ctx.fillRect(20,20,120,60);}"
  + "wIn.addEventListener('input',function(){wv.textContent=wIn.value;});draw();setInterval(draw,16);");

// Live: the slider changes what is drawn and the label.
const live = page(
  '<label>Width <span id="wv">4</span></label><input id="w" type="range" min="1" max="10" value="4" step="0.5">',
  HEAD + "function draw(){var w=Number(wIn.value)*24;ctx.clearRect(0,0,300,200);ctx.fillStyle='#345';ctx.fillRect(20,20,w,60);}"
  + "wIn.addEventListener('input',function(){wv.textContent=wIn.value;draw();});draw();");

const deadProblems = await checkSimLite(wrapSim(dead));
const liveProblems = await checkSimLite(wrapSim(live));
const animProblems = await checkSimLite(wrapSim(deadAnim));
ok(deadProblems.some((p) => /changed nothing visible/.test(p)), 'lite path rejects a dead slider that echoes its own label', JSON.stringify(deadProblems));
ok(!liveProblems.some((p) => /changed nothing visible/.test(p)), 'lite path accepts a slider that changes the drawing', JSON.stringify(liveProblems));
ok(!animProblems.some((p) => /changed nothing visible/.test(p)), 'an animating sim is not called dead (could not be judged is not a defect)', JSON.stringify(animProblems));
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
