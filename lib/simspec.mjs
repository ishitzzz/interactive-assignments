import { AXIS_SRC } from './axis.mjs';
import { renderTablePage } from './tablepage.mjs';
// Sim spec -> self-contained HTML, rendered by tested code instead of generated markup.
// Contract kept from generated sims: window.report(k, v), axes({...}), sliders relay ctl messages.

export const SPEC_SCHEMA = {
  type: 'plot | motion | bars | meet | grow | table',
  title: 'string, shown as the heading',
  task: 'one line of instruction, never repeats the page text above it',
  x: '{label, unit, min, max, step, value} the control the student moves',
  params: '[{name, label, unit, min, max, step, value}] other sliders (speed, mass...)',
  expr: 'the relation, in x and the params, using + - * / ^ sin cos tan sqrt pi',
  plot: '{xlabel, ylabel} axis titles with units',
  readout: '[{label, expr, unit}] numbers shown under the plot',
  bars: '[{label, expr, unit}] for the bars type',
  motion: '{xt, yt, tmax} parametric path for the motion type',
  meet: '{x, y, lines:[{name, role, atMin, atMax}], shift:{line, by, min, max, step, value}} two straight lines from four prices; the slope, the intercept and the crossing are derived by the renderer; the areas above and below the crossing price are shaded',
  grow: '{kind:"bst"} a structure that grows as values are inserted; x is the value to insert',
  table: '{rowLabel, colLabel, rows:[labels], cols:[labels], fields:[one label per number in a cell], cells:[numbers row by row], keys:[[[varName,...],...],...]} a grid the student edits; keys name the cells for the readout expressions',
};

const esc = (s) => String(s == null ? '' : s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));

export function renderSim(spec) {
  // A table is not a curve: it is drawn by its own page, which computes every answer from the
  // numbers in the grid.
  if (spec && spec.type === 'table') return renderTablePage(spec);
  const s = JSON.stringify(spec).replace(/</g, '\\u003c');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(spec.title || 'Simulation')}</title>
