// The fade ladder: after a miss, the student works the same item type with less help each time, so
// the last one is theirs alone.
//   1 worked     the full worked example, with a "which rule did each step use?" prompt
//   2 blank-last the same problem with what the last step produces blanked
//   3 blanks     the same problem with what the last two steps produce blanked
//   4 clean      the problem with nothing filled in
// Only the RESULT of a step is blanked, never its inputs: a rung that blanks the operands too is not
// a faded step, it is an empty problem, and a student cannot tell what to do with it. A step that
// produces more than one quantity gives up one blank per rung, in the order it produces them.
// Built from the question's own explanation, so the faded steps are the steps the example showed.

const NUM = /-?\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?/g;
const MARK = /(?:=|→|->|\bwhich is\b|\bis\b|\bto\b|:)\s*([^.;\n]+)/gi;

const sentences = (txt) => String(txt || '').split(/(?<=[.!?\u0964])\s+/).map((s) => s.trim()).filter(Boolean);

// Where a sentence states what its step produced: everything after the last "=", "is", "to", ":".
// Fractions count as one quantity ("3/4"), so blanking a produced fraction does not split it.
export function producedSpans(sentence) {
  // Only the LAST marker in the sentence states what the step finally produced; earlier ones are
  // setup ("groups of 1s, which results in ..."), and blanking from them sweeps inputs into the
  // blank. A number glued to a letter ("1s", "2nd") is a label, not a quantity, so it is skipped.
  const re = new RegExp(MARK.source, 'gi');
  let m, last = null;
  while ((m = re.exec(sentence))) last = m;
  if (!last) return [];
  const seg = last[1];
  const base = last.index + last[0].length - seg.length;
  const out = [];
  const num = new RegExp(NUM.source, 'g');
  let mm;
  while ((mm = num.exec(seg))) {
    const after = seg.charAt(mm.index + mm[0].length);
    if (/[A-Za-z]/.test(after)) continue;
    out.push({ start: base + mm.index, end: base + mm.index + mm[0].length });
  }
  return out;
}

const blankAt = (sentence, spans) => {
  let s = sentence;
  for (const sp of [...spans].sort((a, b) => b.start - a.start)) s = s.slice(0, sp.start) + '____' + s.slice(sp.end);
  return s;
};

export function buildLadder(q) {
  const steps = sentences(q && q.explanation);
  const stem = String((q && q.stem) || '');
  const spans = steps.map(producedSpans);
  const join = (perStep) => steps.map((s, i) => (perStep[i] && perStep[i].length ? blankAt(s, perStep[i]) : s)).join(' ');
  const ladder = [];
  if (steps.length) ladder.push({ kind: 'worked', text: steps.join(' '), rule: 'Which rule did each step use?' });
  // Rung 2: one blank, on what the last step produced.
  if (steps.length) {
    const per = steps.map(() => []);
    const last = steps.length - 1;
    if (spans[last].length) per[last] = [spans[last][0]];
    if (per.some((x) => x.length)) ladder.push({ kind: 'blank-last', text: join(per) });
  }
  // Rung 3: the last step's next produced quantity, and the step before it gives up its first.
  if (steps.length >= 2) {
    const per = steps.map(() => []);
    const last = steps.length - 1;
    if (spans[last].length > 1) per[last] = [spans[last][1]];
    else if (spans[last].length) per[last] = [spans[last][0]];
    if (spans[last - 1].length) per[last - 1] = [spans[last - 1][0]];
    if (per.some((x) => x.length)) ladder.push({ kind: 'blanks', text: join(per) });
  }
  ladder.push({ kind: 'clean', text: stem ? stem + ' Now do it yourself, with no steps filled in.' : 'Now do the same kind of problem yourself, with no steps filled in.' });
  return ladder;
}

// The card the student reads after two misses. Same four moves, in order, so the last thing on
// screen is the problem and nothing else.
export function ladderText(q, labels = {}) {
  const L = { worked: 'Worked example:', 'blank-last': 'Now the same problem with the last step blanked:', blanks: 'Again, with the last two results blanked:', clean: 'Your turn:', ...labels };
  return buildLadder(q).map((s) => (L[s.kind] || '') + ' ' + s.text + (s.rule ? '\n' + s.rule : '')).join('\n\n');
}
