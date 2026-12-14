// The unit rule: a unit must be a real unit, and two quantities that are not the same thing must not
// share one. Two labels naming the SAME quantity may: "Demand price" and "Supply price" are both a
// price, and refusing them made a valid market spec unbuildable on build 356.
import { checkUnits } from '../lib/units.mjs';

let pass = 0, fail = 0;
const t = (name, spec, want) => {
  const got = checkUnits(spec);
  const ok = want === 'ok' ? got.length === 0 : got.some((p) => p.includes(want));
  if (ok) { pass++; console.log('ok   ' + name); }
  else { fail++; console.log('FAIL ' + name + ' -> ' + (got.join(' | ') || 'no problems')); }
};

t('two prices sharing rupees is correct', { x: { label: 'Demand price', unit: 'rupees' }, params: [{ label: 'Supply price', unit: 'rupees' }] }, 'ok');
t('initial and final speed share m/s', { x: { label: 'Initial speed', unit: 'm/s' }, params: [{ label: 'Final speed', unit: 'm/s' }] }, 'ok');
t('price and quantity may not share rupees', { x: { label: 'price', unit: 'rupees' }, params: [{ label: 'quantity', unit: 'rupees' }] }, 'cannot share one unit');
t('mass and distance are fine', { x: { label: 'mass', unit: 'kg' }, params: [{ label: 'distance', unit: 'm' }] }, 'ok');
t('an invented unit is refused', { x: { label: 'price', unit: 'furlongs per fortnight' }, params: [] }, 'is not a unit');
t('a counting word may be shared', { x: { label: 'apples', unit: 'units' }, params: [{ label: 'oranges', unit: 'units' }] }, 'ok');

console.log(pass + '/' + (pass + fail) + ' passed');
process.exit(fail ? 1 : 0);
