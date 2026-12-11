// Straight-line series declared as an equation, with the code owning the domain.
//
// The problem this solves: when a model hands over a graph of a demand curve it also hands over an
// x domain, and the two disagree, so the drawn curve runs past the point where the quantity or the
// price reaches zero. Correcting that afterwards means trimming a curve behind the student's back,
// or rejecting a whole lesson. Instead the model declares the line (p = a - bq) and the code works
// out where the line physically ends and what the axis must be. Nothing is trimmed: the curve is
// only ever drawn where it exists.
//
// A line here is {intercept: a, slope: b} meaning y = a + b*x, with b negative for a demand curve
// and positive for a supply curve. x is quantity and y is price, cost or revenue.

export const parseLine = (v) => {
  if (!v || typeof v !== 'object') return null;
  const a = Number(v.intercept);
  const b = Number(v.slope);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b === 0) return null;
  return { intercept: a, slope: b };
};

// Where the line reaches y = 0. That is the end of the physical curve when both axes are
// quantities that cannot be negative: a demand line runs out of price at exactly this quantity.
export const zeroCrossing = (line) => {
  const l = parseLine(line);
  if (!l) return null;
  const x = -l.intercept / l.slope;
  return Number.isFinite(x) && x > 0 ? x : null;
};

// The domain and floor for a line whose x and y both cannot go negative. xMax is the zero crossing
// with a small margin, so the curve ends at its own intercept instead of running past it; yMin is 0.
export const domainForLine = (line, { margin = 0.02, min = 0, max = 1000 } = {}) => {
  const cross = zeroCrossing(line);
  if (cross == null) return { xmin: min, xmax: max, ymin: 0, end: null };
  const xmax = Math.min(max, cross * (1 + margin));
  return { xmin: min, xmax, ymin: 0, end: cross };
};

// Points for the drawn series, sampled only across the part of the line that exists. A renderer
// that wants numbers instead of an expression gets these; a renderer that wants an expression gets
// the equation and the domain above.
export const linePoints = (line, { n = 41, margin = 0.02 } = {}) => {
  const l = parseLine(line);
  if (!l) return [];
  const d = domainForLine(l, { margin });
  const out = [];
  for (let i = 0; i < n; i++) {
    const x = d.xmin + ((d.xmax - d.xmin) * i) / (n - 1);
    const y = l.intercept + l.slope * x;
    if (y < -1e-9) break;
    out.push({ x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 });
  }
  return out;
};

// A straight-line expression the model hand-wrote instead of declaring a line, read back into
// intercept and slope. This is how the domain rule still applies when the model ignores the
// instruction to declare one: the expression is already the equation, so the code can read it.
// Only genuinely linear forms match; anything else returns null and the block is left alone.
export const linearFromExpr = (expr) => {
  const s = String(expr || '').replace(/\s+/g, '').replace(/\*\*/g, '^');
  if (!s || /[\^/()]|sin|cos|tan|sqrt|abs|exp|ln|log|pi/.test(s)) return null;
  let m = /^([+-]?\d*\.?\d+)([+-])(\d*\.?\d+)\*x$/.exec(s);
  if (m) return { intercept: Number(m[1]), slope: (m[2] === '-' ? -1 : 1) * Number(m[3]) };
  m = /^([+-]?\d*\.?\d+)\*x([+-])(\d*\.?\d+)$/.exec(s);
  if (m) return { intercept: (m[2] === '-' ? -1 : 1) * Number(m[3]), slope: Number(m[1]) };
  m = /^([+-]?\d*\.?\d+)\*x$/.exec(s);
  if (m) return { intercept: 0, slope: Number(m[1]) };
  m = /^x([+-])(\d*\.?\d+)$/.exec(s);
  if (m) return { intercept: (m[1] === '-' ? -1 : 1) * Number(m[2]), slope: 1 };
  return null;
};

// The expression a graph renderer already understands, for the same line.
export const lineExpr = (line) => {
  const l = parseLine(line);
  if (!l) return null;
  const a = l.intercept;
  const b = l.slope;
  return String(a) + (b < 0 ? ' - ' + Math.abs(b) + ' * x' : ' + ' + b + ' * x');
};

// Apply a declared line to a graph block in place: the block's domain comes from the equation, not
// from whatever the model wrote, and the series expression is rebuilt from it. Returns the block.
export function applyDeclaredLines(block) {
  const series = (block && block.series) || [];
  let end = null;
  let allLines = series.length > 0;
  for (const s of series) {
    const line = parseLine(s.line || s.eq) || linearFromExpr(s.expr);
    if (!line) { allLines = false; continue; }
    const d = domainForLine(line);
    s.expr = lineExpr(line);
    if (d.end != null) end = end == null ? d.end : Math.min(end, d.end);
  }
  // A straight line in the block is enough to fix where the x axis ends: a demand line's intercept
  // is exactly where the quantity stops existing, and a second curved series (total revenue is a
  // parabola) is drawn inside that same range rather than extending it. A block with no straight
  // line at all keeps the domain the model wrote.
  if (end != null) {
    block.xmin = 0;
    block.xmax = Math.round(end * 102 * 100) / 10000;
    block.ymin = 0;
  }
  return block;
}
