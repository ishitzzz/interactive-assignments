// Edit a sim in place.
//
// A teacher tweaks a part of a sim ("widen the slider range", "label the axis", "use 20 m/s"), not
// replace it. So an edit is a list of small exact replacements, applied to the stored HTML here,
// and everything the teacher did not ask about stays byte-identical by construction.
//
// Strict on purpose, for the same reason the cache key is: a find string that is missing, empty or
// ambiguous is rejected, and one rejected edit rejects the whole patch. No fuzzy matching, no
// "close enough" span, and never a partial application, because a half-applied patch is a sim
// nobody asked for.

export function applyPatch(html, edits) {
  if (typeof html !== 'string') return { ok: false, why: 'no html to edit' };
  if (!Array.isArray(edits) || !edits.length) return { ok: false, why: 'no edits in the patch' };
  let out = html;
  const applied = [];
  for (let i = 0; i < edits.length; i++) {
    const e = edits[i] || {};
    const find = typeof e.find === 'string' ? e.find : '';
    const replace = typeof e.replace === 'string' ? e.replace : null;
    if (!find) return { ok: false, why: `edit ${i + 1} has no find text`, applied };
    if (replace === null) return { ok: false, why: `edit ${i + 1} has no replace text`, applied };
    const first = out.indexOf(find);
    if (first < 0) return { ok: false, why: `edit ${i + 1} does not match the current sim`, applied };
    if (out.indexOf(find, first + 1) >= 0) return { ok: false, why: `edit ${i + 1} matches more than one place`, applied };
    out = out.slice(0, first) + replace + out.slice(first + find.length);
    applied.push({ find, replace });
  }
  return { ok: true, html: out, applied };
}

// The bytes outside the replaced spans, so a caller can prove the rest did not move.
export function untouchedSpans(before, after, applied) {
  let rest = before;
  const pieces = [];
  for (const a of applied) {
    const i = rest.indexOf(a.find);
    if (i < 0) return null;
    pieces.push(rest.slice(0, i));
    rest = rest.slice(i + a.find.length);
  }
  pieces.push(rest);
  // Each untouched piece must still appear, in order, in the edited document.
  let at = 0;
  for (const p of pieces) {
    if (!p) continue;
    const j = after.indexOf(p, at);
    if (j < 0) return null;
    at = j + p.length;
  }
  return pieces;
}
