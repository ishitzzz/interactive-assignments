const GREEK = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', Delta: 'Δ', epsilon: 'ε', theta: 'θ', Theta: 'Θ', lambda: 'λ', mu: 'μ', pi: 'π', Pi: 'Π', rho: 'ρ', sigma: 'σ', Sigma: 'Σ', tau: 'τ', phi: 'φ', Phi: 'Φ', omega: 'ω', Omega: 'Ω' };
const SYM = { degree: '°', times: '×', cdot: '·', div: '÷', pm: '±', leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠', approx: '≈', infty: '∞', sqrt: '√', sum: 'Σ', rightarrow: '→', to: '→', leftarrow: '←', Rightarrow: '⇒', percent: '%' };
const SUP = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', n: 'ⁿ', i: 'ⁱ' };
export function plainText(input) {
  let s = String(input == null ? '' : input);
  s = s.replace(/\\text\s*\{([^{}]*)\}/g, '$1');
  s = s.replace(/\\mathrm\s*\{([^{}]*)\}/g, '$1');
  s = s.replace(/\\\(|\\\)|\\\[|\\\]/g, '');
  s = s.replace(/\$\$?/g, '');
  s = s.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, (m, a, b) => (/[+\-*/ ]/.test(a + b) ? '(' + a + ')/(' + b + ')' : a + '/' + b));
  s = s.replace(/\\sqrt\s*\{([^{}]*)\}/g, (m, a) => '\u221a(' + a + ')');
  s = s.replace(/\\([A-Za-z]+)/g, (m, w) => GREEK[w] || SYM[w] || w);
  s = s.replace(/\^\{?([0-9ni])\}?/g, (m, c) => SUP[c] || c);
  s = s.replace(/[{}]/g, '');
  s = s.replace(/\\([^A-Za-z])/g, '$1');
  return s.replace(/\s+/g, ' ').trim();
}
