// The meet shape, in four prices and nothing else.
//
// A model that writes a slope, an intercept and an equilibrium can write them wrong, and it did:
// two slopes that were not positive, a demand intercept under the supply intercept so the two lines
// never met, and an expression naming variables the renderer does not have. None of those is
// expressible here. The model gives each line's price at the left edge of the quantity axis and at
// its right edge; the slope, the intercept, the crossing and where the crossing moves are derived
// below. A vertical line is impossible, and inside the box two lines that span the axis cannot fail
// to meet because demand falls while supply rises.
//
// Shared by the gate (lib/generate.js) and kept in step with the renderer (lib/simspec.mjs), which
// carries the same arithmetic inline because it is a browser script in a string.

const READOUTS = ['equilibriumPrice', 'equilibriumQuantity', 'demandSlope', 'supplySlope'];
const CLAUSE = /\b(is|are|was|were|if|when|because|which|that|will|would|should|must|can|has|have|does|do)\b/i;

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);
const lineOf = (l, xmin, xmax) => {
  const a = num(l.atMin), b = num(l.atMax);
  if (a === null || b === null || xmax === xmin) return null;
  const m = (b - a) / (xmax - xmin);
  return { m, c: a - m * xmin, a, b };
};

// The crossing for one slider position, or why there is none inside the box.
export function meetAt(spec, shiftValue = 0) {
  const x = spec.x || {}, y = spec.y || {};
  const xmin = num(x.min), xmax = num(x.max), pmin = num(y.min), pmax = num(y.max);
  const demand = (spec.lines || []).find((l) => l && l.role === 'demand');
  const supply = (spec.lines || []).find((l) => l && l.role === 'supply');
  if (!demand || !supply || xmin === null || xmax === null) return { ok: false, why: 'a line is missing' };
  const shift = spec.shift || {};
  const shiftOn = shift.line === demand.name ? demand : shift.line === supply.name ? supply : null;
  const d = lineOf(demand, xmin, xmax), s = lineOf(supply, xmin, xmax);
  if (!d || !s) return { ok: false, why: 'a line has no numbers' };
  const raw = shiftOn ? Number(shiftValue) || 0 : 0;
  // A price shift moves the line's intercept by that many price units. A quantity shift moves it
  // along the axis, which is the same as moving the intercept by minus slope times the quantity.
  let dc = d.c, sc = s.c;
  if (shiftOn === demand) dc = shift.by === 'quantity' ? d.c - d.m * raw : d.c + raw;
  if (shiftOn === supply) sc = shift.by === 'quantity' ? s.c - s.m * raw : s.c + raw;
  if (Math.abs(d.m - s.m) < 1e-12) return { ok: false, why: 'the lines are parallel, so they never meet' };
  const q = (sc - dc) / (d.m - s.m);
  const p = d.m * q + dc;
  return { ok: true, q, p, demand: { ...d, c: dc }, supply: { ...s, c: sc }, xmin, xmax, pmin, pmax, shifted: !!shiftOn && raw !== 0, shiftValue: raw };
}

