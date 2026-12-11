// The fade ladder: after a miss, the student works the same item type four times with less help
// each time, so the last one is theirs alone.
//   1 worked    the full worked example, with a "which rule did this step use?" prompt at each step
//   2 blank-last the same problem with the last step's numbers blanked
//   3 blanks    the same problem with more steps blanked
//   4 clean     the problem with nothing filled in
// It is built from the question's own explanation, so it cannot drift from the item it teaches.
// Blanking is mechanical: a number becomes ____ and nothing else changes, so the steps a student
// sees are the same steps the worked example showed.

const NUM = /-?\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?/g;

const sentences = (txt) => String(txt || '').split(/(?<=[.!?\u0964])\s+/).map((s) => s.trim()).filter(Boolean);

const blankLast = (parts, n) => {
  const out = parts.slice();
  for (let k = 1; k <= n && k <= out.length; k++) {
    const i = out.length - k;
    out[i] = out[i].replace(NUM, '____');
  }
  return out;
};

export function buildLadder(q) {
  const steps = sentences(q && q.explanation);
  const stem = String((q && q.stem) || '');
  // The worked example needs at least two moves, otherwise there is nothing to fade: a single
  // sentence is shown once as the example and the clean item follows it.
  const worked = steps.length >= 2 ? steps : [String((q && q.explanation) || '').trim()].filter(Boolean);
  const ladder = [];
  if (worked.length) {
    ladder.push({ kind: 'worked', text: worked.join(' '), rule: 'Which rule did each step use?' });
    ladder.push({ kind: 'blank-last', text: blankLast(worked, 1).join(' ') });
    if (worked.length >= 3) ladder.push({ kind: 'blanks', text: blankLast(worked, Math.min(worked.length - 1, 2)).join(' ') });
  }
  ladder.push({ kind: 'clean', text: stem ? stem + ' Now do it yourself, with no steps filled in.' : 'Now do the same kind of problem yourself, with no steps filled in.' });
  return ladder;
}

// The card the student reads after two misses. It replaces a single "here is the answer" paragraph
// with the same four moves, in order, so the last thing on screen is the problem and nothing else.
export function ladderText(q, labels = {}) {
  const L = { worked: 'Worked example:', 'blank-last': 'Now the same problem with the last step blanked:', blanks: 'Again, with more steps blanked:', clean: 'Your turn:', ...labels };
  return buildLadder(q).map((s) => (L[s.kind] || '') + ' ' + s.text + (s.rule ? '\n' + s.rule : '')).join('\n\n');
}
