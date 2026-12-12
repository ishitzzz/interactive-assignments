// A simulation that runs on its own never finishes, and the browser check then kills it after its
// time limit: a whole round spent and nothing the model can act on. These shapes are refused
// statically, with a reason, before the check runs.
const { simSourceProblems } = await import('../lib/generate.js');
let pass = 0, fail = 0;
const ok = (c, name, extra = '') => { if (c) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name, '-', extra); } };

const base = (js) => `<!doctype html><html><body>
<canvas id="c" width="380" height="260"></canvas>
<input type="range" id="s" min="0" max="10" value="5"><div id="out">5</div>
<button id="b">step</button>
<script>
axes({xlabel:'time (s)', ylabel:'height (m)', xticks:[0,1,2], yticks:[0,5,10]});
report('height',5);
${js}
</script></body></html>`;

const reasons = (html) => simSourceProblems(html).join(' | ');

ok(reasons(base('')).length === 0, 'a step-driven simulation passes the static gate', reasons(base('')));
ok(/unbounded loop/.test(reasons(base('while(true){ x++; }'))), 'while(true) is refused as an unbounded loop');
ok(/unbounded loop/.test(reasons(base('for(;;){ x++; }'))), 'for(;;) is refused as an unbounded loop');
ok(/setInterval/.test(reasons(base('setInterval(function(){ tick(); }, 16);'))), 'setInterval is refused as a timer that runs on its own');
ok(/bounded counter/.test(reasons(base('function d(){ draw(); requestAnimationFrame(d); } d();'))), 'an animation frame with no bounded counter is refused');
ok(!/bounded counter/.test(reasons(base('let n=0; function d(){ if(n++<60){ draw(); requestAnimationFrame(d); } } d();'))), 'an animation frame with a finite counter is allowed');
ok(!/unbounded loop/.test(reasons(base('document.getElementById("b").onclick=function(){ step(); };'))), 'a button that advances one step is allowed');
ok(/never finishes/.test(reasons(base('while(true){}'))), 'the reason says the shape never finishes, so the next round knows what to fix');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
