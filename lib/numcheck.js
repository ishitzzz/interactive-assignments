// Independent numeric check of a question: evaluate the lesson's own formula at the stem's
// given values, and walk the explanation's "=" chain. No model call, no external answer key.

const SUP = { '²': '^2', '³': '^3', '⁴': '^4' };
const clean = (s) => String(s)
  .replace(/[²³⁴]/g, (m) => SUP[m])
  .replace(/[×⋅·]/g, '*').replace(/÷/g, '/').replace(/−/g, '-')
  .replace(/√/g, ' sqrt ')
  .replace(/π/g, ' pi ').replace(/θ/g, ' theta ').replace(/[Δ∆]/g, ' delta ')
  .replace(/°/g, ' deg ');

function lex(src) {
  const s = clean(src);
  const out = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9.]/.test(c)) {
      let j = i; while (j < s.length && /[0-9.]/.test(s[j])) j++;
      const n = Number(s.slice(i, j));
      if (!isFinite(n)) return null;
      out.push({ t: 'num', v: n }); i = j; continue;
    }
    if (/[a-zA-Z_]/.test(c)) {
      let j = i; while (j < s.length && /[a-zA-Z_0-9]/.test(s[j])) j++;
      out.push({ t: 'id', v: s.slice(i, j).toLowerCase() }); i = j; continue;
    }
    if ('+-*/^(),'.includes(c)) { out.push({ t: c }); i++; continue; }
    return null;
  }
  return out;
}

const FUNCS = { sin: 1, cos: 1, tan: 1, sqrt: 1, abs: 1, log: 1, exp: 1, ln: 1, asin: 1, acos: 1, atan: 1 };
const CONST = { pi: Math.PI, e: Math.E };

export function evaluate(src, vars = {}, opts = {}) {
  const toks = lex(src);
  if (!toks || !toks.length) return null;
  let p = 0;
  const deg = opts.deg !== false;
  const peek = () => toks[p];
  const eat = (t) => { if (toks[p] && toks[p].t === t) { p++; return true; } return false; };
  const toRad = (x) => (deg ? (x * Math.PI) / 180 : x);

  function primary() {
    const tk = peek();
    if (!tk) return null;
    if (tk.t === 'num') { p++; return tk.v; }
    if (tk.t === '(') { p++; const v = expr(); if (!eat(')')) return null; return v; }
    if (tk.t === 'id') {
      p++;
      const name = tk.v;
      if (peek() && peek().t === '(') {
        p++;
        const arg = expr();
        if (!eat(')')) return null;
        if (arg === null) return null;
        if (FUNCS[name]) {
          if (name === 'sin') return Math.sin(toRad(arg));
          if (name === 'cos') return Math.cos(toRad(arg));
          if (name === 'tan') return Math.tan(toRad(arg));
          if (name === 'asin') return deg ? (Math.asin(arg) * 180) / Math.PI : Math.asin(arg);
          if (name === 'acos') return deg ? (Math.acos(arg) * 180) / Math.PI : Math.acos(arg);
          if (name === 'atan') return deg ? (Math.atan(arg) * 180) / Math.PI : Math.atan(arg);
          if (name === 'sqrt') return Math.sqrt(arg);
          if (name === 'abs') return Math.abs(arg);
          if (name === 'log' || name === 'ln') return Math.log(arg);
          if (name === 'exp') return Math.exp(arg);
        }
        return null;
      }
      if (name in CONST) return CONST[name];
      if (name in vars && isFinite(vars[name])) return vars[name];
      return null;
    }
    return null;
  }
  function unary() {
    if (eat('-')) { const v = unary(); return v === null ? null : -v; }
    if (eat('+')) return unary();
    const tk = peek();
    if (tk && tk.t === 'id' && FUNCS[tk.v] && toks[p + 1] && toks[p + 1].t !== '(') {
      const name = tk.v; p++;
      const arg = unary();
      if (arg === null) return null;
      if (name === 'sqrt') return Math.sqrt(arg);
      if (name === 'sin') return Math.sin(toRad(arg));
      if (name === 'cos') return Math.cos(toRad(arg));
      if (name === 'tan') return Math.tan(toRad(arg));
      if (name === 'abs') return Math.abs(arg);
      if (name === 'log' || name === 'ln') return Math.log(arg);
      return null;
    }
    return power();
  }
  function power() {
    const base = primary();
    if (base === null) return null;
    if (eat('^')) { const e = unary(); return e === null ? null : Math.pow(base, e); }
    return base;
  }
  function term() {
    let v = unary();
    if (v === null) return null;
    for (;;) {
      const tk = peek();
      if (!tk) break;
      if (tk.t === '*') { p++; const r = unary(); if (r === null) return null; v *= r; continue; }
      if (tk.t === '/') { p++; const r = unary(); if (r === null || r === 0) return null; v /= r; continue; }
      if (tk.t === 'num' || tk.t === 'id' || tk.t === '(') { const r = unary(); if (r === null) return null; v *= r; continue; }
      break;
    }
    return v;
  }
  function expr() {
    let v = term();
    if (v === null) return null;
    for (;;) {
      const tk = peek();
      if (tk && tk.t === '+') { p++; const r = term(); if (r === null) return null; v += r; continue; }
      if (tk && tk.t === '-') { p++; const r = term(); if (r === null) return null; v -= r; continue; }
      break;
    }
    return v;
  }
  const out = expr();
  if (out === null || p !== toks.length || !isFinite(out)) return null;
  return out;
}

