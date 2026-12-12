// An image block for a lesson: a real picture of the concept, with the parts the vision model can
// actually see marked and named. The picture comes from the same Wikimedia pipeline that was built
// for reteach cards (lib/pictures.js), which already refuses NC/ND licences, charts for
// non-quantitative concepts, and pictures whose printed words are in the wrong language.
import { findPicture } from './pictures.js';
import { validateAnnotations, boxFromCorners } from './imgspec.mjs';

const oneSentence = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 140);

// parts from the vision call -> annotations, dropping anything the geometry checks would refuse.
export function annotationsFrom(parts) {
  const out = [];
  for (const p of parts || []) {
    const label = String(p && (p.part || p.label) || '').replace(/[.:;]+$/, '').trim();
    const box = boxFromCorners(p && p.box);
    if (!label || !box) continue;
    if (out.some((a) => a.label.toLowerCase() === label.toLowerCase())) continue;
    out.push({ label: label.slice(0, 24), box, note: oneSentence(p.on || p.note || '') });
    if (out.length >= 6) break;
  }
  return out;
}

// Returns { block, why } or { block: null, why }. A block is only returned when it passes the
// geometry checks; a picture with no usable parts comes back as null with the reason, so the caller
// can leave the lesson alone rather than ship a picture pretending to be annotated.
export async function imageBlockFor(conceptName, language, opts = {}) {
  const rec = await findPicture(conceptName, language, opts.misconception || '', opts.topic || '', opts.en, opts);
  if (!rec || !rec.file) return { block: null, why: 'no picture for ' + conceptName };
  const block = {
    type: 'image',
    src: '/' + String(rec.file).replace(/^\/+/, ''),
    alt: oneSentence(rec.visionReason || rec.describes || conceptName) || conceptName,
    caption: conceptName,
    annotations: annotationsFrom(rec.marks || rec.parts),
  };
  const problems = validateAnnotations(block);
  if (problems.length) return { block: null, why: problems.slice(0, 3).join('; '), picture: rec.file };
  return { block, why: '', picture: rec.file, model: rec.model || '' };
}
