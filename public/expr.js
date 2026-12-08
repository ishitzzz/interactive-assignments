// Safe math expression compiler shared by browser and server. No eval, no Function.
const FN = { sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, sqrt: Math.sqrt, abs: Math.abs, exp: Math.exp, ln: Math.log, log: Math.log10, log10: Math.log10, log2: Math.log2, floor: Math.floor, ceil: Math.ceil, round: Math.round, sign: Math.sign, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, min: Math.min, max: Math.max, pow: Math.pow };
const CONST = { pi: Math.PI, e: Math.E };
const PREC = { '+': [1, 'L'], '-': [1, 'L'], '*': [2, 'L'], '/': [2, 'L'], '%': [2, 'L'], '^': [4, 'R'], neg: [3, 'R'] };

function tokenize(src) {
  const t = []; const re = /\s*(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+|[A-Za-z_][A-Za-z0-9_]*|[-+*/^%(),]|\*\*)/gy; let m, last = 0;
  src = String(src).replace(/\u00d7/g, '*').replace(/\u00f7/g, '/').replace(/\u2212/g, '-').replace(/\u03c0/g, 'pi');
  while (last < src.length && (re.lastIndex = last, m = re.exec(src))) { t.push(m[1] === '**' ? '^' : m[1]); last = re.lastIndex; }
  if (src.slice(last).trim()) throw new Error('bad character in expression: ' + src.slice(last).trim()[0]);
  return t;
}
export function compile(src, vars = ['x']) {
  const tok = tokenize(src); let i = 0; const known = new Set(vars);
  const peek = () => tok[i], next = () => tok[i++];
  function prim() {
    const t = next();
    if (t === undefined) throw new Error('unexpected end');
    if (/^[\d.]/.test(t)) { const v = Number(t); return () => v; }
    if (t === '(') { const e = expr(0); if (next() !== ')') throw new Error('missing )'); return e; }
    if (t === '-') { const e = expr(PREC.neg[0]); return (s) => -e(s); }
    if (t === '+') return expr(PREC.neg[0]);
    if (/^[A-Za-z_]/.test(t)) {
      if (peek() === '(') {
        next(); const args = []; if (peek() !== ')') { do args.push(expr(0)); while (peek() === ',' && next()); }
        if (next() !== ')') throw new Error('missing )');
        const f = Object.hasOwn(FN, t.toLowerCase()) ? FN[t.toLowerCase()] : null; if (!f) throw new Error('unknown function ' + t);
        return (s) => f(...args.map((a) => a(s)));
      }
      if (known.has(t)) return (s) => s[t];
      if (Object.hasOwn(CONST, t.toLowerCase())) { const c = CONST[t.toLowerCase()]; return () => c; }
      throw new Error('unknown name ' + t);
    }
    throw new Error('unexpected ' + t);
  }
  function expr(minP) {
    let left = prim();
    for (;;) {
      let op = peek();
      const implicit = op !== undefined && (/^[A-Za-z_\d.]/.test(op) || op === '(') ;
      if (implicit) op = '*'; // 2x, 3(x+1)
      if (!PREC[op] || op === 'neg') break;
      const [p, assoc] = PREC[op]; if (p < minP) break;
      if (!implicit) next();
      const right = expr(assoc === 'L' ? p + 1 : p);
      const l = left, r = right;
      left = op === '+' ? (s) => l(s) + r(s) : op === '-' ? (s) => l(s) - r(s) : op === '*' ? (s) => l(s) * r(s) : op === '/' ? (s) => l(s) / r(s) : op === '%' ? (s) => l(s) % r(s) : (s) => Math.pow(l(s), r(s));
    }
    return left;
  }
  const f = expr(0); if (i < tok.length) throw new Error('unexpected ' + tok[i]);
  return f;
}
// Throws if the expression does not compile or never yields a finite number over the range.
export function validateExpr(src, vars, range = [-10, 10]) {
  const f = compile(src, vars); const s = {}; vars.forEach((v) => (s[v] = 1)); let ok = 0;
  for (let k = 0; k <= 40; k++) { s.x = range[0] + (range[1] - range[0]) * k / 40; if (Number.isFinite(f(s))) ok++; }
  if (ok < 5) throw new Error('expression is not finite over the range: ' + src);
  return true;
}
