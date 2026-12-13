// The table shape, done so a model cannot get it wrong: flat cells, numbers only, and the
// renderer derives best responses instead of the model writing expressions.

export const TABLE_SCHEMA = {
  type: 'table',
  title: 'string',
  task: 'one line telling the student what to look for',
  rows: ['row label 0', 'row label 1'],
  cols: ['col label 0', 'col label 1'],
  cells: [{ r: 0, c: 0, a: 5, b: 5 }],
  readout: ['best', 'nash'],
};
// a = what the row player gets, b = what the column player gets. Every cell present, numbers only.

export function validateTable(spec) {
  const bad = [];
  if (!spec || spec.type !== 'table') return ['not a table spec'];
  if (!Array.isArray(spec.rows) || spec.rows.length < 2) bad.push('needs at least two rows');
  if (!Array.isArray(spec.cols) || spec.cols.length < 2) bad.push('needs at least two columns');
  if (!Array.isArray(spec.cells)) return bad.concat(['cells must be a flat list of {r,c,a,b}']);
  const n = (spec.rows || []).length * (spec.cols || []).length;
  if (spec.cells.length !== n) bad.push('expected ' + n + ' cells for ' + (spec.rows || []).length + 'x' + (spec.cols || []).length + ', got ' + spec.cells.length);
  const seen = new Set();
  spec.cells.forEach((cell, i) => {
    if (typeof cell !== 'object' || cell === null) { bad.push('cell ' + i + ' is not an object'); return; }
    for (const k of ['r', 'c', 'a', 'b']) {
      if (!(k in cell)) { bad.push('cell ' + i + ' has no ' + k); continue; }
      if (typeof cell[k] !== 'number' || !isFinite(cell[k])) bad.push('cell ' + i + '.' + k + ' is ' + JSON.stringify(cell[k]) + ', not a number');
    }
    if (typeof cell.r === 'number' && typeof cell.c === 'number') {
      if (cell.r < 0 || cell.r >= (spec.rows || []).length || cell.c < 0 || cell.c >= (spec.cols || []).length) bad.push('cell ' + i + ' points outside the grid');
      const key = cell.r + ',' + cell.c;
      if (seen.has(key)) bad.push('two cells for the same square (' + key + ')');
      seen.add(key);
    }
  });
  if (spec.readout && !Array.isArray(spec.readout)) bad.push('readout must be a list of names the renderer knows: best, nash, dominant');
  for (const r of spec.readout || []) if (!['best', 'nash', 'dominant'].includes(r)) bad.push('readout "' + r + '" is not one the renderer can compute');
  return bad;
}

export function checkTable(spec) {
  const problems = [], warnings = [];
  const cells = (spec.cells || []).filter((c) => c && isFinite(c.a) && isFinite(c.b));
  if (!cells.length) return { problems: ['no usable cells'], warnings, grid: null };
  const as = cells.map((c) => c.a), bs = cells.map((c) => c.b);
  const spread = (v) => Math.max(...v) - Math.min(...v);
  if (spread(as) === 0 && spread(bs) === 0) problems.push('every payoff is the same (' + as[0] + '): the table cannot teach a choice, because no square is better than another');
  else if (spread(as) === 0 || spread(bs) === 0) warnings.push('one player has the same payoff everywhere, so their best reply is arbitrary');
  if (cells.every((c) => c.a === 0 && c.b === 0)) problems.push('every cell is zero, which is the signature of a spec that never got filled in');
  const grid = solve(spec);
  if (grid && !grid.nash.length) warnings.push('no pure-strategy equilibrium in this table; check that is intended');
  return { problems, warnings, grid };
}

export function solve(spec) {
  const rows = (spec.rows || []).length, cols = (spec.cols || []).length;
  const at = (r, c) => (spec.cells || []).find((x) => x.r === r && x.c === c) || null;
  if (!rows || !cols) return null;
  const bestRowForCol = [];
  for (let c = 0; c < cols; c++) {
    let best = -Infinity, idx = [];
    for (let r = 0; r < rows; r++) { const cell = at(r, c); if (!cell) continue; if (cell.a > best) { best = cell.a; idx = [r]; } else if (cell.a === best) idx.push(r); }
    bestRowForCol.push(idx);
  }
  const bestColForRow = [];
  for (let r = 0; r < rows; r++) {
    let best = -Infinity, idx = [];
    for (let c = 0; c < cols; c++) { const cell = at(r, c); if (!cell) continue; if (cell.b > best) { best = cell.b; idx = [c]; } else if (cell.b === best) idx.push(c); }
    bestColForRow.push(idx);
  }
  const nash = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (bestRowForCol[c].includes(r) && bestColForRow[r].includes(c)) nash.push([r, c]);
  return { rows, cols, bestRowForCol, bestColForRow, nash };
}

const esc = (s) => String(s == null ? '' : s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));

export function renderTable(spec) {
  const g = solve(spec);
  if (!g) return '<p>no table</p>';
  const at = (r, c) => spec.cells.find((x) => x.r === r && x.c === c);
  let head = '<tr><th class="corner"><span class="mute">row \\ col</span></th>' + spec.cols.map((c) => '<th scope="col">' + esc(c) + '</th>').join('') + '</tr>';
  let body = '';
  for (let r = 0; r < g.rows; r++) {
    body += '<tr><th scope="row">' + esc(spec.rows[r]) + '</th>';
    for (let c = 0; c < g.cols; c++) {
      const cell = at(r, c);
      const isNash = g.nash.some(([nr, nc]) => nr === r && nc === c);
      const rowBest = g.bestRowForCol[c].includes(r), colBest = g.bestColForRow[r].includes(c);
      body += '<td class="' + (isNash ? 'nash' : '') + '"><span class="a">' + cell.a + '</span>, <span class="b">' + cell.b + '</span>'
        + (rowBest ? '<i class="tag r">row best</i>' : '') + (colBest ? '<i class="tag c">col best</i>' : '') + '</td>';
    }
    body += '</tr>';
  }
  const readout = (spec.readout || []).map((k) => {
    if (k === 'nash') return g.nash.length ? g.nash.map(([r, c]) => esc(spec.rows[r]) + ' / ' + esc(spec.cols[c])).join('; ') : 'none';
    if (k === 'best') return g.bestColForRow.map((cs, r) => esc(spec.rows[r]) + ' -> ' + cs.map((c) => esc(spec.cols[c])).join(' or ')).join(' | ');
    return '';
  }).filter(Boolean);
  return `<figure class="tbl"><figcaption>${esc(spec.title || '')}</figcaption>
<table><thead>${head}</thead><tbody>${body}</tbody></table>
${readout.map((t) => '<p class="out">' + t + '</p>').join('')}
${spec.task ? '<p class="task">' + esc(spec.task) + '</p>' : ''}
</figure>
<style>
.tbl{margin:0;font-family:system-ui,sans-serif;color:#111;font-size:15px}
.tbl figcaption{font-weight:600;margin-bottom:6px}
.tbl table{border-collapse:collapse;width:100%}
.tbl th,.tbl td{border:1px solid #d5d8dc;padding:8px;text-align:center;font-size:14px}
.tbl th{background:#f3f4f6}
.tbl td .a{color:#b3261e;font-weight:600}
.tbl td .b{color:#1a5fb4;font-weight:600}
.tbl td.nash{background:#fff3cd}
.tbl .tag{display:block;font-size:10px;font-style:normal;color:#666;margin-top:2px}
.tbl .out{margin:6px 0 0;font-size:13.5px;color:#333}
.tbl .task{margin:4px 0 0;font-size:13px;color:#444}
</style>`;
}