<style>
html,body{margin:0;background:#fff;color:#111;font-family:system-ui,sans-serif;font-size:15px;line-height:1.35}
#w{padding:10px 10px 6px}
h1{font-size:16px;margin:0 0 6px}
canvas{display:block;width:100%;height:230px;background:#f7fbff;border:1px solid #ccd;border-radius:6px}
/* The crossing sim carries axis titles under the plot, so it gives back the room they take from the
   card height instead of pushing the readouts past the frame the lesson gives it. */
.row{display:flex;gap:10px;align-items:center;margin-top:7px}
label{flex:1 1 110px;font-size:13.5px}
input[type=range]{flex:2 1 150px;height:26px}
.val{min-width:62px;text-align:right;font-variant-numeric:tabular-nums}
.out{display:flex;gap:14px;flex-wrap:wrap;margin-top:6px}
.out b{font-variant-numeric:tabular-nums}
.note{font-size:13px;color:#444;margin-top:5px}
</style></head><body><div id="w">
<h1>${esc(spec.title || '')}</h1>
<canvas id="c" width="380" height="230"${spec && spec.type === 'meet' ? ' style="height:198px"' : ''}></canvas>
<!-- The readouts and the stage caption come before the controls. Under the controls they sat behind
     the sticky Continue bar at phone width, and a student could only see them by scrolling the card. -->
<div class="out" id="out"></div>
<div id="ctl"></div><div id="btns"></div>
${spec.task ? `<p class="note">${esc(spec.task)}</p>` : ''}
</div>
<script>
var SPEC = ${s};
(function(){
  // The renderer reads SPEC.plot.xlabel in several shapes. A spec that arrives without a plot
  // object crashed the whole sim at runtime with "Cannot read properties of undefined (reading
  // 'xlabel')", which the check reported as a JS error and the helper then could not show the
  // student anything. Defaults here mean a thin spec draws a plain picture instead of throwing.
  SPEC = SPEC || {}; SPEC.plot = SPEC.plot || {}; SPEC.x = SPEC.x || { name: 'x', min: 0, max: 100, value: 50 };
  if (typeof window.axes !== 'function') window.axes = function () {};
  if (typeof window.report !== 'function') window.report = function () {};
  // A structure is not a plot, so it declares what it is: the check then asks it for a visible
  // labelled output (which it has) instead of demanding axis titles it has no use for.
  if (typeof window.shape !== 'function') window.shape = function () {};
  var cv = document.getElementById('c'), ctx = cv.getContext('2d');
  var state = {};
  function num(v, d) { var n = Number(v); return isFinite(n) ? n : d; }
  function tokenize(src) {
    var s = String(src).replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-')
      .replace(/π/g, ' pi ').replace(/√/g, ' sqrt ').replace(/²/g, '^2').replace(/³/g, '^3');
    var out = [], i = 0;
    while (i < s.length) {
      var c = s[i];
      if (/\\s/.test(c)) { i++; continue; }
      if (/[0-9.]/.test(c)) { var j = i; while (j < s.length && /[0-9.]/.test(s[j])) j++; out.push({ t: 'n', v: Number(s.slice(i, j)) }); i = j; continue; }
      if (/[a-zA-Z_]/.test(c)) { var k = i; while (k < s.length && /[a-zA-Z_0-9]/.test(s[k])) k++; out.push({ t: 'i', v: s.slice(i, k).toLowerCase() }); i = k; continue; }
      if ('+-*/^(),'.indexOf(c) >= 0) { out.push({ t: c }); i++; continue; }
      i++;
    }
    return out;
  }
  function evaluate(src, vars) {
    var tk = tokenize(src), p = 0;
    function pk() { return tk[p]; }
    function eat(t) { if (tk[p] && tk[p].t === t) { p++; return true; } return false; }
    function prim() {
      var t = pk(); if (!t) return null;
      if (t.t === 'n') { p++; return t.v; }
      if (t.t === '(') { p++; var v = ex(); if (!eat(')')) return null; return v; }
      if (t.t === 'i') {
        p++;
        if (pk() && pk().t === '(') {
          p++; var a = ex(); if (!eat(')')) return null;
          if (a === null) return null;
          // Angles are in degrees unless the spec says its relation is written in radians. The plot
          // gate refuses a wave that is written in radians and read as degrees, and this is the other
          // half of that fix: once a spec declares "trig": "rad", the picture is drawn the same way
          // the gate measured it.
          var d = (SPEC.trig === 'rad') ? 1 : Math.PI / 180;
          if (t.v === 'sin') return Math.sin(a * d);
          if (t.v === 'cos') return Math.cos(a * d);
          if (t.v === 'tan') return Math.tan(a * d);
          if (t.v === 'sqrt') return Math.sqrt(a);
          if (t.v === 'abs') return Math.abs(a);
          if (t.v === 'log') return Math.log(a);
          // The small set a school topic actually needs. A refusal for a function that would evaluate
          // fine is a false rejection that costs a whole lesson, and ceil and log2 cost nothing here.
          if (t.v === 'ln') return Math.log(a);
          if (t.v === 'exp') return Math.exp(a);
          if (t.v === 'ceil') return Math.ceil(a);
          if (t.v === 'floor') return Math.floor(a);
          if (t.v === 'log2') return Math.log2(a);
          if (t.v === 'sign') return Math.sign(a);
          if (t.v === 'min' || t.v === 'max') {
            if (!eat(',')) return null;
            var b2 = ex(); if (!eat(')') || b2 === null) return null;
            return t.v === 'min' ? Math.min(a, b2) : Math.max(a, b2);
          }
          return null;
        }
        if (t.v === 'pi') return Math.PI;
        if (t.v === 'e') return Math.E;
        if (t.v in vars && isFinite(vars[t.v])) return vars[t.v];
        // Identifiers are lowercased when tokenized, so a param named R or F would never resolve.
        // Physics names are uppercase (R, F, V, I) and that cost four of six topics a blank plot.
        for (var kk in vars) if (kk.toLowerCase() === t.v && isFinite(vars[kk])) return vars[kk];
        return null;
      }
      return null;
    }
    function un() { if (eat('-')) { var v = un(); return v === null ? null : -v; } return pw(); }
    function pw() { var b = prim(); if (b === null) return null; if (eat('^')) { var e = un(); return e === null ? null : Math.pow(b, e); } return b; }
    function tm() {
      var v = un(); if (v === null) return null;
      for (;;) {
        var t = pk(); if (!t) break;
        if (t.t === '*') { p++; var r = un(); if (r === null) return null; v *= r; continue; }
        if (t.t === '/') { p++; var q = un(); if (q === null || q === 0) return null; v /= q; continue; }
        if (t.t === 'n' || t.t === 'i' || t.t === '(') { var w = un(); if (w === null) return null; v *= w; continue; }
        break;
      }
      return v;
    }
    function ex() {
      var v = tm(); if (v === null) return null;
      for (;;) {
        var t = pk(); if (!t) break;
        if (t.t === '+') { p++; var r = tm(); if (r === null) return null; v += r; continue; }
        if (t.t === '-') { p++; var q = tm(); if (q === null) return null; v -= q; continue; }
        break;
      }
      return v;
    }
    var out = ex();
    return (out === null || !isFinite(out)) ? null : out;
  }
  var sliders = [];
  function addSlider(cfg, key) {
    var row = document.createElement('div'); row.className = 'row';
    var lab = document.createElement('label'); lab.textContent = cfg.label + (cfg.unit ? ' (' + cfg.unit + ')' : '');
    var inp = document.createElement('input');
    inp.type = 'range'; inp.min = num(cfg.min, 0); inp.max = num(cfg.max, 100);
    inp.step = num(cfg.step, 1); inp.value = num(cfg.value, num(cfg.min, 0));
    inp.id = 's_' + key;
    var val = document.createElement('span'); val.className = 'val';
    lab.setAttribute('for', inp.id);
    row.appendChild(lab); row.appendChild(inp); row.appendChild(val);
    document.getElementById('ctl').appendChild(row);
    state[key] = Number(inp.value);
    sliders.push({ key: key, inp: inp, val: val, unit: cfg.unit || '', digits: String(cfg.step || 1).split('.')[1] ? String(cfg.step).split('.')[1].length : 0 });
    inp.addEventListener('input', function () {
      state[key] = Number(inp.value);
      draw();
      try { parent.postMessage({ ia: 'ctl', i: sliders.findIndex(function (s) { return s.key === key; }), v: inp.value }, '*'); } catch (e) {}
    });
  }
  var XN = SPEC.x.name || 'x';
  // The axis arithmetic is the one in lib/axis.mjs, injected verbatim: one computation, not two.
  ${AXIS_SRC}
  // The axis arithmetic is the one in lib/axis.mjs, injected verbatim: one computation, not two.
  // A table has no control to slide: the cells are the controls, so a slider row here would be a
  // control that does nothing.
  if (SPEC.type !== 'table') {
    // The meet shape has no intercept sliders: its one control moves a whole line, so the crossing
    // travels. A slider on the quantity axis would change nothing on the picture.
    if (SPEC.type === 'meet' && SPEC.shift) {
      var SH = SPEC.shift;
      // The label is the line's own name. "Move demand" wrapped to two lines in the label column at
      // phone width, and the task sentence above already says to move it.
      addSlider({ label: String(SH.line || 'Line'), unit: '', min: SH.min, max: SH.max, step: SH.step, value: SH.value }, 'shift');
    } else {
      addSlider(SPEC.x, XN);
      (SPEC.params || []).forEach(function (p) { addSlider(p, p.name); });
    }
  }
  // A grid the student edits, with a computed result underneath. Some ideas are a matrix of numbers
  // that interact (a payoff table, a transition table), and no curve shape can draw them: forced
  // into a plot, the game-theory lesson came back as a crossing with no data and a readout that
  // contradicted itself. This shape draws the grid itself.
  function cellName(t, r, c, f) {
    var k = t.keys && t.keys[r] && t.keys[r][c];
    if (Array.isArray(k) && k[f]) return String(k[f]);
    if (typeof k === 'string' && !(t.fields && t.fields.length)) return k;
    return 'c' + r + c + (t.fields && t.fields.length ? 'f' + f : '');
  }
  // Cells arrive as one flat list of numbers, row by row, with the dimensions given separately.
  // The nested form (rows of columns of numbers) is what the model mis-nested on the first live
  // table, so the flat form is what it is asked for; the nested form is still read for older specs.
  function cellVals(t, r, c, nf, cols) {
    var cells = t.cells || [];
    if (cells.length && !Array.isArray(cells[0])) {
      var base = ((r * cols) + c) * nf;
      return cells.slice(base, base + nf);
    }
    var cell = cells[r] && cells[r][c];
    return Array.isArray(cell) ? cell : [cell];
  }
  var cellInputs = [];
  function buildTable() {
    var t = SPEC.table || {};
    var rows = t.rows || [], cols = t.cols || [], fields = t.fields || [];
    var nf = fields.length ? fields.length : 1;
    cellInputs = [];
    var tbl = document.createElement('table');
    tbl.style.cssText = 'border-collapse:collapse;width:100%;font-size:13.5px;margin-top:4px';
    var hr = document.createElement('tr');
    var corner = document.createElement('th'); corner.textContent = t.colLabel || '';
    corner.style.cssText = 'text-align:left;padding:4px 6px;font-weight:600;font-size:12.5px;color:#444';
    hr.appendChild(corner);
    cols.forEach(function (c) { var th = document.createElement('th'); th.textContent = c; th.style.cssText = 'padding:4px 6px;font-weight:600;border-bottom:1px solid #ccd'; hr.appendChild(th); });
    tbl.appendChild(hr);
    rows.forEach(function (rl, r) {
      var tr = document.createElement('tr');
      var th = document.createElement('th'); th.textContent = rl; th.style.cssText = 'text-align:left;padding:4px 6px;font-weight:600';
      tr.appendChild(th);
      cols.forEach(function (cl, c) {
        var td = document.createElement('td'); td.style.cssText = 'padding:3px 4px;border-left:1px solid #e2e6ea';
        var vals = cellVals(t, r, c, nf, cols);
        for (var f = 0; f < nf; f++) {
          var nm = cellName(t, r, c, f);
          var inp = document.createElement('input');
          inp.type = 'number'; inp.step = 'any'; inp.id = 't_' + nm;
          inp.value = num(vals[f], 0);
          inp.setAttribute('aria-label', (fields[f] || cl) + ' when ' + rl);
          inp.style.cssText = 'width:' + (nf > 1 ? '58px' : '100%') + ';font:inherit;padding:2px 4px;border:1px solid #ccd;border-radius:4px;text-align:right;background:#fff';
          (function (nm2, inp2) {
            inp2.addEventListener('input', function () {
              state[nm2] = num(inp2.value, 0);
              draw();
              try { parent.postMessage({ ia: 'ctl', i: 0, v: inp2.value }, '*'); } catch (e) {}
            });
          }(nm, inp));
          state[nm] = Number(inp.value);
          cellInputs.push({ nm: nm, inp: inp, r: r, c: c, f: f });
          td.appendChild(inp);
          if (nf > 1 && f < nf - 1) td.appendChild(document.createTextNode(' '));
        }
        tr.appendChild(td);
      });
      tbl.appendChild(tr);
    });
    var host = document.getElementById('ctl'); host.innerHTML = ''; host.appendChild(tbl);
    var lines = [];
    if (nf > 1) lines.push('Each cell reads ' + fields.join(' then ') + '.');
    if (t.rowLabel) lines.push('Rows are ' + t.rowLabel + '.');
    if (t.colLabel) lines.push('Columns are ' + t.colLabel + '.');
    if (bestReplyOn()) lines.push('The outlined number in each column is the row player\u2019s best reply; the outlined number in each row is the column player\u2019s.' + (betterOf(0) === 'lower' ? ' A lower number is the better outcome here.' : ' A higher number is the better outcome here.'));
    if (lines.length) { var lg = document.createElement('p'); lg.className = 'note'; lg.textContent = lines.join(' '); host.appendChild(lg); }
    markBestReply();
  }
  // A payoff grid teaches nothing unless the student can see which choice answers which. With two
  // players in a cell, each player's best reply against the other's choice is computed from the
  // cells on screen and outlined: highest of the first field down each column, highest of the second
  // field across each row. Nothing is stored or guessed; move a number and the outlines move.
  function bestReplyOn() {
    var t = SPEC.table || {};
    return Array.isArray(t.fields) && t.fields.length === 2 && t.bestReply !== false && !!(t.rows && t.cols);
  }
  // Which way is better is a fact about the table, not something the renderer can see: years in
  // prison and costs are lower-is-better, payoffs and profit are higher-is-better, and the same game
  // written either way is the same game. The spec carries it per field; guessing "highest" outlined
  // the worse outcome and taught the opposite of the lesson.
  function betterOf(f) {
    var b = (SPEC.table || {}).better;
    if (Array.isArray(b)) return b[f] === 'lower' ? 'lower' : 'higher';
    return b === 'lower' ? 'lower' : 'higher';
  }
  function bestIn(vals, dir) {
    var bi = -1, bv = null;
    for (var i2 = 0; i2 < vals.length; i2++) {
      var v = vals[i2];
      if (v === null || !isFinite(v)) continue;
      if (bi < 0 || (dir === 'lower' ? v < bv : v > bv)) { bv = v; bi = i2; }
    }
    return bi;
  }
  function markBestReply() {
    if (!cellInputs.length) return;
    var t = SPEC.table || {};
    var rows = (t.rows || []).length, cols = (t.cols || []).length;
    var best = {};
    if (bestReplyOn()) {
      for (var c = 0; c < cols; c++) {
        var colVals = [];
        for (var r = 0; r < rows; r++) colVals.push(num(state[cellName(t, r, c, 0)], null));
        var bi = bestIn(colVals, betterOf(0));
        if (bi >= 0) best[cellName(t, bi, c, 0)] = true;
      }
      for (var r2 = 0; r2 < rows; r2++) {
        var rowVals = [];
        for (var c2 = 0; c2 < cols; c2++) rowVals.push(num(state[cellName(t, r2, c2, 1)], null));
        var bj = bestIn(rowVals, betterOf(1));
        if (bj >= 0) best[cellName(t, r2, bj, 1)] = true;
      }
    }
    cellInputs.forEach(function (ci) {
      var on = !!best[ci.nm];
      ci.inp.style.borderColor = on ? '#c9542a' : '#ccd';
      ci.inp.style.borderWidth = on ? '2px' : '1px';
      ci.inp.style.background = on ? '#fff4ee' : '#fff';
      ci.inp.title = on ? 'best reply' : '';
    });
  }
  if (SPEC.type === 'table') { cv.style.display = 'none'; shape('table'); buildTable(); }
  function fmt(n, d) { return n === null ? '--' : (d ? n.toFixed(d) : String(Math.round(n))); }
  function vars() { var v = {}; for (var k in state) v[k] = state[k]; return v; }
  // The left margin holds the rotated y title plus the tick numbers, so it is wider than the rest,
  // and how much wider depends on the numbers themselves: "0.001" and "1,250" do not need the same
  // room, and a fixed 56px cut the wide ones off at the edge of the canvas. This measures the widest
  // tick in the font the canvas actually draws it in, then adds the strip the rotated title needs.
  // Every renderer calls this one function, so a plot and a motion picture reserve the same gutter
  // for the same labels instead of each carrying its own idea of 56px.
  function tickFont() { return '11px system-ui'; }
  function axisGutter(tickTexts, ytitle) {
    ctx.save(); ctx.font = tickFont();
    var w = 0;
    (tickTexts || []).forEach(function (t) { var m = ctx.measureText(String(t)); if (m.width > w) w = m.width; });
    ctx.restore();
    var titleStrip = ytitle ? 18 : 0;
    return Math.max(34, Math.ceil(titleStrip + w + 10));
  }
  function plotBox(g) { return { x0: g || 56, y0: 14, x1: cv.width - 14, y1: cv.height - 30 }; }
  function drawPlot() {
    var b = plotBox(), v = vars();
    var dom = SPEC.x; var lo = num(dom.min, 0), hi = num(dom.max, 100);
    var pts = [], ymin = Infinity, ymax = -Infinity;
    // The y range covers every value the params can reach, not just the current one. Fitting to the
    // current curve alone makes the picture identical for every setting: a steeper line and a
    // flatter one both fill the same box, so moving a parameter slider changes only the tick
    // numbers and the student sees nothing happen. A fixed frame lets the curve rotate in view.
    var spans = [v];
    (SPEC.params || []).forEach(function (p) {
      var lo2 = num(p.min, v[p.name]), hi2 = num(p.max, v[p.name]);
      var a = {}; for (var k in v) a[k] = v[k]; a[p.name] = lo2; spans.push(a);
      var b = {}; for (var k2 in v) b[k2] = v[k2]; b[p.name] = hi2; spans.push(b);
    });
    spans.forEach(function (sv, si) {
      for (var i = 0; i <= 120; i++) {
        var xv = lo + (hi - lo) * i / 120, vv = {}; for (var k3 in sv) vv[k3] = sv[k3]; vv.x = xv;
        var y = evaluate(SPEC.expr, vv);
        if (y === null || !isFinite(y) || Math.abs(y) > 1e6) continue;
        if (si === 0) pts.push([xv, y]);
        if (y < ymin) ymin = y; if (y > ymax) ymax = y;
      }
    });
    if (!pts.length) return;
    if (!isFinite(ymin)) return;
    // The range and the ticks come from one shared computation, not from this renderer's own idea of
    // four equal parts: a curve that peaked at 255 used to sit in the bottom quarter of a frame whose
    // axis ran to 1102, with ticks at 276 and 551.
    var yAx = niceAxis(ymin, ymax, { floorZero: ymin >= 0, headroom: 1.1 });
    ymin = yAx.min; ymax = yAx.max;
    var xAx = niceAxis(lo, hi, { headroom: 1.0, want: 5 });
    var xTicks = xAx.ticks.filter(function (t) { return t >= lo - 1e-9 && t <= hi + 1e-9; });
    if (xTicks.length < 2) xTicks = [lo, (lo + hi) / 2, hi];
    var ytitle0 = (SPEC.plot && SPEC.plot.ylabel) ? String(SPEC.plot.ylabel) : '';
    var yLabels = yAx.ticks.filter(function (t) { return t >= ymin - 1e-9 && t <= ymax + 1e-9; }).map(function (t) { return tickLabel(t, yAx.step); });
    b = plotBox(axisGutter(yLabels, ytitle0));
    var sx = function (x) { return b.x0 + (x - lo) / (hi - lo) * (b.x1 - b.x0); };
    var sy = function (y) { return b.y1 - (y - ymin) / (ymax - ymin) * (b.y1 - b.y0); };
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.strokeStyle = '#9aa'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(b.x0, b.y1); ctx.lineTo(b.x1, b.y1); ctx.moveTo(b.x0, b.y1); ctx.lineTo(b.x0, b.y0); ctx.stroke();
    ctx.fillStyle = '#334'; ctx.font = tickFont();
    // The y axis carries its own title on the canvas. Without it the numbers on the left have no
    // meaning on the picture itself, and a student reading the chart alone cannot say what is being
    // measured. The x title is drawn by the axis chrome below the frame; this one has to be rotated
    // into the left margin, so the box leaves room for it.
    var ytitle = ytitle0;
    if (ytitle) {
      ctx.save();
      ctx.translate(11, (b.y0 + b.y1) / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = 'center';
      ctx.fillText(ytitle, 0, 0);
      ctx.restore();
      ctx.textAlign = 'start';
    }
    // Right-aligned against the frame, so the numbers sit between the rotated title and the axis
    // instead of running underneath the title.
    ctx.textAlign = 'right';
    for (var k = 0; k < yAx.ticks.length; k++) {
      var yv = yAx.ticks[k];
      if (yv < ymin - 1e-9 || yv > ymax + 1e-9) continue;
      ctx.fillText(tickLabel(yv, yAx.step), b.x0 - 6, sy(yv) + 4);
    }
    ctx.textAlign = 'start';
    for (var k2 = 0; k2 < xTicks.length; k2++) {
      ctx.fillText(tickLabel(xTicks[k2], xAx.step), sx(xTicks[k2]) - 8, cv.height - 12);
    }
    ctx.strokeStyle = '#c9542a'; ctx.lineWidth = 2.5; ctx.beginPath();
    pts.forEach(function (p, i2) { var X = sx(p[0]), Y = sy(p[1]); if (i2 === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y); });
    ctx.stroke();
    var cur = evaluate(SPEC.expr, v);
    if (cur !== null) {
      ctx.fillStyle = '#0b6'; ctx.beginPath(); ctx.arc(sx(state[XN]), sy(cur), 6, 0, Math.PI * 2); ctx.fill();
    }
    axes({ xlabel: SPEC.plot.xlabel, ylabel: SPEC.plot.ylabel, xticks: xTicks, yticks: yAx.ticks });
  }
  function drawMotion() {
    var b = plotBox(), v = vars();
    var m = SPEC.motion, tmax = num(m.tmax, 2), pts = [], xmax = 0, ymax = 0;
    for (var i = 0; i <= 100; i++) {
      var t = tmax * i / 100, vv = { ...v, t: t };
      var X = evaluate(m.xt, vv), Y = evaluate(m.yt, vv);
      if (X === null || Y === null) continue;
      pts.push([X, Y]); if (X > xmax) xmax = X; if (Y > ymax) ymax = Y;
    }
    if (!pts.length || xmax <= 0) return;
    var sx = function (x) { return b.x0 + x / (xmax * 1.05) * (b.x1 - b.x0); };
    var sy = function (y) { return b.y1 - y / (Math.max(ymax, 0.1) * 1.15) * (b.y1 - b.y0); };
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.strokeStyle = '#9aa'; ctx.beginPath(); ctx.moveTo(b.x0, b.y1); ctx.lineTo(b.x1, b.y1); ctx.moveTo(b.x0, b.y1); ctx.lineTo(b.x0, b.y0); ctx.stroke();
    ctx.strokeStyle = 'rgba(201,84,42,0.35)'; ctx.lineWidth = 1.5; ctx.beginPath();
    pts.forEach(function (p, i2) { var X = sx(p[0]), Y = sy(p[1]); if (i2 === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y); });
    ctx.stroke();
    var phase = (window.__frame || 0) % 90 / 90, p = pts[Math.min(pts.length - 1, Math.round(phase * (pts.length - 1)))];
    ctx.fillStyle = '#c9542a'; ctx.beginPath(); ctx.arc(sx(p[0]), sy(p[1]), 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#334'; ctx.font = '11px system-ui';
    ctx.fillText(SPEC.plot.xlabel, cv.width / 2 - 30, cv.height - 6);
    axes({ xlabel: SPEC.plot.xlabel, ylabel: SPEC.plot.ylabel, xticks: [0, xmax / 2, xmax], yticks: [0, ymax / 2, ymax] });
  }
  // Two things meeting: the shape for anything whose idea is an equilibrium, where a curve going one
  // way and a curve going the other way cross. The crossing is the teaching point, so it is drawn,
  // labelled, and guided back to both axes.
  // The crossing, built in stages: axes, then demand, then supply, then the meeting, then the two
  // surplus areas. A student watches the picture assemble instead of being handed it finished, and
  // can step with Previous/Next or jump with the badges. Nothing is gated: the last stage is where it
  // starts, so the finished picture is one glance away and no answer depends on clicking through.
  var MEET_STAGES = [
    { n: '1', label: 'axes', hint: 'The two axes: quantity across, price up.' },
    { n: '2', label: 'demand', hint: 'Buyers want less as the price rises.' },
    { n: '3', label: 'supply', hint: 'Sellers offer more as the price rises.' },
    { n: '4', label: 'meeting', hint: 'Where they cross is the price the market settles at.' },
    { n: '5', label: 'surplus', hint: 'The two areas either side of that price.' },
  ];
  var meetStage = 5;
  function meetButtons() {
    var host = document.getElementById('btns'); if (!host || host.dataset.meet === '1') return;
    host.dataset.meet = '1'; host.innerHTML = '';
    var mk = function (label, fn, id) {
      var b = document.createElement('button'); b.textContent = label; b.id = id || '';
      b.style.cssText = 'margin:6px 8px 0 0;padding:6px 12px;font-size:14px';
      b.onclick = function () { fn(); draw(); };
      host.appendChild(b); return b;
    };
    mk('Previous', function () { meetStage = Math.max(1, meetStage - 1); }, 'meetPrev');
    mk('Next', function () { meetStage = Math.min(MEET_STAGES.length, meetStage + 1); }, 'meetNext');
    var badges = document.createElement('div'); badges.style.cssText = 'margin-top:6px;display:flex;flex-wrap:wrap;gap:6px';
    MEET_STAGES.forEach(function (st, i) {
      var b = document.createElement('button'); b.textContent = st.n + ' ' + st.label;
      b.style.cssText = 'padding:4px 9px;font-size:12.5px;border-radius:999px;border:1px solid #ccd;background:#fff';
      b.onclick = function () { meetStage = i + 1; draw(); };
      badges.appendChild(b);
    });
    host.appendChild(badges);
  }
  // Two straight lines from four prices. The model gives each line's price at the left and the right
  // edge of the quantity axis; the slope, the intercept and the crossing are derived here, so a wrong
  // slope or two lines that never meet cannot be written into a spec at all.
  function meetLine(l) {
    var x = SPEC.x || {};
    var xmin = num(x.min, 0), xmax = num(x.max, 100);
    var a = num(l.atMin, null), b = num(l.atMax, null);
    if (a === null || b === null || xmax === xmin) return null;
    var m = (b - a) / (xmax - xmin);
    return { m: m, c: a - m * xmin };
  }
  function meetState() {
    var x = SPEC.x || {}, y = SPEC.y || {};
    var xmin = num(x.min, 0), xmax = num(x.max, 100), pmin = num(y.min, 0), pmax = num(y.max, 100);
    var lines = SPEC.lines || [], dem = null, sup = null, i;
    for (i = 0; i < lines.length; i++) { if (lines[i] && lines[i].role === 'demand') dem = lines[i]; if (lines[i] && lines[i].role === 'supply') sup = lines[i]; }
    var d = dem && meetLine(dem), s = sup && meetLine(sup);
    if (!d || !s) return null;
    var sh = SPEC.shift || {}, v = num(state.shift, num(sh.value, 0));
    var dc = d.c, sc = s.c;
    if (sh.line === (dem && dem.name)) dc = sh.by === 'quantity' ? d.c - d.m * v : d.c + v;
    if (sh.line === (sup && sup.name)) sc = sh.by === 'quantity' ? s.c - s.m * v : s.c + v;
    if (Math.abs(d.m - s.m) < 1e-12) return null;
    var q = (sc - dc) / (d.m - s.m), p = d.m * q + dc;
    return { xmin: xmin, xmax: xmax, pmin: pmin, pmax: pmax, d: d, s: s, dc: dc, sc: sc, q: q, p: p, dem: dem, sup: sup, shift: sh, v: v };
  }
  function drawMeet() {
    meetButtons();
    var b = plotBox(), M = meetState();
    // The x tick numbers and the axis title live below the plot box, so the box keeps room for them:
    // with the shared inset the title sat on the canvas edge and was clipped.
    b.y1 = b.y1 - 16;
    ctx.clearRect(0, 0, cv.width, cv.height);
    if (!M) { ctx.fillStyle = '#a33'; ctx.font = '13px system-ui'; ctx.fillText('this picture has no two lines to draw', b.x0, b.y0 + 20); return; }
    var sx = function (q) { return b.x0 + ((q - M.xmin) / (M.xmax - M.xmin)) * (b.x1 - b.x0); };
    var sy = function (p) { return b.y1 - ((p - M.pmin) / (M.pmax - M.pmin)) * (b.y1 - b.y0); };
    var st = Math.max(1, Math.min(MEET_STAGES.length, meetStage));
    ctx.strokeStyle = '#9aa'; ctx.lineWidth = 1; ctx.beginPath();
    ctx.moveTo(b.x0, b.y1); ctx.lineTo(b.x1, b.y1); ctx.moveTo(b.x0, b.y1); ctx.lineTo(b.x0, b.y0); ctx.stroke();
    ctx.lineWidth = 2.2;
    var dP1 = M.d.m * M.xmin + M.dc, dP2 = M.d.m * M.xmax + M.dc;
    var sP1 = M.s.m * M.xmin + M.sc, sP2 = M.s.m * M.xmax + M.sc;
    // A label sits inside the area it names, with clear space from the line that bounds it: a word
    // with the demand line through it reads as struck out. When the region is too small for the text
    // at phone width the label is dropped and the shading kept, because a label that has to overlap
    // the line is worse than no label at all.
    if (st >= 5 && M.q > M.xmin && M.q < M.xmax) {
      ctx.fillStyle = 'rgba(24,101,242,0.16)';
      ctx.beginPath(); ctx.moveTo(sx(M.xmin), sy(M.p)); ctx.lineTo(sx(M.xmin), sy(dP1)); ctx.lineTo(sx(M.q), sy(M.p)); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(201,84,42,0.16)';
      ctx.beginPath(); ctx.moveTo(sx(M.xmin), sy(M.p)); ctx.lineTo(sx(M.xmin), sy(sP1)); ctx.lineTo(sx(M.q), sy(M.p)); ctx.closePath(); ctx.fill();
      // A region label has to clear BOTH lines that bound it, and the gap between them narrows as they
      // converge: measuring the region at its left edge and then writing the word a quarter of the way
      // along put "producer surplus" underneath the supply line, struck through. So the placement is
      // measured where the word actually goes, against both edges there, and a word that will not fit
      // is shrunk once and then dropped rather than drawn across the data.
      var regionLabel = function (text, lineAt, colour, side) {
        var lx = M.xmin + (M.q - M.xmin) * 0.25;
        var lineY = sy(lineAt(lx)), priceY = sy(M.p);
        var topY = side === 'above' ? lineY : priceY;
        var botY = side === 'above' ? priceY : lineY;
        var gap = Math.abs(botY - topY);
        var halfRoom = Math.max(0, Math.min(sx(lx) - b.x0, sx(M.q) - sx(lx)) - 6);
        var size = 10.5;
        ctx.textAlign = 'center'; ctx.font = size + 'px system-ui';
        if (ctx.measureText(text).width > halfRoom * 2 || gap < size + 7) { size = 9; ctx.font = size + 'px system-ui'; }
        if (ctx.measureText(text).width <= halfRoom * 2 && gap >= size + 5) {
          ctx.fillStyle = colour;
          ctx.fillText(text, sx(lx), (topY + botY) / 2 + 3.5);
        } else {
          console.log('[meet] label dropped where it would cross a line:', text);
        }
        ctx.textAlign = 'left';
      };
      regionLabel('consumer surplus', function (q) { return M.d.m * q + M.dc; }, '#1865f2', 'above');
      regionLabel('producer surplus', function (q) { return M.s.m * q + M.sc; }, '#c9542a', 'below');
    }
    // The line names sit inside the frame with a margin, just clear of their own line, right-aligned
    // so a narrow screen shortens the gap instead of clipping the word.
    var tag = function (text, x, y, colour) {
      ctx.font = '12px system-ui'; ctx.textAlign = 'right';
      ctx.lineWidth = 3.5; ctx.strokeStyle = '#fff'; ctx.strokeText(text, x, y);
      ctx.fillStyle = colour; ctx.fillText(text, x, y);
      ctx.textAlign = 'left'; ctx.lineWidth = 2.2;
    };
    if (st >= 2) {
      ctx.strokeStyle = '#1865f2'; ctx.beginPath(); ctx.moveTo(sx(M.xmin), sy(dP1)); ctx.lineTo(sx(M.xmax), sy(dP2)); ctx.stroke();
      var dy = sy(dP2) - 10; if (dy < b.y0 + 14) dy = sy(dP2) + 18;
      tag((M.dem && M.dem.name) || 'demand', b.x1 - 8, dy, '#1865f2');
    }
    if (st >= 3) {
      ctx.strokeStyle = '#c9542a'; ctx.beginPath(); ctx.moveTo(sx(M.xmin), sy(sP1)); ctx.lineTo(sx(M.xmax), sy(sP2)); ctx.stroke();
      var sy2 = sy(sP2) - 10; if (sy2 < b.y0 + 14) sy2 = sy(sP2) + 18;
      tag((M.sup && M.sup.name) || 'supply', b.x1 - 8, sy2, '#c9542a');
    }
    if (st >= 4) {
      ctx.strokeStyle = '#556'; ctx.setLineDash([4, 4]); ctx.lineWidth = 1; ctx.beginPath();
      ctx.moveTo(b.x0, sy(M.p)); ctx.lineTo(sx(M.q), sy(M.p)); ctx.lineTo(sx(M.q), b.y1); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(sx(M.q), sy(M.p), 5, 0, Math.PI * 2); ctx.fill();
      // The word sits off the lines on its own light backing, in body ink: grey text over a line reads
      // as disabled text, not as a label.
      ctx.font = '12px system-ui';
      var et = 'equilibrium', ew = ctx.measureText(et).width;
      var ex = sx(M.q) + 14, ey = sy(M.p) - 16;
      if (ex + ew + 6 > b.x1) ex = sx(M.q) - 14 - ew;
      if (ey - 12 < b.y0) ey = sy(M.p) + 28;
      ctx.fillStyle = 'rgba(255,255,255,0.94)';
      ctx.fillRect(ex - 5, ey - 12, ew + 10, 16);
      ctx.fillStyle = '#111'; ctx.fillText(et, ex, ey);
    }
    var yl = (SPEC.y && SPEC.y.label ? SPEC.y.label : 'price') + (SPEC.y && SPEC.y.unit ? ' (' + SPEC.y.unit + ')' : '');
    var xl = (SPEC.x && SPEC.x.label ? SPEC.x.label : 'quantity') + (SPEC.x && SPEC.x.unit ? ' (' + SPEC.x.unit + ')' : '');
    var xt = [M.xmin, (M.xmin + M.xmax) / 2, M.xmax], yt = [M.pmin, (M.pmin + M.pmax) / 2, M.pmax];
    axes({ xlabel: xl, ylabel: yl, xticks: xt, yticks: yt });
    // The axis chrome is drawn here, on the canvas. window.axes only reports the titles and ticks to the
    // host page, and the host page has no handler for them: a sim that leaves its own axis unlabelled
    // shows a picture with no numbers on it, which is what the first live crossing looked like.
    ctx.fillStyle = '#444'; ctx.font = '11px system-ui'; ctx.textAlign = 'center';
    for (var ti = 0; ti < xt.length; ti++) ctx.fillText(String(Math.round(xt[ti] * 10) / 10), sx(xt[ti]), b.y1 + 14);
    ctx.textAlign = 'right';
    for (var tj = 0; tj < yt.length; tj++) ctx.fillText(String(Math.round(yt[tj] * 10) / 10), b.x0 - 6, sy(yt[tj]) + 4);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#222'; ctx.font = '11.5px system-ui';
    ctx.fillText(xl, (b.x0 + b.x1) / 2, b.y1 + 30);
    ctx.save(); ctx.translate(12, (b.y0 + b.y1) / 2); ctx.rotate(-Math.PI / 2); ctx.fillText(yl, 0, 0); ctx.restore();
    ctx.textAlign = 'left';
    var out = document.getElementById('out'); out.innerHTML = '';
    var hint = document.createElement('span');
    hint.style.cssText = 'flex-basis:100%;color:#555;font-size:12.5px';
    hint.textContent = 'Stage ' + st + ' of ' + MEET_STAGES.length + ': ' + MEET_STAGES[st - 1].hint;
    out.appendChild(hint);
    if (st >= 4) {
      var d1 = document.createElement('span'); d1.innerHTML = 'Equilibrium price: <b>' + fmt(M.p, 2) + '</b>';
      var d2 = document.createElement('span'); d2.innerHTML = 'Equilibrium quantity: <b>' + fmt(M.q, 1) + '</b>';
      out.appendChild(d1); out.appendChild(d2);
      report('equilibrium price', M.p); report('equilibrium quantity', M.q);
    }
    if (st >= 5 && M.q > M.xmin && M.q < M.xmax) {
      var cs = 0.5 * (M.q - M.xmin) * Math.max(0, dP1 - M.p), psv = 0.5 * (M.q - M.xmin) * Math.max(0, M.p - sP1);
      var d3 = document.createElement('span'); d3.innerHTML = 'Consumer surplus: <b>' + fmt(cs, 1) + '</b>';
      var d4 = document.createElement('span'); d4.innerHTML = 'Producer surplus: <b>' + fmt(psv, 1) + '</b>';
      var d5 = document.createElement('span'); d5.innerHTML = 'Total surplus: <b>' + fmt(cs + psv, 1) + '</b>';
      out.appendChild(d3); out.appendChild(d4); out.appendChild(d5);
      report('consumer surplus', cs); report('producer surplus', psv);
    }
    report('stage', st);
  }

  function drawGrow() {
    if (!treeInit) { treeInit = true; var st0 = (SPEC.grow && SPEC.grow.start) || [50]; st0.forEach(function (v) { lastPath = []; tree = insertNode(tree, v, lastPath); }); }
    ctx.clearRect(0, 0, cv.width, cv.height);
    var xs = []; walk(tree, 0, xs);
    var maxD = 1; xs.forEach(function (p) { if (p[1] + 1 > maxD) maxD = p[1] + 1; });
    var stepX = (cv.width - 60) / Math.max(1, xs.length), stepY = (cv.height - 70) / maxD;
    var pos = new Map();
    xs.forEach(function (p, i) { pos.set(p[0], [30 + stepX * (i + 0.5), 34 + stepY * p[1]]); });
    ctx.strokeStyle = '#9aa'; ctx.lineWidth = 1.4;
    xs.forEach(function (p) { var a = pos.get(p[0]); [[p[0].l], [p[0].r]].forEach(function (kid) { var k = kid[0]; if (!k) return; var b2 = pos.get(k); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b2[0], b2[1]); ctx.stroke(); }); });
    ctx.font = '12px system-ui';
    xs.forEach(function (p) { var a = pos.get(p[0]); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(a[0], a[1], 13, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#1865f2'; ctx.lineWidth = 1.6; ctx.stroke(); ctx.fillStyle = '#111'; ctx.textAlign = 'center'; ctx.fillText(String(p[0].v), a[0], a[1] + 4); ctx.textAlign = 'left'; });
    // The slider on its own changes nothing until Insert is pressed, so the value waiting to be
    // inserted is drawn: a control that moves nothing on screen reads as broken, and it would be.
    // The value waiting to be inserted is drawn where it will sit on the number line, so the slider
    // visibly moves something before Insert is pressed. A control that changes nothing on screen is
    // a broken control, and the check is right to call it that.
    var pend = Math.round(num(state[SPEC.x.name || 'x'], 50));
    var lo = SPEC.x ? num(SPEC.x.min, 0) : 0, hi = SPEC.x ? num(SPEC.x.max, 99) : 99;
    var gx = 24 + ((pend - lo) / Math.max(1, hi - lo)) * (cv.width - 48), gy = cv.height - 18;
    ctx.strokeStyle = '#9aa'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(24, gy); ctx.lineTo(cv.width - 24, gy); ctx.stroke();
    ctx.fillStyle = '#1865f2'; ctx.beginPath(); ctx.arc(gx, gy, 11, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '11px system-ui'; ctx.textAlign = 'center'; ctx.fillText(String(pend), gx, gy + 4); ctx.textAlign = 'left';
    ctx.fillStyle = '#334'; ctx.font = '12px system-ui'; ctx.fillText('next insert', 24, gy - 16);
    if (!xs.length) { ctx.fillStyle = '#556'; ctx.font = '13px system-ui'; ctx.fillText('No nodes yet: insert a value to start the tree.', 12, cv.height / 2); }
    var out = document.getElementById('out'); out.innerHTML = '';
    var d1 = document.createElement('span'); d1.innerHTML = 'Nodes: <b>' + xs.length + '</b>';
    var d2 = document.createElement('span'); d2.innerHTML = 'Last insert went: <b>' + (lastPath.length ? lastPath.join(' then ') : 'it is the root') + '</b>';
    out.appendChild(d1); out.appendChild(d2);
    report('nodes', xs.length);
  }
  function drawBars() {
    var v = vars(), bars = SPEC.bars || [], b = plotBox();
    var vals = bars.map(function (bb) { return evaluate(bb.expr, v); });
    var max = Math.max.apply(null, vals.filter(function (x) { return x !== null; }).concat([1]));
    ctx.clearRect(0, 0, cv.width, cv.height);
    var n = bars.length, w = (b.x1 - b.x0) / n;
    bars.forEach(function (bb, i) {
      var val = vals[i]; if (val === null) return;
      var h = (b.y1 - b.y0) * val / max;
      var X = b.x0 + i * w + w * 0.2, W = w * 0.6;
      ctx.fillStyle = i === 0 ? '#c9542a' : '#5b8def';
      ctx.fillRect(X, b.y1 - h, W, h);
      ctx.fillStyle = '#334'; ctx.font = '11px system-ui';
      ctx.fillText(bb.label, X - 2, cv.height - 12);
      ctx.fillText(val.toFixed(2), X, b.y1 - h - 5);
    });
    ctx.strokeStyle = '#9aa'; ctx.beginPath(); ctx.moveTo(b.x0, b.y1); ctx.lineTo(b.x1, b.y1); ctx.stroke();
    axes({ xlabel: SPEC.plot.xlabel, ylabel: SPEC.plot.ylabel, xticks: [0, 1], yticks: [0, max / 2, max] });
  }
  function draw() {
    // The grid is the picture for a table: there is no canvas to draw on, and the readouts under it
    // are the computed result.
    if (SPEC.type !== 'table') {
      if (SPEC.type === 'motion') drawMotion(); else if (SPEC.type === 'bars') drawBars(); else if (SPEC.type === 'meet') drawMeet(); else if (SPEC.type === 'grow') drawGrow(); else drawPlot();
    } else markBestReply();
    // meet writes its own readouts (the crossing and the two surplus areas), so the generic block
    // must not clear them: it used to wipe them a line after they were drawn.
    if (SPEC.type === 'grow' || SPEC.type === 'meet') { sliders.forEach(function (s2) { s2.val.textContent = fmt(state[s2.key], s2.digits) + (s2.unit ? ' ' + s2.unit : ''); }); return; }
    var v = vars(), out = document.getElementById('out'); out.innerHTML = '';
    (SPEC.readout || []).forEach(function (r) {
      var val = evaluate(r.expr, v);
      var d = document.createElement('span');
      d.innerHTML = r.label + ': <b>' + (val === null ? '--' : fmt(val, 2)) + '</b> ' + (r.unit || '');
      out.appendChild(d);
      report(r.label, val);
    });
    sliders.forEach(function (s) { s.val.textContent = fmt(state[s.key], s.digits) + (s.unit ? ' ' + s.unit : ''); });
  }
  // A growing structure needs two actions, not a slider alone: insert the value, or start again.
  if (SPEC.type === 'grow') {
    var bt = document.getElementById('btns');
    var mk = function (label, fn) { var b3 = document.createElement('button'); b3.textContent = label; b3.style.cssText = 'margin:6px 8px 0 0;padding:6px 12px;font-size:14px'; b3.onclick = function () { fn(); draw(); }; bt.appendChild(b3); return b3; };
    mk('Insert value', function () { var v = Math.round(num(state[SPEC.x.name || 'x'], 50)); lastPath = []; tree = insertNode(tree, v, lastPath); });
    mk('Clear tree', function () { tree = null; lastPath = []; treeInit = true; });
  }
  function loop() { if (SPEC.type === 'motion') draw(); requestAnimationFrame(loop); }
  draw(); loop();
})();
</script></body></html>`;
}