// Every way this spec can be wrong, in the words the model gets back.
export function checkMeet(spec) {
  const problems = [], warnings = [];
  const P = (code, msg) => problems.push({ code, msg });
  const W = (code, msg) => warnings.push({ code, msg });
  const x = spec.x || {}, y = spec.y || {};
  const xmin = num(x.min), xmax = num(x.max), pmin = num(y.min), pmax = num(y.max);

  if (xmin === null || xmax === null || xmax <= xmin) P('x-range', 'the quantity axis has no usable range (' + x.min + ' to ' + x.max + ')');
  if (pmin === null || pmax === null || pmax <= pmin) P('y-range', 'the price axis has no usable range (' + y.min + ' to ' + y.max + ')');
  for (const [axis, o] of [['quantity', x], ['price', y]]) {
    const lab = String(o.label || '');
    if (!lab.trim()) P('axis-label', 'the ' + axis + ' axis has no label');
    else if (CLAUSE.test(lab)) P('axis-label', 'the ' + axis + ' axis label "' + lab + '" is a clause, not a name');
    else if (lab.length > 24) P('axis-label', 'the ' + axis + ' axis label "' + lab + '" is ' + lab.length + ' characters and the axis has room for 24');
  }
  const lines = Array.isArray(spec.lines) ? spec.lines : [];
  // The prompt carries a worked example with four fixed prices, and a model that is given four numbers
  // and no instruction copies them: every meet sim then draws the same market with different labels,
  // and every check passes it because a valid market is a valid market. These exact four are the
  // example's, so they are refused by name. Nothing else about the spec is affected.
  {
    const byRole = Object.fromEntries(lines.filter(Boolean).map((l) => [String(l.role || ''), l]));
    const eq = (a, b) => Number(a) === Number(b);
    if (byRole.demand && byRole.supply && eq(byRole.demand.atMin, 9) && eq(byRole.demand.atMax, 1) && eq(byRole.supply.atMin, 3) && eq(byRole.supply.atMax, 5)) {
      P('example-numbers', 'these are the placeholder prices from the example in the prompt (9 and 1 for demand, 3 and 5 for supply), which exist only to show the shape: use this lesson\'s own market, with prices and quantities that suit its quantities and money');
    }
  }
  const roles = lines.map((l) => l && l.role);
  for (const r of ['demand', 'supply']) if (!roles.includes(r)) P('line-missing', 'there is no ' + r + ' line');
  if (lines.length > 2) P('too-many-lines', 'the meet shape draws two lines, this has ' + lines.length);
  for (const l of lines) {
    if (!l) continue;
    const name = String(l.name || '');
    const where = 'the ' + (l.role || 'line') + ' line' + (name ? ' ("' + name + '")' : '');
    if (!name.trim()) P('line-name', where + ' has no name');
    else if (CLAUSE.test(name)) P('line-name', where + ' is named with a clause, not a name');
    else if (name.length > 20) P('line-name', where + ' is named "' + name + '", ' + name.length + ' characters where the label has room for 20');
    const a = num(l.atMin), b = num(l.atMax);
    if (a === null || b === null) { P('line-numbers', where + ' does not give a price at both edges of the axis'); continue; }
    if (a === b) P('line-flat', where + ' is flat (' + a + ' at both ends), so the price does not respond to quantity at all');
    if (pmin !== null && pmax !== null && (a < pmin || a > pmax || b < pmin || b > pmax)) P('line-outside', where + ' leaves the price axis: it gives ' + a + ' and ' + b + ' on an axis of ' + pmin + '-' + pmax);
    if (l.role === 'demand' && !(a > b)) P('line-direction', where + ' does not fall as quantity rises (' + a + ' to ' + b + '), and demand falls');
    if (l.role === 'supply' && !(a < b)) P('line-direction', where + ' does not rise as quantity rises (' + a + ' to ' + b + '), and supply rises');
  }

  const m = meetAt(spec, 0);
  if (m.ok) {
    const qInset = (m.xmax - m.xmin) * 0.05, pInset = (m.pmax - m.pmin) * 0.05;
    if (m.q < m.xmin + qInset || m.q > m.xmax - qInset) P('no-crossing', 'the two lines meet at quantity ' + m.q.toFixed(1) + ', which is ' + (m.q < m.xmin + qInset ? 'at or past the left edge' : 'at or past the right edge') + ' of the axis (' + m.xmin + '-' + m.xmax + '), so the student never sees them cross');
    else if (m.p < m.pmin + pInset || m.p > m.pmax - pInset) P('no-crossing', 'the two lines meet at a price of ' + m.p.toFixed(1) + ', which is outside the price axis (' + m.pmin + '-' + m.pmax + ')');
  } else if (m.why && !problems.length) P('no-crossing', m.why);

  // The failure that survives the four prices, and the one a student finds by dragging: the lines meet
  // at the default and stop meeting once the slider moves. Checked at the bottom and the top of the
  // range, not only where it opens.
  const sh = spec.shift;
  if (!sh) P('no-shift', 'there is no shift, so nothing on the picture moves when the student drags');
  else {
    const onLine = lines.find((l) => l && l.name === sh.line);
    if (!onLine) P('shift-line', 'the shift moves "' + sh.line + '", which is not one of the lines');
    const lo = num(sh.min), hi = num(sh.max);
    if (lo === null || hi === null || hi <= lo) P('shift-range', 'the shift range is empty (' + sh.min + ' to ' + sh.max + ')');
    else if (!['price', 'quantity'].includes(sh.by)) P('shift-by', 'the shift moves along "' + sh.by + '", which is not price or quantity');
    else {
      for (const v of [lo, hi]) {
        const s = meetAt(spec, v);
        if (!s.ok) { P('shift-breaks', 'with the shift at ' + v + ' the lines do not meet at all (' + s.why + ')'); continue; }
        const qInset = (s.xmax - s.xmin) * 0.05, pInset = (s.pmax - s.pmin) * 0.05;
        if (s.q < s.xmin + qInset || s.q > s.xmax - qInset || s.p < s.pmin + pInset || s.p > s.pmax - pInset)
          P('shift-breaks', 'with the shift at ' + v + ' the lines meet at quantity ' + s.q.toFixed(1) + ' and price ' + s.p.toFixed(1) + ', outside the box, so at that slider position the picture shows two lines that never meet');
      }
      const dv = num(sh.value);
      if (dv === null || dv < lo || dv > hi) P('shift-default', 'the shift default ' + sh.value + ' is outside ' + lo + '-' + hi);
    }
  }

  const readout = Array.isArray(spec.readout) ? spec.readout : [];
  if (!readout.length) W('no-readout', 'nothing is shown as a number, so the equilibrium has to be read off the picture');
  for (const r of readout) if (!READOUTS.includes(r)) P('readout-name', 'the readout "' + r + '" is not one the renderer computes. It knows ' + READOUTS.join(', '));

  const task = String(spec.task || '');
  if (task && /which|what|where/i.test(task) && !/move|slide|drag|shift|change|watch/i.test(task)) W('task-passive', 'the task asks a question but never tells the student to move the slider');
  return { problems, warnings };
}

export const meetRepairPrompt = (problems) => [
  'Your simulation spec was rejected. Fix only these, then return the whole spec as JSON.',
  ...problems.map((p, i) => (i + 1) + '. ' + p.msg),
  'Give only the price at the left and right edge of the quantity axis for each line. Do not write a slope, an intercept or an equilibrium value.',
].join('\n');
