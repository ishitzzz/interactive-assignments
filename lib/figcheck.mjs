// The figure gate for a parts map: three checks, taken from the parent's figgate contract and mapped
// to our block shape rather than the other way round.
//
// Ours is an image block with `annotations: [{label, note, box}]`, a `title` that names the idea and
// a `concept` id that must be one of the lesson's concepts. There is no `relation` field in our
// records, so the third check of the contract (a claimed relation drawn between two parts that both
// exist) has nothing to read yet and is not faked here: it runs only when a block declares one.
//
// Label width is measured, not guessed: the caller passes a measure(text) that returns pixels in the
// real drawing font, and the limit is the width the label actually gets at phone width.

const STOP = new Set(['the', 'a', 'an', 'of', 'to', 'in', 'on', 'for', 'with', 'by', 'from', 'at', 'and', 'or', 'is', 'are', 'its', 'their', 'this', 'that', 'these', 'those']);
const words = (s) => String(s == null ? '' : s).trim().split(/\s+/).filter(Boolean);
const lower = (s) => words(s).map((w) => w.toLowerCase().replace(/^[^a-z0-9]+|[^a-z0-9]+$/gi, '')).filter(Boolean);
const singular = (w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
const contentTokens = (s) => new Set(lower(s).filter((w) => !STOP.has(w)).map(singular));
const overlap = (a, b) => {
  const at = contentTokens(a), bt = contentTokens(b);
  if (!bt.size) return 0;
  return [...bt].filter((x) => at.has(x)).length / bt.size;
};


// A label has to name something. This is the check the contract describes, ported: a sentence stub
// ("If a small"), a clause ("Demand falls when price rises"), a bare article, an ellipsis or a label
// too long for the box are all refusals rather than something a person notices on the student page.
const LEADING_BAD = new Set(['if', 'it', 'they', 'this', 'that', 'these', 'those', 'there', 'when', 'because', 'which',
  'so', 'then', 'and', 'but', 'or', 'as', 'while', 'since', 'although', 'though', 'however', 'therefore', 'thus',
  'also', 'he', 'she', 'we', 'you', 'i', 'its', 'their', 'our', 'your', 'his', 'her', 'them', 'us', 'me', 'my',
  'is', 'are', 'was', 'were', 'to', 'of', 'in', 'on', 'for', 'with', 'by', 'from', 'at', 'not', 'both', 'each']);
const CLAUSE_MARKERS = new Set(['is', 'are', 'was', 'were', 'be', 'been', 'being', 'has', 'have', 'had', 'do', 'does',
  'did', 'can', 'will', 'would', 'should', 'must', 'may', 'might', 'if', 'when', 'because', 'which', 'that', 'than',
  'while', 'since', 'although', 'though', 'however', 'therefore', 'thus']);

export function labelProblem(label, limit = 24, kind = 'part') {
  const raw = String(label == null ? '' : label);
  const t = raw.trim();
  if (!t) return 'is empty';
  if (/[\n\r]/.test(raw)) return 'has a line break in it';
  if (/(\.\.\.|…)\s*$/.test(t)) return 'ends in an ellipsis, so it was already cut somewhere upstream';
  if (/[.!?]\s*$/.test(t) && !/^[A-Z]{2,}$/.test(t)) return 'ends with a full stop: a label is a name, not a sentence';
  const w = lower(t);
  if (!w.length) return 'has no words in it';
  if (w.length === 1 && STOP.has(w[0])) return 'is a single filler word';
  if (LEADING_BAD.has(w[0])) return 'starts with "' + w[0] + '", so it is the start of a sentence, not a name';
  if (w.some((x) => CLAUSE_MARKERS.has(x))) return 'contains a verb, so it is a sentence rather than a name';
  const chars = t.length;
  if (chars > limit) return 'is ' + chars + ' characters and the ' + kind + ' space holds ' + limit + ', so it will be cut off';
  return '';
}

// 1. The picture is about the idea the lesson teaches.
export function checkCentre(block, lesson) {
  const problems = [];
  const concepts = (lesson && lesson.concepts) || [];
  const title = String(block && block.title || '').trim();
  if (!title) { problems.push('the figure has no title naming the idea it shows'); return problems; }
  // With no concept list there is nothing to compare against, and refusing every figure for the
  // caller's missing argument would be the gate lying about the picture. It says nothing instead.
  if (!concepts.length) return problems;
  const ids = concepts.map((c) => c && c.id).filter(Boolean);
  const declared = block && block.concept;
  if (declared && ids.length && !ids.includes(declared)) {
    problems.push('the figure says it is for concept "' + declared + '", which is not one of this lesson\'s concepts (' + ids.join(', ') + ')');
    return problems;
  }
  const target = declared && ids.includes(declared) ? (concepts.find((c) => c.id === declared) || {}).name : null;
  if (target) {
    if (overlap(title, target) < 0.6) problems.push('the figure is titled "' + title + '" but its concept is "' + target + '", so the picture is about something other than the idea it claims');
  } else {
    const best = concepts.map((c) => ({ n: c && c.name, s: overlap(title, c && c.name) })).sort((a, b) => b.s - a.s)[0];
    if (!best || best.s < 0.6) problems.push('the figure is titled "' + title + '" and none of this lesson\'s concepts matches it' + (best && best.n ? ' (closest: "' + best.n + '")' : ''));
  }
  return problems;
}

// 2. Every label fits the width it is actually drawn in, in the real font.
export function checkLabels(block, { measure, width, padding = 16 } = {}) {
  const problems = [];
  const list = (block && block.annotations) || [];
  if (!list.length) { problems.push('the figure has no labels'); return problems; }
  const avail = Number(width) - padding;
  for (const a of list) {
    const label = String((a && a.label) || '').trim();
    if (!label) { problems.push('a label is empty'); continue; }
    if (typeof measure === 'function' && avail > 0) {
      const px = measure(label);
      if (px > avail) problems.push('the label "' + label + '" is ' + Math.round(px) + 'px wide in the drawing font and the space is ' + Math.round(avail) + 'px, so it is cut off');
    }
  }
  return problems;
}

// 3. A relation, when a block declares one, must join two labels that exist.
export function checkRelation(block) {
  const problems = [];
  const rel = block && block.relation;
  if (!rel) return problems;
  const labels = ((block && block.annotations) || []).map((a) => String((a && a.label) || '').trim().toLowerCase());
  for (const end of ['from', 'to']) {
    const v = String(rel[end] || '').trim().toLowerCase();
    if (!v) { problems.push('the relation has no "' + end + '"'); continue; }
    if (!labels.includes(v)) problems.push('the relation joins "' + rel[end] + '", which is not one of the labels drawn');
  }
  return problems;
}

export function checkFigureBlock(block, lesson, opts = {}) {
  if (!block || block.type !== 'image') return { problems: ['not an image block'], warnings: [] };
  const problems = [...checkCentre(block, lesson), ...checkLabels(block, opts), ...checkRelation(block)];
  return { problems, warnings: [] };
}
