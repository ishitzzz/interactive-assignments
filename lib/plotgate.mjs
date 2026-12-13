// plotgate.mjs - a contract for the plot shape, and the gate that enforces it before anything renders.
// Deterministic: no model call, no browser. Same role as tablespec.mjs has for tables.

/* ------------------------------------------------------------------ contract

  { type: "plot",
    title: "Light and photosynthesis",
    task:  "Move the light slider. Where does the rate stop rising?",
    var:   "x",                       // the slider's symbol in the relation (default "x")
    x:     {label, unit, min, max, step, value},
    params:[{name, label, unit, min, max, step, value}],
    trig:  "deg" | "rad",             // convention for sin/cos/tan; the app's default is "deg"
    expr:  "6*x/(x+6)",               // the relation, in the slider and the params only
    expect:"increase|decrease|peak|saturate|oscillate",   // what the picture is meant to show
    plot:  {xlabel, ylabel},
    readout:[{label, expr, unit}] }

  The three additions over what the app asks for today are var, trig and expect. Everything the
  gate rejects is a named class with the sample point that proves it, so a repair can fix that
  one thing instead of regenerating the spec.
--------------------------------------------------------------------------- */

const SUP = { '²': '^2', '³': '^3' };
const FUNCS = new Set(['sin', 'cos', 'tan', 'sqrt', 'abs', 'log', 'ln', 'exp', 'ceil', 'floor', 'log2', 'sign', 'min', 'max']);
const CONSTS = { pi: Math.PI, e: Math.E };

function lex(src) {
  const s = String(src)
    .replace(/[²³]/g, (m) => SUP[m])
    .replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/−/g, '-')
    .replace(/π/g, ' pi ').replace(/θ/g, ' theta ').replace(/√/g, ' sqrt ');
  const out = [];
  let i = 0;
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

// Free names used by a relation: {names:Set, funcs:Set} or null when it does not lex.
export function identifiers(src) {
  const tk = lex(src);
  if (!tk) return null;
  const names = new Set(), funcs = new Set();
  for (let i = 0; i < tk.length; i++) {
    if (tk[i].t !== 'i') continue;
    if (tk[i + 1] && tk[i + 1].t === '(') funcs.add(tk[i].v);
    else names.add(tk[i].v);
  }
  return { names, funcs };
}