// "20√3 m" -> 34.64, "40 m" -> 40, "2/3" -> 0.667, "four times" -> null
export function parseAnswer(text) {
  let s = String(text || '').trim().replace(/[.,;:]+$/, '');
  s = s.replace(/(m\/s²|m\/s2|m\/s|cm|mm|km|kg|mL|m|s|L|N|J|W|V|A|Hz|Pa|deg|°)\s*$/i, '');
  s = s.replace(/√\s*\(?\s*(-?\d+(?:\.\d+)?)\s*\)?/g, 'sqrt($1)');
  s = s.replace(/\bof\b|\bapproximately\b|\babout\b/gi, ' ');
  s = s.replace(/^\s*(Rs\.?|₹|\$)\s*/i, '');
  const v = evaluate(s, {}, { deg: true });
  return v;
}

export function extractFormula(text) {
  const s = String(text || '');
  const m = s.match(/([A-Za-zΔθ][A-Za-z0-9_]{0,6})\s*=\s*([^=;.]{2,80})/);
  if (!m) return null;
  const name = m[1].toLowerCase();
  const expr = m[2].trim();
  if (!/[a-zA-Zθπ√]/.test(expr.replace(/sqrt|sin|cos|tan/gi, ''))) return null;
  return { name, expr };
}

const UNIT_SPEED = /m\/s|metre|meter|speed|velocity/i;
const UNIT_ANGLE = /°|deg|angle/i;

export function givensFrom(stem) {
  const s = String(stem || '');
  const vars = {};
  const put = (k, v) => { if (isFinite(v)) vars[k] = v; };
  let m;
  const re1 = /([a-zA-Zθ][a-zA-Z0-9]?)\s*=\s*(-?\d+(?:\.\d+)?)\s*(m\/s²|m\/s2|m\/s|°|deg|m|s|kg)?/g;
  while ((m = re1.exec(s))) {
    const name = m[1].toLowerCase().replace('θ', 'theta');
    put(name, Number(m[2]));
    if (/m\/s²|m\/s2/.test(m[3] || '')) put('g', Number(m[2]));
  }
  const re2 = /(-?\d+(?:\.\d+)?)\s*(m\/s|m\/s²|m\/s2)\b/g;
  while ((m = re2.exec(s))) {
    const v = Number(m[1]);
    if (/m\/s²|m\/s2/.test(m[2])) { if (!('g' in vars)) put('g', v); }
    else if (!('u' in vars)) { put('u', v); put('v', v); }
  }
  const re3 = /(\d+(?:\.\d+)?)\s*(?:°|degrees?\b|deg\b)/g;
  while ((m = re3.exec(s))) { if (!('theta' in vars)) { put('theta', Number(m[1])); put('t', Number(m[1])); } }
  if (/g\s*=\s*10/.test(s) && !('g' in vars)) put('g', 10);
  return vars;
}

// The explanation's own last number must equal the keyed answer, whatever the formula says.
export function explanationEnd(explanation) {
  const parts = String(explanation || '').split('=').map((x) => x.trim()).filter(Boolean);
  if (!parts.length) return null;
  for (let i = parts.length - 1; i >= 0; i--) {
    const v = parseAnswer(parts[i]);
    if (v !== null) return { value: v, text: parts[i] };
  }
  return null;
}

export function checkQuestion(q) {
  const stem = String(q.stem || '');
  const opts = (q.options || []).map((o) => (typeof o === 'string' ? { text: o } : o));
  const keyed = opts.find((o) => o.correct);
  if (!keyed) return { status: 'unchecked', why: 'no keyed option' };
  const keyedNum = parseAnswer(keyed.text);
  if (keyedNum === null) return { status: 'unchecked', why: 'the keyed answer is not a number' };
  const formula = extractFormula(q.explanation || '') || extractFormula((q.hint || '') + ' ' + (opts.map((o) => (o.remedial && o.remedial.body) || '').join(' ')));
  if (!formula) return { status: 'unchecked', why: 'no formula in the explanation' };
  const vars = givensFrom(stem);
  const got = evaluate(formula.expr, vars, { deg: true });
  if (got === null) return { status: 'unchecked', why: 'formula did not evaluate with the given values' };
  const rel = Math.abs(got - keyedNum) / Math.max(Math.abs(keyedNum), 1e-9);
  const same = rel <= 0.015;

  return {
    status: same ? 'agrees' : 'disagrees',
    computed: got,
    keyed: keyedNum,
    formula: formula.expr,
    vars,
    detail: same ? 'the formula gives ' + got.toPrecision(4) + ', the key says ' + keyed.text
      : 'the formula ' + formula.expr + ' with ' + JSON.stringify(vars) + ' gives ' + got.toPrecision(4) + ' but the key says ' + keyed.text + ' (' + keyedNum.toPrecision(4) + ')',
  };
}

