// Sim spec -> self-contained HTML, rendered by tested code instead of generated markup.
// Contract kept from generated sims: window.report(k, v), axes({...}), sliders relay ctl messages.

export const SPEC_SCHEMA = {
  type: 'plot | motion | bars',
  title: 'string, shown as the heading',
  task: 'one line of instruction, never repeats the page text above it',
  x: '{label, unit, min, max, step, value} the control the student moves',
  params: '[{name, label, unit, min, max, step, value}] other sliders (speed, mass...)',
  expr: 'the relation, in x and the params, using + - * / ^ sin cos tan sqrt pi',
  plot: '{xlabel, ylabel} axis titles with units',
  readout: '[{label, expr, unit}] numbers shown under the plot',
  bars: '[{label, expr, unit}] for the bars type',
  motion: '{xt, yt, tmax} parametric path for the motion type',
};

const esc = (s) => String(s == null ? '' : s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));

export function renderSim(spec) {
  const s = JSON.stringify(spec).replace(/</g, '\\u003c');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(spec.title || 'Simulation')}</title>
<style>
html,body{margin:0;background:#fff;color:#111;font-family:system-ui,sans-serif;font-size:15px;line-height:1.35}
#w{padding:10px 10px 6px}
h1{font-size:16px;margin:0 0 6px}
canvas{display:block;width:100%;height:230px;background:#f7fbff;border:1px solid #ccd;border-radius:6px}
.row{display:flex;gap:10px;align-items:center;margin-top:7px}
label{flex:1 1 110px;font-size:13.5px}
input[type=range]{flex:2 1 150px;height:26px}
.val{min-width:62px;text-align:right;font-variant-numeric:tabular-nums}
.out{display:flex;gap:14px;flex-wrap:wrap;margin-top:6px}
.out b{font-variant-numeric:tabular-nums}
.note{font-size:13px;color:#444;margin-top:5px}
</style></head><body><div id="w">
<h1>${esc(spec.title || '')}</h1>
<canvas id="c" width="380" height="230"></canvas>
<div id="ctl"></div>
<div class="out" id="out"></div>
${spec.task ? `<p class="note">${esc(spec.task)}</p>` : ''}
</div>
<script>
var SPEC = ${s};
(function(){
  if (typeof window.axes !== 'function') window.axes = function () {};
  if (typeof window.report !== 'function') window.report = function () {};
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
          var d = Math.PI / 180;
          if (t.v === 'sin') return Math.sin(a * d);
          if (t.v === 'cos') return Math.cos(a * d);
          if (t.v === 'tan') return Math.tan(a * d);
          if (t.v === 'sqrt') return Math.sqrt(a);
          if (t.v === 'abs') return Math.abs(a);
          if (t.v === 'log') return Math.log(a);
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
  addSlider(SPEC.x, XN);
  (SPEC.params || []).forEach(function (p) { addSlider(p, p.name); });
  function fmt(n, d) { return n === null ? '--' : (d ? n.toFixed(d) : String(Math.round(n))); }
  function vars() { var v = {}; for (var k in state) v[k] = state[k]; return v; }
  function plotBox() { return { x0: 46, y0: 12, x1: cv.width - 14, y1: cv.height - 30 }; }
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
    var pad = (ymax - ymin) * 0.08 || 1;
    ymin = Math.max(0, ymin - pad); ymax = ymax + pad;
    var sx = function (x) { return b.x0 + (x - lo) / (hi - lo) * (b.x1 - b.x0); };
    var sy = function (y) { return b.y1 - (y - ymin) / (ymax - ymin) * (b.y1 - b.y0); };
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.strokeStyle = '#9aa'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(b.x0, b.y1); ctx.lineTo(b.x1, b.y1); ctx.moveTo(b.x0, b.y1); ctx.lineTo(b.x0, b.y0); ctx.stroke();
    ctx.fillStyle = '#334'; ctx.font = '11px system-ui';
    for (var k = 0; k <= 4; k++) {
      var yv = ymin + (ymax - ymin) * k / 4;
      ctx.fillText(yv.toFixed(ymax < 10 ? 1 : 0), 4, sy(yv) + 4);
    }
    for (var k2 = 0; k2 <= 4; k2++) {
      var xv2 = lo + (hi - lo) * k2 / 4;
      ctx.fillText(xv2.toFixed(hi < 12 ? 1 : 0), sx(xv2) - 8, cv.height - 12);
    }
    ctx.strokeStyle = '#c9542a'; ctx.lineWidth = 2.5; ctx.beginPath();
    pts.forEach(function (p, i2) { var X = sx(p[0]), Y = sy(p[1]); if (i2 === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y); });
    ctx.stroke();
    var cur = evaluate(SPEC.expr, v);
    if (cur !== null) {
      ctx.fillStyle = '#0b6'; ctx.beginPath(); ctx.arc(sx(state[XN]), sy(cur), 6, 0, Math.PI * 2); ctx.fill();
    }
    axes({ xlabel: SPEC.plot.xlabel, ylabel: SPEC.plot.ylabel, xticks: [lo, (lo + hi) / 2, hi], yticks: [ymin, (ymin + ymax) / 2, ymax] });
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
    if (SPEC.type === 'motion') drawMotion(); else if (SPEC.type === 'bars') drawBars(); else drawPlot();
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
  function loop() { if (SPEC.type === 'motion') draw(); requestAnimationFrame(loop); }
  draw(); loop();
})();
</script></body></html>`;
}
