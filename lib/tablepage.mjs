// The table shape as a page a student can change. The schema, the gate and the solver are the ones in
// lib/tablespec.mjs, taken as written: the model returns a flat list of {r,c,a,b} and nothing else, and
// every answer on the page is computed from those numbers. What this file adds is one thing only: the
// cells are inputs rather than printed numbers, because a payoff table a student cannot change is a
// picture, and the sim check (rightly) refuses a simulation with no control to move.
import { solve } from './tablespec.mjs';

const esc = (s) => String(s == null ? '' : s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));

export function renderTablePage(spec) {
  const s = JSON.stringify(spec).replace(/</g, '\\u003c');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(spec.title || 'Payoff table')}</title>
<style>
html,body{margin:0;background:#fff;color:#111;font-family:system-ui,sans-serif;font-size:15px}
#w{padding:10px 10px 14px}
h1{font-size:16px;margin:0 0 6px}
table{border-collapse:collapse;width:100%}
th,td{border:1px solid #d5d8dc;padding:6px;text-align:center;font-size:14px}
th{background:#f3f4f6;font-weight:600}
td.nash{background:#fff3cd}
td input{width:56px;font:inherit;padding:2px 3px;border:1px solid #ccd;border-radius:4px;text-align:right}
td input.a{color:#b3261e;font-weight:600}
td input.b{color:#1a5fb4;font-weight:600}
.tag{display:block;font-size:10px;font-style:normal;color:#666;margin-top:2px}
.out{margin:7px 0 0;font-size:13.5px;color:#222}
.note{margin:5px 0 0;font-size:12.5px;color:#555}
</style></head><body><div id="w">
<h1>${esc(spec.title || '')}</h1>
<div id="host"></div>
<div class="note">Each cell reads left to right: the row player's number, then the column player's. A yellow square is a Nash equilibrium; "row best" and "col best" mark each player's best reply against that choice.</div>
${spec.task ? `<p class="note">${esc(spec.task)}</p>` : ''}
</div>
<script>
var SPEC = ${s};
(function(){
  var host = document.getElementById('host');
  function el(t, cls, txt) { var d = document.createElement(t); if (cls) d.className = cls; if (txt != null) d.textContent = txt; return d; }
  function at(r, c) { for (var i = 0; i < SPEC.cells.length; i++) if (SPEC.cells[i].r === r && SPEC.cells[i].c === c) return SPEC.cells[i]; return null; }
  var inputs = [];
  var tbl = el('table'), thead = el('thead'), hr = el('tr');
  var corner = el('th', null, 'row \\\\ col'); corner.style.fontSize = '11px'; corner.style.color = '#555'; hr.appendChild(corner);
  SPEC.cols.forEach(function (c) { hr.appendChild(el('th', null, c)); });
  thead.appendChild(hr); tbl.appendChild(thead);
  var tbody = el('tbody');
  SPEC.rows.forEach(function (rl, r) {
    var tr = el('tr'); tr.appendChild(el('th', null, rl));
    SPEC.cols.forEach(function (cl, c) {
      var td = el('td'); var cell = at(r, c);
      var ia = el('input'); ia.type = 'number'; ia.step = 'any'; ia.value = cell.a; ia.className = 'a'; ia.setAttribute('aria-label', 'row player payoff, ' + rl + ' / ' + cl);
      var ib = el('input'); ib.type = 'number'; ib.step = 'any'; ib.value = cell.b; ib.className = 'b'; ib.setAttribute('aria-label', 'column player payoff, ' + rl + ' / ' + cl);
      var ta = el('i', 'tag'), tb2 = el('i', 'tag');
      td.appendChild(ia); td.appendChild(document.createTextNode(', ')); td.appendChild(ib); td.appendChild(ta); td.appendChild(tb2);
      ia.addEventListener('input', function () { cell.a = Number(ia.value); draw(); });
      ib.addEventListener('input', function () { cell.b = Number(ib.value); draw(); });
      inputs.push({ r: r, c: c, td: td, ia: ia, ib: ib, ta: ta, tb: tb2 });
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
  tbl.appendChild(tbody); host.appendChild(tbl);
  var outWrap = el('div'); host.appendChild(outWrap);
  // solve() comes from the server-side module and is repeated here: the page has to recompute as the
  // student edits, and it must use exactly the same rule the gate used.
  function solve() {
    var rows = SPEC.rows.length, cols = SPEC.cols.length;
    var brc = [], bcr = [];
    for (var c = 0; c < cols; c++) { var best = -Infinity, idx = []; for (var r = 0; r < rows; r++) { var x = at(r, c); if (!x) continue; if (x.a > best) { best = x.a; idx = [r]; } else if (x.a === best) idx.push(r); } brc.push(idx); }
    for (var r2 = 0; r2 < rows; r2++) { var b2 = -Infinity, i2 = []; for (var c2 = 0; c2 < cols; c2++) { var y = at(r2, c2); if (!y) continue; if (y.b > b2) { b2 = y.b; i2 = [c2]; } else if (y.b === b2) i2.push(c2); } bcr.push(i2); }
    var nash = [];
    for (var r3 = 0; r3 < rows; r3++) for (var c3 = 0; c3 < cols; c3++) if (brc[c3].indexOf(r3) >= 0 && bcr[r3].indexOf(c3) >= 0) nash.push([r3, c3]);
    return { brc: brc, bcr: bcr, nash: nash };
  }
  function draw() {
    var g = solve();
    inputs.forEach(function (it) {
      var isNash = g.nash.some(function (p) { return p[0] === it.r && p[1] === it.c; });
      it.td.className = isNash ? 'nash' : '';
      it.ta.textContent = g.brc[it.c].indexOf(it.r) >= 0 ? 'row best' : '';
      it.tb.textContent = g.bcr[it.r].indexOf(it.c) >= 0 ? 'col best' : '';
    });
    outWrap.innerHTML = '';
    (SPEC.readout || []).forEach(function (k) {
      var line = '';
      if (k === 'nash') line = 'Nash equilibrium: ' + (g.nash.length ? g.nash.map(function (p) { return SPEC.rows[p[0]] + ' / ' + SPEC.cols[p[1]]; }).join('; ') : 'none');
      else if (k === 'best') line = g.bcr.map(function (cs, r) { return SPEC.rows[r] + ' -> ' + cs.map(function (c) { return SPEC.cols[c]; }).join(' or '); }).join(' | ');
      else if (k === 'dominant') {
        var dom = SPEC.rows.filter(function (rl, r) { return g.bcr[r].length === SPEC.cols.length; }).map(function (rl) { return rl; });
        line = 'Dominant choice: ' + (dom.length ? dom.join(', ') + ' is best whatever the other player does' : 'none');
      }
      if (!line) return;
      var p = el('p', 'out', line); outWrap.appendChild(p);
      report(k, g.nash.length);
    });
  }
  if (typeof window.shape !== 'function') window.shape = function () {};
  if (typeof window.report !== 'function') window.report = function () {};
  if (typeof window.axes !== 'function') window.axes = function () {};
  shape('table');
  draw();
})();
</script></body></html>`;
}
