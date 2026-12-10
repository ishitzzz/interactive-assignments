// Maths text the generator returns is not always clean: it sometimes doubles every backslash
// (\\(g=9.81\\,\\text{m/s}^2\\)) and sometimes uses \( \) instead of $ $. Stored text is normalised
// once here so every surface renders the same thing, and the client renderer also repairs old
// lessons that were stored before this existed.
export function normalizeMath(s) {
  if (typeof s !== 'string' || !s) return s;
  let t = s.replace(/\\\\/g, '\\').replace(/\\\$/g, '\$');
  // A model that escapes newlines leaves a literal \n on the page; turn those into real breaks.
  t = t.replace(/\\r\\n|\\n/g, '\n');
  t = t.replace(/\\\[([\s\S]+?)\\\]/g, (m, x) => '$$' + x + '$$');
  t = t.replace(/\\\(([\s\S]+?)\\\)/g, (m, x) => '$' + x + '$');
  return t;
}

export function normalizeQuestion(q) {
  if (!q || typeof q !== 'object') return q;
  for (const k of ['stem', 'explanation', 'hint', 'misconception']) if (typeof q[k] === 'string') q[k] = normalizeMath(q[k]);
  if (Array.isArray(q.options)) for (const o of q.options) {
    if (typeof o.text === 'string') o.text = normalizeMath(o.text);
    if (o.remedial && typeof o.remedial.body === 'string') o.remedial.body = normalizeMath(o.remedial.body);
  }
  return q;
}

export function normalizeLesson(l) {
  if (!l || typeof l !== 'object') return l;
  for (const k of ['title', 'subtitle', 'summary']) if (typeof l[k] === 'string') l[k] = normalizeMath(l[k]);
  for (const b of [...(l.blocks || []), ...(l.bank || [])]) {
    if (!b || typeof b !== 'object') continue;
    if (b.type === 'question' || Array.isArray(b.options)) normalizeQuestion(b);
    for (const k of ['heading', 'body', 'stem', 'explanation', 'caption']) if (typeof b[k] === 'string') b[k] = normalizeMath(b[k]);
    // A table cell is text too: it can carry a formula, and it can carry the same doubled
    // backslashes the rest of the lesson does.
    if (Array.isArray(b.head)) b.head = b.head.map((c) => (typeof c === 'string' ? normalizeMath(c) : c));
    if (Array.isArray(b.rows)) b.rows = b.rows.map((r) => (Array.isArray(r) ? r.map((c) => (typeof c === 'string' ? normalizeMath(c) : c)) : r));
  }
  return l;
}
