// Is the reteach card sufficient for the item, independent of what any model already knows?
// The item's own explanation is its solution path; each sentence of it is one move the student has
// to make. A move is present in the card when the card carries that move's distinctive words, in
// any order and any wording: "find the common denominator" and "make the denominators the same" are
// the same move. A move with no words in the card is a move the card cannot teach, whatever a model
// says when asked. Deterministic: same card, same item, same answer.

const STOP = new Set('the and for with that this from have what when which your you are was were will would can could about into their them they there here than then does did doing how why who whom whose not but all any each more most some such only also very just use used using given find given'.split(' '));

export const terms = (text) => {
  const words = String(text || '').toLowerCase().match(/[a-z][a-z\-]{2,}/g) || [];
  return [...new Set(words.filter((w) => !STOP.has(w)))];
};

// A move is an OPERATION the student has to perform. A sentence that explains why something is
// true, or why a wrong answer is wrong, is rationale: it belongs in the card but it is not a step
// the item requires, and counting it as a missing move would mark a good card as insufficient.
const ACTION = /\b(find|convert|add|subtract|multiply|divide|substitut\w*|simplif\w*|combine|group|compare|apply|comput\w*|write|label|set|keep|cancel|factor\w*|expand|solve|identif\w*|reduc\w*|denominator|numerator|balance|rotate|insert|delete|map|draw|plot|calculat\w*|evaluat\w*|replace|choose|select)/i;
const RATIONALE = /\b(because|why|reason|since|important|efficient|cheaper|faster|incorrect|wrong|mistake|error|misconception|remember|note that)\b/i;

export const moves = (item) => String((item && item.explanation) || '')
  .split(/(?<=[.!?\u0964])\s+/).map((s) => s.trim()).filter((s) => s.length > 12)
  .map((s) => {
    // A sentence that opens with the action is a move, even if it also says why ("Subtract because
    // the sign is negative"). A sentence that opens some other way and explains is rationale, even
    // if it mentions an action ("This is faster than expanding along a column").
    const opens = /^[^a-z]*([a-z]+)/i.exec(s);
    const startsWithAction = !!(opens && ACTION.test(opens[1]));
    const kind = startsWithAction ? 'operation' : RATIONALE.test(s) ? 'rationale' : ACTION.test(s) ? 'operation' : 'other';
    return { text: s, terms: terms(s), kind };
  });

// A move counts as present when at least half of its distinctive words appear in the card. Half,
// not all: a card is allowed its own wording. A move with fewer than two distinctive words is
// judged on those words alone.
export function coverage(card, item) {
  const have = new Set(terms(card));
  const ms = moves(item).filter((m) => m.kind !== 'rationale').map((m) => {
    const missing = m.terms.filter((t) => !have.has(t));
    const need = Math.max(1, Math.ceil(m.terms.length / 2));
    return { move: m.text, terms: m.terms.length, missing, present: m.terms.length - missing.length >= need };
  });
  const present = ms.filter((m) => m.present).length;
  const rationale = moves(item).filter((m) => m.kind === 'rationale').length;
  return { required: ms.length, present, missing: ms.filter((m) => !m.present), rationale, score: ms.length ? present / ms.length : null };
}

export function report(lesson, cardFor) {
  const rows = [];
  for (const b of (lesson.blocks || [])) {
    if (b.type !== 'question') continue;
    const card = cardFor(b);
    const c = coverage(card, b);
    rows.push({ id: b.id || b.bid, concept: b.concept, difficulty: b.difficulty || 2, required: c.required, present: c.present, score: c.score, missing: c.missing.map((m) => ({ move: m.move, missingTerms: m.missing })) });
  }
  const scored = rows.filter((r) => r.score !== null);
  return { questions: rows.length, meanScore: scored.length ? scored.reduce((a, r) => a + r.score, 0) / scored.length : null, rows };
}

// What the student's card actually carries. The room shows the concept's reteach text cut to its
// first two sentences (lib/room.js, twoSentences), so measuring the whole paragraph would credit
// moves the student never sees. Measure the text that is shown.
export const cardText = (concept) => String((concept && concept.reteach && concept.reteach.body) || '')
  .split(/(?<=[.!?\u0964])\s+/).filter(Boolean).slice(0, 2).join(' ');

// The hardest item of each concept is the one the card has to be good enough for: a student who
// misses an easy item gets this card and then meets the hard item later in the same assignment.
export function gaps(lesson) {
  const out = [];
  for (const c of (lesson.concepts || [])) {
    const items = (lesson.blocks || []).filter((b) => b.type === 'question' && b.concept === c.id && b.explanation);
    if (items.length < 2) continue;
    const hard = items.reduce((a, b) => ((b.difficulty || 2) > (a.difficulty || 2) ? b : a), items[0]);
    const cov = coverage(cardText(c), hard);
    if (cov.score === null) continue;
    out.push({ concept: c.id, name: c.name, item: hard.id || hard.bid, difficulty: hard.difficulty || 2, required: cov.required, present: cov.present, score: cov.score, missing: cov.missing.map((m) => m.move) });
  }
  return out;
}

// A rewrite is only taken when it covers more of the hard item's moves than the text it replaces.
// Otherwise the top-up could swap a card that teaches for a card that merely reads better.
export const better = (lesson, conceptId, body) => {
  const c = (lesson.concepts || []).find((x) => x.id === conceptId);
  if (!c) return false;
  const items = (lesson.blocks || []).filter((b) => b.type === 'question' && b.concept === conceptId && b.explanation);
  if (items.length < 2) return false;
  const hard = items.reduce((a, b) => ((b.difficulty || 2) > (a.difficulty || 2) ? b : a), items[0]);
  const before = coverage(cardText(c), hard).score ?? 0;
  const after = coverage(String(body || '').split(/(?<=[.!?\u0964])\s+/).filter(Boolean).slice(0, 2).join(' '), hard).score ?? 0;
  return after > before;
};
