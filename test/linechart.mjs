import assert from 'node:assert';
import { parseLine, zeroCrossing, domainForLine, linePoints, lineExpr, applyDeclaredLines } from '../lib/linechart.js';

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('PASS', name); };

const demand = { intercept: 100, slope: -2 };   // p = 100 - 2q
const supply = { intercept: 40, slope: 3 };     // p = 40 + 3q

ok('a line is read from the numbers it declares', () => {
  assert.deepEqual(parseLine(demand), { intercept: 100, slope: -2 });
  assert.equal(parseLine({ intercept: 1, slope: 0 }), null);
  assert.equal(parseLine({ intercept: 'x', slope: 1 }), null);
});

ok('a demand line ends where the price reaches zero', () => {
  assert.equal(zeroCrossing(demand), 50);
});

ok('a supply line has no zero crossing in the positive quadrant', () => {
  assert.equal(zeroCrossing(supply), null);
});

ok('the domain comes from the equation, not from the model', () => {
  const d = domainForLine(demand);
  assert.equal(d.ymin, 0);
  assert.equal(d.end, 50);
  assert.ok(d.xmax > 50 && d.xmax < 52, 'xmax ' + d.xmax);
});

ok('the drawn points stop at the intercept and never go below zero', () => {
  const pts = linePoints(demand);
  assert.equal(pts.length > 30, true);
  assert.equal(pts.every((p) => p.y >= 0), true);
  assert.equal(pts[0].y, 100);
  assert.ok(pts[pts.length - 1].x <= 51);
});

ok('the expression is rebuilt from the same equation', () => {
  assert.equal(lineExpr(demand), '100 - 2 * x');
  assert.equal(lineExpr(supply), '40 + 3 * x');
});

ok('a graph block takes its domain from the declared line', () => {
  const block = { type: 'graph', xmin: 0, xmax: 100, series: [{ label: 'Demand', line: demand }] };
  applyDeclaredLines(block);
  assert.equal(block.ymin, 0);
  assert.ok(block.xmax > 50 && block.xmax < 52, 'xmax ' + block.xmax);
  assert.equal(block.series[0].expr, '100 - 2 * x');
});

ok('two declared lines share the shortest physical end', () => {
  const block = { type: 'graph', series: [{ line: demand }, { line: { intercept: 120, slope: -4 } }] };
  applyDeclaredLines(block);
  assert.ok(block.xmax > 30 && block.xmax < 31, 'xmax ' + block.xmax);
});

ok('a block with no declared line is left exactly as it was', () => {
  const block = { type: 'graph', xmax: 100, series: [{ expr: 'x * 2' }] };
  applyDeclaredLines(block);
  assert.equal(block.xmax, 100);
  assert.equal(block.series[0].expr, 'x * 2');
});

console.log(n + ' passed, 0 failed');
