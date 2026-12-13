// Sanity gate for a sim spec, before it is rendered: does the relation mean anything?
// Deterministic, no model call. Catches the spec that renders beautifully and teaches nonsense.

const SUP = { '²': '^2', '³': '^3' };
function lex(src) {
  const s = String(src).replace(/[²³]/g, (m) => SUP[m]).replace(/[×·]/g, '*').replace(/÷/g, '/')
    .replace(/−/g, '-').replace(/π/g, ' pi ').replace(/θ/g, ' theta ').replace(/√/g, ' sqrt ');
  const out = []; let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9.]/.test(c)) { let j = i; while (j < s.length && /[0-9.]/.test(s[j])) j++; out.push({ t: 'n', v: Number(s.slice(i, j)) }); i = j; continue; }
    if (/[a-zA-Z_]/.test(c)) { let k = i; while (k < s.length && /[a-zA-Z_0-9]/.test(s[k])) k++; out.push({ t: 'i', v: s.slice(i, k).toLowerCase() }); i = k; continue; }
    if ('+-*/^(),'.includes(c)) { out.push({ t: c }); i++; continue; }
    return null;
  }
  return out;
}
const FUNCS = { sin: 1, cos: 1, tan: 1, sqrt: 1, abs: 1, log: 1, exp: 1, ln: 1, ceil: 1, floor: 1, log2: 1, sign: 1, min: 2, max: 2 };
export function evalExpr(src, vars = {}) {
  const tk = lex(src);
  if (!tk || !tk.length) return null;
  let p = 0;
  const pk = () => tk[p];
  const eat = (t) => { if (tk[p] && tk[p].t === t) { p++; return true; } return false; };
  const rad = (x) => (x * Math.PI) / 180;
  function prim() {
    const t = pk(); if (!t) return null;
    if (t.t === 'n') { p++; return t.v; }
    if (t.t === '(') { p++; const v = ex(); if (!eat(')')) return null; return v; }
    if (t.t === 'i') {
      p++;
      if (pk() && pk().t === '(') {
        p++; const a = ex(); if (!eat(')') || a === null) return null;
        if (!FUNCS[t.v]) return null;
        if (t.v === 'sin') return Math.sin(rad(a));
        if (t.v === 'cos') return Math.cos(rad(a));
        if (t.v === 'tan') return Math.tan(rad(a));
        if (t.v === 'sqrt') return Math.sqrt(a);
        if (t.v === 'abs') return Math.abs(a);
        if (t.v === 'log' || t.v === 'ln') return Math.log(a);
        if (t.v === 'exp') return Math.exp(a);
        return null;
      }
      if (t.v === 'pi') return Math.PI;
      if (t.v === 'e') return Math.E;
      // Names are lower-cased by the tokenizer, so a param called R must still resolve: the renderer
      // already matches case-insensitively, and a validator that does not reports a working spec as
      // full of holes and throws it away.
      if (t.v in vars && isFinite(vars[t.v])) return vars[t.v];
      for (const k in vars) if (k.toLowerCase() === t.v && isFinite(vars[k])) return vars[k];
      return null;
    }
    return null;
  }
  function un() { if (eat('-')) { const v = un(); return v === null ? null : -v; } return pw(); }
  function pw() { const b = prim(); if (b === null) return null; if (eat('^')) { const e = un(); return e === null ? null : Math.pow(b, e); } return b; }
  function tm() {
    let v = un(); if (v === null) return null;
    for (;;) {
      const t = pk(); if (!t) break;
      if (t.t === '*') { p++; const r = un(); if (r === null) return null; v *= r; continue; }
      if (t.t === '/') { p++; const q = un(); if (q === null || q === 0) return null; v /= q; continue; }
      if (t.t === 'n' || t.t === 'i' || t.t === '(') { const w = un(); if (w === null) return null; v *= w; continue; }
      break;
    }
    return v;
  }
  function ex() {
    let v = tm(); if (v === null) return null;
    for (;;) {
      const t = pk(); if (!t) break;
      if (t.t === '+') { p++; const r = tm(); if (r === null) return null; v += r; continue; }
      if (t.t === '-') { p++; const q = tm(); if (q === null) return null; v -= q; continue; }
      break;
    }
    return v;
  }
  const out = ex();
  return (out === null || !isFinite(out)) ? null : out;
}

const NON_NEG = /rate|count|number|population|distance|height|mass|volume|area|cost|price|time|flow|pressure|speed|energy|force|weight|depth|length|amount|bubbles|steps|bacteria|readings/i;
const GROWS_WITH_X = /rate|count|population|distance|cost|flow|energy|steps|bacteria|height|area|volume|mass|pressure/i;
const X_DRIVER = /time|intensity|temperature|concentration|light|size|radius|speed|volume|mass|height|distance|depth|angle|dose/i;
const DECAY_WORDS = /remaining|left|loss|deficit|decay|half|resistance|drop|fall|decrease|reduction/i;

const range = (a, b, n) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));

