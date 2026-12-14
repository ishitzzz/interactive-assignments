import { simSourceProblems, wrapSim } from '../lib/generate.js';
const base = (js) => `<!doctype html><html><head></head><body><canvas width="600" height="300"></canvas><input type="range"><script>${js}</script></body></html>`;
let pass = 0, fail = 0;
const t = (name, js, want) => {
  const probs = simSourceProblems(base(js));
  const got = probs.some((p) => /loop that never ends/.test(p));
  const ok = got === want;
  if (ok) pass++; else fail++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} (want ${want}, got ${got})`);
};
// a loop that does change its condition is fine
t('while with i++ passes', 'var i=0;while(i<5){i++;report("x",i)}', false);
t('while with += passes', 'var s=0;while(s<5){s+=1;}', false);
t('while over a queue it shifts passes', 'var q=[1,2];while(q.length){q.shift();}', false);
t('for with update clause passes', 'for(var i=0;i<9;i++){report("x",i)}', false);
t('for..of summing passes', 'var a=[1,2];var s=0;for(const v of a){s+=v;}', false);
// loops that never change their condition are refused
t('while body never touches i', 'var i=0;while(i<5){report("x",i)}', true);
t('while on a flag nobody sets', 'var done=false;while(!done){report("x",1)}', true);
t('for with empty update and no change', 'var i=0;for(;i<5;){report("x",i)}', true);
t('for..of pushing into the same array', 'var a=[1];for(const v of a){a.push(v);}', true);
// The in-page watchdog these lines used to assert was removed when the page took over the decision
// (see test/t-watchdog.mjs and test/t-heartbeat.mjs). A test for a marker that no longer exists is
// permanently red, and permanent red teaches everyone to ignore red. This file is about loop
// detection; the one watchdog fact that still belongs here is that the wrapper does not stop itself.
const wrapped = wrapSim('<!doctype html><html><head><title>x</title></head><body><canvas></canvas></body></html>');
const wd = (name, cond) => { if (cond) pass++; else fail++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`); };
wd('the wrapped page does not stop itself', !/BUDGET=/.test(wrapped) && !/ia-timeout/.test(wrapped) && !/did not finish/.test(wrapped));
console.log(`\n${pass}/${pass + fail} passed`);
if (fail) process.exit(1);
