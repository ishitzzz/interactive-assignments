// The lane decides what the picture must be; the spec decides what is drawn. Nothing compared the two,
// so a crossing lane shipped a one-curve plot and every check passed it. This asserts the comparison.
import { shapeProblemsFor } from '../lib/generate.js';
let pass = 0, fail = 0; const ok = (n, c, x = '') => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + x)); };
ok('a meet lane refuses a one-curve plot', shapeProblemsFor('meet', { type: 'plot', expr: 'x' }).length === 1, JSON.stringify(shapeProblemsFor('meet', { type: 'plot' })));
ok('and says what it needs', /type "meet"/.test(shapeProblemsFor('meet', { type: 'plot' })[0]), shapeProblemsFor('meet', { type: 'plot' })[0]);
ok('a meet lane accepts a meet spec', shapeProblemsFor('meet', { type: 'meet', lines: [{}, {}] }).length === 0);
ok('a grow lane refuses a plot', shapeProblemsFor('grow', { type: 'plot' }).length === 1);
ok('a table lane refuses a meet', shapeProblemsFor('table', { type: 'meet' }).length === 1);
ok('a plot lane is not constrained to a type', shapeProblemsFor('plot', { type: 'meet' }).length === 0 && shapeProblemsFor('plot', { type: 'plot' }).length === 0);
ok('freeform has no shape to assert', shapeProblemsFor('freeform', { type: 'plot' }).length === 0);
ok('no spec, no problem', shapeProblemsFor('meet', null).length === 0);
console.log(`\n${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