export function checkSpec(spec) {
  const problems = [], warnings = [];
  if (!spec || typeof spec !== 'object') return { problems: ['not a spec'], warnings };
  const x = spec.x || {};
  const lo = Number(x.min), hi = Number(x.max), step = Number(x.step || 1), val = Number(x.value);
  if (!isFinite(lo) || !isFinite(hi) || hi <= lo) problems.push('the slider range is empty or inverted');
  if (!isFinite(val) || val < lo || val > hi) problems.push('the default value ' + x.value + ' is outside ' + lo + '-' + hi);
  if (step > 0 && step > (hi - lo) / 3) warnings.push('the slider step is coarse: ' + step + ' over a range of ' + (hi - lo));
  if (val === lo || val === hi) warnings.push('the default control value sits at the end of the range');

  const params = spec.params || [];
  const baseVars = {};
  for (const p of params) baseVars[p.name] = Number(p.value);
  const xName = x.name || 'x';

  const series = (expr, over) => over.map((v) => {
    const vars = { ...baseVars }; vars[xName] = v;
    return evalExpr(expr, vars);
  });

  const label = String((spec.plot && spec.plot.ylabel) || '') + ' ' + String(spec.title || '');

  const auditSeries = (expr, name) => {
    const xs = range(lo, hi, 41);
    const ys = series(expr, xs);
    const bad = ys.filter((y) => y === null || !isFinite(y)).length;
    if (bad) { problems.push(name + ' is not a number at ' + bad + ' of 41 settings, so the plot has holes'); return null; }
    const min = Math.min(...ys), max = Math.max(...ys);
    if (Math.abs(max - min) < 1e-9 * Math.max(1, Math.abs(max))) problems.push(name + ' does not change across the slider, so the student can move it and see nothing');
    if (NON_NEG.test(label) && min < -1e-9) problems.push(name + ' goes negative (' + min.toFixed(3) + ') but the axis says ' + label.trim() + ', which cannot be below zero');
    if (min > 0 && max / min > 1000) warnings.push(name + ' spans ' + Math.round(max / min) + 'x across the slider, which will look like a spike or a flat line');
    const yl = String((spec.plot && spec.plot.ylabel) || '');
    const xl = String((spec.plot && spec.plot.xlabel) || '');
    const rising = ys[ys.length - 1] > ys[0];
    if (!rising && GROWS_WITH_X.test(yl) && X_DRIVER.test(xl) && !DECAY_WORDS.test(yl)) {
      warnings.push(name + ' falls as ' + xl.trim() + ' rises; check that the relation is not inverted (' + yl.trim() + ')');
    }
    return { min, max, ys };
  };

  if (spec.type === 'plot' || !spec.type) {
    if (!spec.expr) problems.push('no relation to plot');
    else {
      auditSeries(spec.expr, 'the curve');
      for (const r of spec.readout || []) {
        const at = evalExpr(r.expr, { ...baseVars, [xName]: val });
        if (at === null || !isFinite(at)) problems.push('the readout "' + r.label + '" is not a number at the default setting');
        else if (NON_NEG.test(String(r.label) + ' ' + String(r.unit)) && at < -1e-9) problems.push('the readout "' + r.label + '" is negative (' + at.toFixed(3) + ')');
      }
    }
  }
  if (spec.type === 'bars') {
    const bars = Array.isArray(spec.bars) ? spec.bars : [];
    if (!bars.length) problems.push('a bars spec needs at least one bar');
    for (const b of bars) {
      const v = evalExpr(b.expr, { ...baseVars, [xName]: val });
      if (v === null || !isFinite(v)) problems.push('the bar "' + b.label + '" is not a number');
      else if (NON_NEG.test(String(b.label) + ' ' + String(b.unit)) && v < -1e-9) problems.push('the bar "' + b.label + '" is negative');
    }
  }
  if (spec.type === 'motion') {
    const m = spec.motion || {};
    const tmax = Number(evalExpr(String(m.tmax), { ...baseVars, [xName]: val }));
    if (!isFinite(tmax) || tmax <= 0) problems.push('the motion has no positive duration');
    else {
      const ts = range(0, tmax, 41);
      const xs2 = ts.map((t) => evalExpr(m.xt, { ...baseVars, [xName]: val, t }));
      const ys2 = ts.map((t) => evalExpr(m.yt, { ...baseVars, [xName]: val, t }));
      if (xs2.some((v) => v === null || !isFinite(v)) || ys2.some((v) => v === null || !isFinite(v))) problems.push('the motion path leaves the page (a coordinate is not a number)');
      else {
        const spanX = Math.max(...xs2) - Math.min(...xs2), spanY = Math.max(...ys2) - Math.min(...ys2);
        if (spanX < 1e-9 && spanY < 1e-9) problems.push('the ball does not move along the path');
        if (NON_NEG.test(label) && Math.min(...ys2) < -1e-9) warnings.push('the path dips below zero while the axis says ' + label.trim());
      }
    }
  }
  return { problems, warnings };
}
