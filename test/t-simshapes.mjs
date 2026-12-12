// The static gate is shape-aware. A plot must declare its axes. Something that is not a plot must
// show something a student can read. Both must have a control, and a dead box is still a dead box.
import { simSourceProblems } from '../lib/generate.js';
let pass = 0, fail = 0;
const t = (n, c, why = '') => { if (c) pass++; else fail++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${c ? '' : ' - ' + why}`); };
const page = (body) => '<!doctype html><html><body>' + body + '</body></html>';

const plotOk = page('<canvas width="320" height="200"></canvas><input type="range" min="0" max="10"><script>function draw(){axes({xlabel:"time (s)",ylabel:"speed (m/s)",xticks:[0,1],yticks:[0,1]})}</script>');
t('a plot that declares its axes passes', simSourceProblems(plotOk).length === 0, JSON.stringify(simSourceProblems(plotOk)));

const plotNoAxes = page('<canvas width="320" height="200"></canvas><input type="range" min="0" max="10"><script>function draw(){plot([[0,0],[1,1]])}</script>');
const p1 = simSourceProblems(plotNoAxes);
t('a plot that draws a line and declares no axes is refused', p1.some((x) => /draws a plot but never calls/.test(x)), JSON.stringify(p1));

const tree = page('<canvas width="320" height="200" aria-label="binary search tree"></canvas><input type="range" min="1" max="9"><p id="out"></p><script>function step(){document.getElementById("out").textContent="root 5, left 3"}</script>');
t('a tree with labelled output and a control passes', simSourceProblems(tree).length === 0, JSON.stringify(simSourceProblems(tree)));

const blankTree = page('<canvas width="320" height="200"></canvas><input type="range" min="1" max="9"><script>function step(){ctx.beginPath();ctx.arc(10,10,4,0,6.28);ctx.stroke()}</script>');
const p2 = simSourceProblems(blankTree);
t('a tree that labels nothing is refused', p2.some((x) => /draws no labelled output/.test(x)), JSON.stringify(p2));

const noCanvas = page('<p id="out"></p><input type="range"><script>document.getElementById("out").textContent="hi"</script>');
t('a sim with no canvas and no svg is refused', simSourceProblems(noCanvas).some((x) => /no canvas and no svg/.test(x)), JSON.stringify(simSourceProblems(noCanvas)));

const loop = page('<canvas width="320" height="200"></canvas><input type="range"><p id="out"></p><script>document.getElementById("out").textContent="x";while(true){}</script>');
t('an unbounded loop is still refused', simSourceProblems(loop).some((x) => /unbounded loop|never ends/.test(x)), JSON.stringify(simSourceProblems(loop)));

console.log(`\n${pass}/${pass + fail} passed`);
if (fail) process.exit(1);