// Walks "R = u² sin(2θ)/g = 400 × (√3/2) / 10 = 20√3 m" and checks every consecutive pair.
export function checkChain(explanation) {
  const parts = String(explanation || '').split('=').map((x) => x.trim()).filter(Boolean);
  if (parts.length < 3) return { status: 'unchecked', why: 'no chain' };
  const vars = {};
  const vals = [];
  for (const part of parts) {
    const v = evaluate(part.replace(/^[A-Za-zΔθ]{1,3}\s*$/, ''), vars, { deg: true });
    vals.push(v);
  }
  const bad = [];
  for (let i = 2; i < vals.length; i++) {
    if (vals[i] === null || vals[i - 1] === null) continue;
    const rel = Math.abs(vals[i] - vals[i - 1]) / Math.max(Math.abs(vals[i]), 1e-9);
    if (rel > 0.02) bad.push({ step: i, from: vals[i - 1], to: vals[i], text: parts[i] });
  }
  return { status: bad.length ? 'disagrees' : 'agrees', vals, bad };
}

// Every "expr = value" written in the explanation's prose must be arithmetically true.
// Covers the rate/proportion style ("175 / 5 = Rs 35, so 8 x 35 = Rs 280") that has no formula.
export function checkWork(explanation) {
  const raw = String(explanation || '')
    .replace(/(\d)\s*[x×]\s*(?=[\d(])/gi, '$1 * ')
    .replace(/÷/g, '/').replace(/−/g, '-')
    .replace(/Rs\.?\s*/g, '').replace(/₹\s*/g, '');
  const steps = [];
  const re = /(-?[0-9][0-9\s.,+\-*/^()]{0,80}?)\s*=\s*(-?[0-9][0-9.,]*)/g;
  let m;
  while ((m = re.exec(raw))) {
    const lhs = m[1].trim(), rhs = Number(m[2].replace(/,/g, ''));
    if (!/[+\-*/^]/.test(lhs)) continue;
    const v = evaluate(lhs, {}, { deg: true });
    if (v === null || !isFinite(rhs)) continue;
    const rel = Math.abs(v - rhs) / Math.max(Math.abs(rhs), 1e-9);
    steps.push({ text: m[0].replace(/\s+/g, ' '), got: v, wrote: rhs, ok: rel <= 0.015 });
  }
  const bad = steps.filter((x) => !x.ok);
  return { status: !steps.length ? 'unchecked' : bad.length ? 'disagrees' : 'agrees', steps, bad };
}

// One verdict per question: any independent signal that disagrees wins, then any agreement,
// otherwise unchecked. Every signal is non-model and deterministic.
export function checkAnswer(q) {
  const signals = [];
  const f = checkQuestion(q);
  signals.push({ name: 'formula', ...f });
  const w = checkWork(q.explanation || '');
  signals.push({ name: 'worked steps', ...w });
  const c = checkChain(q.explanation || '');
  signals.push({ name: 'equals chain', ...c });
  const e = checkEnd(q);
  signals.push({ name: 'explanation vs key', ...e });
  const bad = signals.filter((x) => x.status === 'disagrees');
  if (bad.length) return { status: 'disagrees', signals, detail: bad.map((b) => b.name + ': ' + (b.detail || (b.bad && b.bad.length ? JSON.stringify(b.bad) : ''))).join(' | ') };
  const ok = signals.filter((x) => x.status === 'agrees');
  if (ok.length) return { status: 'agrees', signals, detail: ok.map((x) => x.name).join(', ') };
  return { status: 'unchecked', signals, detail: signals.map((x) => x.name + ':' + (x.why || 'no data')).join(' | ') };
}

// The number the explanation finishes on must be the keyed answer, formula or not.
export function checkEnd(q) {
  const opts = (q.options || []).map((o) => (typeof o === 'string' ? { text: o } : o));
  const keyed = opts.find((o) => o.correct);
  if (!keyed) return { status: 'unchecked', why: 'no keyed option' };
  const keyedNum = parseAnswer(keyed.text);
  if (keyedNum === null) return { status: 'unchecked', why: 'the keyed answer is not a number' };
  const end = explanationEnd(q.explanation || '');
  if (!end) return { status: 'unchecked', why: 'the explanation ends without a number' };
  const rel = Math.abs(end.value - keyedNum) / Math.max(Math.abs(keyedNum), 1e-9);
  return rel <= 0.015
    ? { status: 'agrees', detail: 'the explanation ends at ' + end.value.toPrecision(4) + ', the key says ' + keyedNum.toPrecision(4) }
    : { status: 'disagrees', detail: 'the explanation ends at ' + end.text + ' (' + end.value.toPrecision(4) + ') but the key says ' + keyed.text + ' (' + keyedNum.toPrecision(4) + ')' };
}
