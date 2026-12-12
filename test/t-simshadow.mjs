// A sim that names its own helper after a page hook shadows the hook, and the helper then calls
// itself. The Ohm's law sim shipped function report(...){ report(...) } and died with a stack
// overflow in the student's browser; the source gate has to refuse that by name.
import { simSourceProblems } from '../lib/generate.js';
let pass = 0, fail = 0;
const t = (n, c, x = '') => { if (c) pass++; else fail++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${c ? '' : ' ' + x}`); };
const base = (script) => '<!doctype html><html><body><canvas id="cv" width="300" height="200"></canvas><input type="range" id="a" min="0" max="10" value="5"><p id="o">current 5 A</p><script>var cv=document.getElementById("cv"),g=cv.getContext("2d");g.fillRect(5,5,20,20);' + script + '</script></body></html>';
const shadowReport = simSourceProblems(base('function report(n,v){ if(typeof report==="function") report(n,v) }'));
t('a sim that defines report() itself is refused', shadowReport.some((x) => /defines its own function report\(\)/.test(x)), JSON.stringify(shadowReport));
const shadowAxes = simSourceProblems(base('function axes(o){ o.xticks.forEach(function(){}); }'));
t('a sim that defines axes() itself is refused', shadowAxes.some((x) => /defines its own function axes\(\)/.test(x)), JSON.stringify(shadowAxes));
const shadowShape = simSourceProblems(base('function shape(s){ return s; }'));
t('a sim that defines shape() itself is refused', shadowShape.some((x) => /defines its own function shape\(\)/.test(x)), JSON.stringify(shadowShape));
const clean = simSourceProblems(base('function say(n,v){ if(window.report) window.report(n,v); } say("current",5);'));
t('a sim that uses its own helper name is allowed', !clean.some((x) => /defines its own function/.test(x)), JSON.stringify(clean));
console.log(`\n${pass}/${pass + fail} passed`);
if (fail) process.exit(1);
