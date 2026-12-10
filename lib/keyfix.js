const NUM = /-?\d[\d,]*\.?\d*/g;
const num = (s) => { const m = String(s).match(NUM); return m ? Number(m[0].replace(/,/g, '')) : NaN; };
const same = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= Math.max(1e-9, Math.abs(b) * 0.005);

export function explainedValue(text) {
  const t = String(text || '').replace(/\s+/g, ' ');
  const parts = t.split('=');
  if (parts.length < 2) return NaN;
  const tail = parts[parts.length - 1].replace(/[.;].*$/, '');
  const m = tail.match(NUM);
  return m ? Number(m[0].replace(/,/g, '')) : NaN;
}

export function fixAnswerKey(q) {
  if (!q || !Array.isArray(q.options)) return null;
  const ci = q.options.findIndex((o) => o.correct === true);
  if (ci < 0) return null;
  const ev = explainedValue(q.explanation);
  if (!Number.isFinite(ev)) return null;
  const vals = q.options.map((o) => num(o.text));
  if (vals.some((v) => !Number.isFinite(v))) return null;
  // Only single-quantity questions. An option like "gradient = 3, y-intercept = -4" carries two
  // numbers, and a single number from the explanation cannot say which one it is talking about:
  // matching the first number moved this key onto the wrong option (gradient 3 / intercept -4
  // became the option that reads gradient -4 / intercept 3). Refusing here is the fix.
  const numberCount = (t) => (String(t || '').match(NUM) || []).length;
  if (q.options.some((o) => numberCount(o.text) !== 1)) return null;
  if (same(vals[ci], ev)) return null;
  const hits = vals.map((v, i) => (same(v, ev) ? i : -1)).filter((i) => i >= 0);
  if (hits.length !== 1) return { error: 'explanation value ' + ev + ' does not match the keyed answer ' + vals[ci] + ' and matches ' + hits.length + ' options' };
  const ni = hits[0];
  const old = q.options[ci], nw = q.options[ni];
  old.correct = false; nw.correct = true;
  if (!(old.remedial && old.remedial.body)) old.remedial = { title: 'Check the working', body: String(q.explanation || '') };
  return { moved: [ci, ni], from: old.text, to: nw.text };
}
