// The spec gate that runs before anything is drawn. Every case here is code-level: it proves what
// the gate refuses, not what a browser shows. The browser check still has to pass before a sim is
// served, and this test does not stand in for it.
import { specProblems } from '../lib/generate.js';
let pass = 0, fail = 0;
const t = (name, spec, want) => {
  const p = specProblems(spec);
  const hit = p.some((x) => new RegExp(want).test(x));
  if (hit) pass++; else fail++;
  console.log(`${hit ? 'ok  ' : 'FAIL'} ${name}${hit ? '' : ' - got: ' + JSON.stringify(p)}`);
};
const clone = (o) => JSON.parse(JSON.stringify(o));
const good = {
  type: 'plot', title: 'Launch a projectile', task: 'Move the angle. Which gives the longest range?',
  x: { label: 'Launch angle', unit: 'deg', min: 5, max: 85, step: 1, value: 30 },
  params: [{ name: 'u', label: 'Speed', unit: 'm/s', min: 5, max: 30, step: 0.5, value: 20 }],
  expr: 'u^2 * sin(2*x) / 10',
  plot: { xlabel: 'Angle (deg)', ylabel: 'Range (m)' },
  readout: [{ label: 'Range', expr: 'u^2 * sin(2*x) / 10', unit: 'm' }],
};
const p0 = specProblems(good);
if (p0.length) { fail++; console.log('FAIL a good spec is refused -', JSON.stringify(p0)); } else { pass++; console.log('ok   a good spec passes'); }
let c;
c = clone(good); c.expr = '5'; t('a flat line is refused', c, 'does not change across the slider');
c = clone(good); c.expr = 'sqrt(x-60)'; t('holes in the curve are refused', c, 'holes|not a number at');
c = clone(good); c.readout = [{ label: 'Count', expr: '-x', unit: 'bacteria' }]; t('a negative count is refused', c, 'negative');
// The lane warns rather than rejects here, and a warning is the right weight: a default at the end
// of its range is a bad lesson, not an undrawable one. Assert the warning, not a refusal.
{
  const seen = []; const w = console.warn; console.warn = (...a) => seen.push(a.join(' '));
  const p = specProblems(clone(Object.assign({}, good, { x: Object.assign({}, good.x, { value: 85 }) })));
  console.warn = w;
  const okw = p.length === 0 && seen.some((x) => /end of the range/.test(x));
  if (okw) pass++; else fail++;
  console.log(`${okw ? 'ok  ' : 'FAIL'} a default parked at the end is warned, not refused - ${JSON.stringify(p)} ${seen.join('|')}`);
}
c = clone(good); c.expr = 'asin(x/100)'; t('a function the renderer does not have is refused', c, 'asin');
c = clone(good); c.x.max = 4; c.x.min = 40; t('an inverted slider range is refused', c, 'range is empty or inverted');
c = clone(good); c.bars = [{ label: 'Cost', expr: 'sqrt(-1)', unit: 'Rs' }]; c.type = 'bars'; delete c.expr; t('a bar that is not a number is refused', c, 'not a number');
console.log(`\n${pass}/${pass + fail} passed`);
if (fail) process.exit(1);
