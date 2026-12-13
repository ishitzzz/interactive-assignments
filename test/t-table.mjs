import { validateTable, checkTable, solve, renderTable } from '../lib/tablespec.mjs';
import { writeFileSync } from 'node:fs';

const PD = {
  type: 'table', title: "Prisoner's dilemma",
  task: 'Each prisoner chooses without talking to the other. Where do both end up?',
  rows: ['Confess', 'Stay silent'], cols: ['Confess', 'Stay silent'],
  cells: [
    { r: 0, c: 0, a: -3, b: -3 }, { r: 0, c: 1, a: 0, b: -10 },
    { r: 1, c: 0, a: -10, b: 0 }, { r: 1, c: 1, a: -1, b: -1 },
  ],
  readout: ['best', 'nash'],
};
const clone = (o) => JSON.parse(JSON.stringify(o));
const verdict = (tag, spec) => {
  const v = validateTable(spec);
  const c = v.length ? { problems: [], warnings: [] } : checkTable(spec);
  const bad = v.concat(c.problems);
  console.log((bad.length ? 'REJECT ' : 'pass   ') + tag.padEnd(44) + (bad[0] || c.warnings[0] || '').slice(0, 78));
  return bad;
};

console.log('--- the correct table');
verdict("prisoner's dilemma, flat cells", PD);
const g = solve(PD);
console.log('   solver: nash =', JSON.stringify(g.nash.map(([r, c]) => [PD.rows[r], PD.cols[c]])));

console.log('\n--- the three failures seen live, in the shape they arrived');
const zeros = clone(PD); zeros.cells = zeros.cells.map((c) => ({ ...c, a: 0, b: 0 }));
verdict('every cell zero (built, but teaches nothing)', zeros);
const labels = clone(PD); labels.readout = ['Confess', 'Stay silent'];
verdict('readout written as row labels', labels);
const xcell = clone(PD); xcell.cells[2].a = 'x';
verdict('an "x" where a number belonged', xcell);
const nested = { type: 'table', title: 'nested', rows: ['a', 'b'], cols: ['c', 'd'], cells: [[{ a: 1, b: 2 }, { a: 3, b: 4 }], [{ a: 5, b: 6 }, { a: 7, b: 8 }]], readout: ['nash'] };
verdict('cells nested as a 2x2 grid of arrays', nested);

console.log('\n--- mechanical mutations of a correct table');
const muts = [
  ['a cell is missing', (s) => { s.cells.pop(); }],
  ['two cells for the same square', (s) => { s.cells[1] = { ...s.cells[0] }; }],
  ['a cell points outside the grid', (s) => { s.cells[0].r = 5; }],
  ['a payoff written as a string', (s) => { s.cells[0].a = '-3'; }],
  ['a payoff is null', (s) => { s.cells[1].b = null; }],
  ['one extra cell', (s) => { s.cells.push({ r: 0, c: 0, a: 1, b: 1 }); }],
  ['rows missing', (s) => { delete s.rows; }],
  ['one player constant everywhere', (s) => { s.cells = s.cells.map((c) => ({ ...c, b: 0 })); }],
  ['no pure equilibrium (matching pennies)', (s) => { s.cells = [{ r: 0, c: 0, a: 1, b: -1 }, { r: 0, c: 1, a: -1, b: 1 }, { r: 1, c: 0, a: -1, b: 1 }, { r: 1, c: 1, a: 1, b: -1 }]; }],
  ['readout asks for a field that does not exist', (s) => { s.readout = ['expectedValue']; }],
];
let rejected = 0;
for (const [tag, fn] of muts) { const s = clone(PD); fn(s); if (verdict(tag, s).length) rejected++; }
console.log('\nrejected: ' + rejected + ' of ' + muts.length + ' mutations, plus all four live failures');

writeFileSync('table.html', '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;padding:12px;max-width:420px;font-family:system-ui}</style></head><body>' + renderTable(PD) + '</body></html>');
console.log('wrote table.html');