export function evaluate(src, vars = {}, trig = 'deg') {
  const tk = lex(src);
  if (!tk || !tk.length) return null;
  let p = 0;
  const pk = () => tk[p];
  const eat = (t) => { if (tk[p] && tk[p].t === t) { p++; return true; } return false; };
  const ang = (x) => (trig === 'rad' ? x : (x * Math.PI) / 180);
  function prim() {
    const t = pk(); if (!t) return null;
    if (t.t === 'n') { p++; return t.v; }
    if (t.t === '(') { p++; const v = ex(); if (!eat(')')) return null; return v; }
    if (t.t === 'i') {
      p++;
      if (pk() && pk().t === '(') {
        p++; const a = ex(); if (!eat(')') || a === null) return null;
        if (t.v === 'sin') return Math.sin(ang(a));
        if (t.v === 'cos') return Math.cos(ang(a));
        if (t.v === 'tan') return Math.tan(ang(a));
        if (t.v === 'sqrt') return Math.sqrt(a);
        if (t.v === 'abs') return Math.abs(a);
        if (t.v === 'log' || t.v === 'ln') return Math.log(a);
        if (t.v === 'exp') return Math.exp(a);
        // The same small set the renderer gained: a function the renderer can evaluate must not be
        // refused here, or a correct spec pays for the gate's short list.
        if (t.v === 'ceil') return Math.ceil(a);
        if (t.v === 'floor') return Math.floor(a);
        if (t.v === 'log2') return Math.log2(a);
        if (t.v === 'sign') return Math.sign(a);
        if (t.v === 'min' || t.v === 'max') {
          if (!eat(',')) return null;
          const b2 = ex(); if (!eat(')') || b2 === null) return null;
          return t.v === 'min' ? Math.min(a, b2) : Math.max(a, b2);
        }
        return null;
      }
      if (t.v in CONSTS) return CONSTS[t.v];
      return (t.v in vars && Number.isFinite(vars[t.v])) ? vars[t.v] : null;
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
  return (out === null || !Number.isFinite(out)) ? null : out;
}

export const sliderSymbol = (spec) => (spec && spec.x && spec.x.name) ? String(spec.x.name) : 'x';

function sampleSeries(expr, spec, trig, n) {
  const sym = sliderSymbol(spec);
  const lo = Number(spec.x && spec.x.min), hi = Number(spec.x && spec.x.max);
  const base = {};
  for (const p of spec.params || []) base[p.name] = Number(p.value);
  const xs = [], ys = [];
  for (let i = 0; i < n; i++) {
    const v = lo + ((hi - lo) * i) / (n - 1);
    xs.push(v);
    ys.push(evaluate(expr, { ...base, [sym]: v }, trig));
  }
  return { xs, ys };
}

// What the curve actually does, measured rather than guessed.
export function measureShape(expr, spec, trig = 'deg') {
  const { xs, ys } = sampleSeries(expr, spec, trig, 201);
  const n = ys.length;
  if (ys.some((y) => y === null)) return { holes: ys.map((y, i) => (y === null ? xs[i] : null)).filter((v) => v !== null) };
  const min = Math.min(...ys), max = Math.max(...ys), span = max - min;
  const eps = Math.max(span * 1e-6, 1e-12);
  const diffs = [];
  for (let i = 1; i < n; i++) diffs.push(ys[i] - ys[i - 1]);
  // Turning points compared against both neighbours: a sample can land exactly on an extremum,
  // where both adjacent differences are ~0 and a diff-sign test would miss it.
  const t = Math.max(span * 1e-9, 1e-12);
  let turns = 0, localMax = 0, localMin = 0;
  for (let i = 1; i < n - 1; i++) {
    if (ys[i] > ys[i - 1] + t && ys[i] > ys[i + 1] + t) { turns++; localMax++; }
    else if (ys[i] < ys[i - 1] - t && ys[i] < ys[i + 1] - t) { turns++; localMin++; }
  }
  const iMax = ys.indexOf(max), iMin = ys.indexOf(min);
  const tailFrom = Math.floor(n * 0.8);
  const tailRise = ys[n - 1] - ys[tailFrom];
  return {
    n, min, max, span, turns, localMax, localMin,
    start: ys[0], end: ys[n - 1],
    upAll: diffs.every((d) => d >= -eps),
    downAll: diffs.every((d) => d <= -eps),
    net: ys[n - 1] - ys[0],
    tailRise,
    interiorMax: iMax > 0 && iMax < n - 1,
    interiorMin: iMin > 0 && iMin < n - 1,
    xAtMax: xs[iMax], xAtMin: xs[iMin],
    ends: Math.max(ys[0], ys[n - 1]),
  };
}

const CLAIMS = ['increase', 'decrease', 'peak', 'saturate', 'oscillate'];

// Does the curve do what the spec says it does? Returns null when it does, else the evidence.
function claimFailure(expect, sh) {
  const span = sh.span;
  const fmt = (v) => (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(2));
  const path = 'it goes from ' + fmt(sh.start) + ' at the start of the range to ' + fmt(sh.end) + ' at the end, with ' + sh.turns + ' turning point' + (sh.turns === 1 ? '' : 's');
  if (expect === 'increase') {
    if (sh.net < 0.05 * span) return 'declared increase, but it does not rise: ' + path + ', ending ' + fmt(sh.net) + ' from where it started';
    return null;
  }
  if (expect === 'decrease') {
    if (-sh.net < 0.05 * span) return 'declared decrease, but it does not fall: ' + path;
    return null;
  }
  if (expect === 'peak') {
    if (!sh.interiorMax) return 'declared peak, but the highest point is at the edge of the range (x=' + fmt(sh.xAtMax) + '), so the student sees the answer as a boundary, not a turning point';
    if (sh.max - sh.ends < 0.05 * span) return 'declared peak, but the peak is flat: the top is only ' + fmt(sh.max - sh.ends) + ' above the ends';
    return null;
  }
  if (expect === 'saturate') {
    if (!sh.upAll) return 'declared saturate, but it does not rise steadily: ' + path;
    if (sh.net <= 0) return 'declared saturate, but it does not rise at all';
    if (Math.abs(sh.tailRise) > 0.15 * Math.abs(sh.net)) return 'declared saturate, but it is still climbing at the end: the last fifth of the range adds ' + fmt(sh.tailRise) + ' of a total ' + fmt(sh.net) + ', so no plateau is visible';
    return null;
  }
  if (expect === 'oscillate') {
    if (sh.turns < 2 || sh.localMax < 1 || sh.localMin < 1) return 'declared oscillate, but it never turns back: ' + path;
    return null;
  }
  return null;
}

const NON_NEG = /rate|count|number|population|distance|height|mass|volume|area|cost|price|time|flow|pressure|speed|energy|force|weight|depth|length|amount|bubbles|steps|bacteria|readings|probability/i;
const SUPERLATIVE = /longest|largest|biggest|highest|greatest|most|best|optimal|lowest|least|smallest|minimum|maximum|max|min/i;
const ASKS = /which|what|where|how much|how many|when/i;

export function checkPlot(spec) {
  const problems = [], warnings = [];
  const P = (code, msg) => problems.push({ code, msg });
  const W = (code, msg) => warnings.push({ code, msg });
  if (!spec || typeof spec !== 'object') { P('not-a-spec', 'not a spec'); return { problems, warnings }; }

  const x = spec.x || {};
  const lo = Number(x.min), hi = Number(x.max), step = Number(x.step || 1), val = Number(x.value);
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) P('range', 'the slider range is empty or inverted (' + x.min + ' to ' + x.max + ')');
  if (!Number.isFinite(val) || val < lo || val > hi) P('default-outside', 'the default value ' + x.value + ' is outside ' + lo + '-' + hi);
  if (step > 0 && step > (hi - lo) / 3) W('coarse-step', 'the slider step is coarse: ' + step + ' over a range of ' + (hi - lo));

  const sym = sliderSymbol(spec);
  const pnames = new Set((spec.params || []).map((p) => p.name));
  const trig = spec.trig === 'rad' ? 'rad' : 'deg';
  const trigUndeclared = spec.trig !== 'rad' && spec.trig !== 'deg';
  if (trigUndeclared) {
    const ids = identifiers(String(spec.expr || ''));
    if (ids && (ids.funcs.has('sin') || ids.funcs.has('cos') || ids.funcs.has('tan')))
      W('trig-undeclared', 'trig is not declared, so sin/cos/tan are read as degrees (the app default). Say "trig": "rad" if the relation is in radians');
  }

  const expr = String(spec.expr || '');
  if (!expr) { P('no-expr', 'no relation to plot'); return { problems, warnings }; }

  const ids = identifiers(expr);
  if (ids === null) P('parse', 'the relation "' + expr + '" does not parse: an unbalanced bracket or an unknown symbol in it');
  else {
    const badNames = [...ids.names].filter((k) => k !== sym && !pnames.has(k) && !(k in CONSTS));
    if (badNames.length)
      P('undeclared', 'the relation uses ' + badNames.map((b) => '"' + b + '"').join(', ') + ', which is not the slider ("' + sym + '") or a declared parameter (' + (pnames.size ? [...pnames].map((p) => '"' + p + '"').join(', ') : 'none declared') + ')');
    const badFns = [...ids.funcs].filter((k) => !FUNCS.has(k));
    if (badFns.length)
      P('unknown-fn', 'the relation calls ' + badFns.map((b) => '"' + b + '()"').join(', ') + ', which the renderer cannot evaluate. It knows ' + [...FUNCS].join(', '));
  }

  const sh = measureShape(expr, spec, trig);
  if (sh.holes) {
    const first = sh.holes[0];
    P('holes', 'the relation is not a number at ' + sh.holes.length + ' of 201 slider settings, the first at ' + sym + '=' + first + ' (a division by zero or the square root or log of a negative)');
  } else {
    if (sh.span <= 1e-9 * Math.max(1, Math.abs(sh.max)))
      P('flat', 'the curve does not change across the slider (' + sh.min + ' everywhere), so the student can move it and see nothing');
    if (sh.min > 0 && sh.max / sh.min > 1e6)
      P('span', 'the curve spans ' + Math.round(sh.max / sh.min) + 'x across the slider, so any fixed axis shows a spike and a flat line');
    else if (sh.min > 0 && sh.max / sh.min > 1000)
      W('span', 'the curve spans ' + Math.round(sh.max / sh.min) + 'x across the slider; it will look like a spike or a flat line on a linear axis');
    const ylabel = String((spec.plot && spec.plot.ylabel) || '') + ' ' + String(spec.title || '');
    if (NON_NEG.test(ylabel) && sh.min < -1e-9)
      P('negative', 'the curve goes negative (' + sh.min.toFixed(3) + ') but the axis says ' + String((spec.plot && spec.plot.ylabel) || '').trim() + ', which cannot be below zero');

    const expect = spec.expect;
    if (expect && !CLAIMS.includes(expect))
      P('bad-claim', 'expect is "' + expect + '", which is not one of ' + CLAIMS.join(', '));
    else if (!expect)
      W('no-claim', 'no shape claim: the gate can only tell that the curve is not flat, not that it shows what the task asks');
    else {
      const why = claimFailure(expect, sh);
      if (why) P('claim', why);
      // The radian trap: an oscillating relation written in degrees looks like a slow rise.
      if (why && expect === 'oscillate' && sh.turns < 2 && !trigUndeclared) {
        const other = measureShape(expr, spec, trig === 'deg' ? 'rad' : 'deg');
        if (other && !other.holes && other.turns >= 2)
          P('trig', 'trig is declared "' + trig + '" but the relation only oscillates in ' + (trig === 'deg' ? 'radians' : 'degrees') + ': read as ' + trig + ' it turns 0 times over this range, read as ' + (trig === 'deg' ? 'rad' : 'deg') + ' it turns ' + other.turns + '. Set "trig": "' + (trig === 'deg' ? 'rad' : 'deg') + '"');
      }
      if (expect === 'peak' && sh.interiorMax && Number.isFinite(val) && Math.abs(val - sh.xAtMax) <= 0.02 * (hi - lo))
        W('answer-at-default', 'the slider starts at the answer (the peak is at ' + sym + '=' + sh.xAtMax.toFixed(2) + ', the default is ' + val + ')');
    }

    if (trigUndeclared) {
      const asDeg = measureShape(expr, spec, 'deg'), asRad = measureShape(expr, spec, 'rad');
      const visible = (n) => n >= 1 && n <= 6;
      if (asDeg && !asDeg.holes && asRad && !asRad.holes &&
          ((asDeg.turns === 0 && visible(asRad.turns)) || (asRad.turns === 0 && visible(asDeg.turns))))
        P('trig', 'the relation is almost certainly in ' + (asDeg.turns === 0 ? 'radians' : 'degrees') + ': read as degrees it turns ' + asDeg.turns + ' times over this range, read as radians it turns ' + asRad.turns + '. Set "trig": "' + (asDeg.turns === 0 ? 'rad' : 'deg') + '"');
    }

    const task = String(spec.task || '');
    if (ASKS.test(task) && SUPERLATIVE.test(task) && sh.turns === 0)
      P('unanswerable', 'the task asks for a best value ("' + task.trim() + '") but the curve has no turning point inside the range, so the picture cannot answer it');
  }

  for (const r of spec.readout || []) {
    const rid = identifiers(String(r.expr || ''));
    if (rid === null) { P('readout-parse', 'the readout "' + r.label + '" does not parse'); continue; }
    const bad = [...rid.names].filter((k) => k !== sym && !pnames.has(k) && !(k in CONSTS));
    if (bad.length) P('readout-undeclared', 'the readout "' + r.label + '" uses ' + bad.map((b) => '"' + b + '"').join(', ') + ', which is not the slider or a declared parameter');
    const base = {}; for (const p of spec.params || []) base[p.name] = Number(p.value);
    const at = evaluate(String(r.expr), { ...base, [sym]: val }, trig);
    if (at === null) P('readout-holes', 'the readout "' + r.label + '" is not a number at the default setting');
    else if (NON_NEG.test(String(r.label) + ' ' + String(r.unit)) && at < -1e-9) P('readout-negative', 'the readout "' + r.label + '" is negative (' + at.toFixed(3) + ')');
    else {
      const varies = [0, 0.25, 0.5, 0.75, 1].map((f) => evaluate(String(r.expr), { ...base, [sym]: lo + (hi - lo) * f }, trig));
      const vals = varies.filter((v) => v !== null);
      const spread = vals.length ? Math.max(...vals) - Math.min(...vals) : 0;
      if (vals.length === 5 && spread < 1e-9 * Math.max(1, Math.abs(vals[0])))
        W('readout-constant', 'the readout "' + r.label + '" does not change when the slider moves, so it teaches nothing by moving');
    }
  }

  return { problems, warnings };
}

// The repair instruction: fix the named errors, keep everything else.
export function repairPrompt(spec, result) {
  const lines = result.problems.map((p, i) => (i + 1) + '. ' + p.msg);
  return [
    'Your simulation spec was rejected. Fix only these, then return the whole spec as JSON.',
    ...lines,
    'Keep every field the errors do not mention exactly as it was. Do not add new sliders, readouts or shapes.',
  ].join('\n');
}
