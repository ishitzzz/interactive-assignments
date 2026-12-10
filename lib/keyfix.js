// The explanation often quotes a number, and that number is usually a GIVEN value, not the answer:
// "a number increased by 7 gives 25" explains 18 by quoting 25. Reading a number out of an
// explanation therefore cannot decide an answer key. This module no longer moves keys. It detects
// the disagreement, records it on the question, and leaves the key exactly as generated, so the
// teacher sees it and decides. Six live questions were re-keyed by the old version; four of them
// ended up wrong.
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

// Returns null when there is nothing to say, { error } when the question itself is inconsistent,
// and { flagged: true, keyIndex, altIndex } when the explanation's number sits on a different
// option. It never changes `correct`.
export function flagAnswerKey(q) {
  if (!q || !Array.isArray(q.options)) return null;
  const ci = q.options.findIndex((o) => o.correct === true);
  if (ci < 0) return null;
  const ev = explainedValue(q.explanation);
  if (!Number.isFinite(ev)) return null;
  const vals = q.options.map((o) => num(o.text));
  if (vals.some((v) => !Number.isFinite(v))) return null;
  // Only single-quantity options: "gradient = 3, y-intercept = -4" carries two numbers and one
  // number from the explanation cannot say which one it means.
  const numberCount = (t) => (String(t || '').match(NUM) || []).length;
  if (q.options.some((o) => numberCount(o.text) !== 1)) return null;
  if (same(vals[ci], ev)) return null;
  const hits = vals.map((v, i) => (same(v, ev) ? i : -1)).filter((i) => i >= 0);
  if (hits.length !== 1) return { error: 'explanation value ' + ev + ' does not match the keyed answer ' + vals[ci] + ' and matches ' + hits.length + ' options' };
  q.keycheck = 'disputed';
  q.keyalt = hits[0];
  q.keyaltFrom = 'explanation';
  return { flagged: true, keyIndex: ci, altIndex: hits[0], from: q.options[ci].text, to: q.options[hits[0]].text };
}

// Kept under the old name for the generation path's log line; it now only flags.
export const fixAnswerKey = flagAnswerKey;
