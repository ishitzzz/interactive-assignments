import fs from 'node:fs';
import path from 'node:path';
// An image block for a lesson: a real picture of the concept, with the parts the vision model can
// actually see marked and named. The picture comes from the same Wikimedia pipeline that was built
// for reteach cards (lib/pictures.js), which already refuses NC/ND licences, charts for
// non-quantitative concepts, and pictures whose printed words are in the wrong language.
import { findPicture, conceptRecord } from './pictures.js';
import { drawFor } from './draw.js';
import { validateAnnotations, boxFromCorners } from './imgspec.mjs';
import { checkLabels, checkCentre } from './figcheck.mjs';
import { measureLabels } from './labelwidth.mjs';

// The drawing's markup, read back from where the template saved it, so the block carries its own
// picture.
const svgOf = (file) => {
  try {
    return fs.readFileSync(path.join(process.cwd(), 'public', String(file || '').replace(/^\/+/, '')), 'utf8');
  } catch { return ''; }
};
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
// Does the picture show the thing this section is about? The vision call already answers with a
// neutral description; this compares that description to the concept in code, whole words only and
// plural tolerant. A power station labelled "headframe" and "building" under a section about a cell
// passed every geometry check and looked finished, which is exactly the failure this refuses.
const STOP = new Set(['the', 'and', 'with', 'for', 'from', 'into', 'that', 'this', 'how', 'what', 'its', 'their', 'about', 'between', 'when', 'where', 'which']);
export function describesConcept(description, conceptName) {
  const w = (s) => String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter((x) => x.length >= 4 && !STOP.has(x));
  const same = (a, b) => a === b || a === b + 's' || b === a + 's' || a === b + 'es' || b === a + 'es';
  const want = w(conceptName);
  if (!want.length) return true;
  const got = w(description);
  return want.some((x) => got.some((y) => same(x, y)));
}

export async function imageBlockFor(conceptName, language, opts = {}) {
  const rec = await findPicture(conceptName, language, opts.misconception || '', opts.topic || '', opts.en, opts);
  if (!rec || !rec.file) {
    // A structure concept is drawn rather than photographed, and the photo search says so: it
    // records "form decision: schematic concept, drawing path" and returns nothing. The drawing
    // path was never asked, so a cell membrane had no figure at all. Ask it now, and let it say
    // whether it can draw this concept; it returns nothing when it cannot.
    const form = conceptRecord(opts.conceptId || '', conceptName, opts.en || conceptName);
    if (form && form.schematic) {
      const drawn = drawFor(conceptName, opts.parts || []);
      if (drawn && drawn.file) {
        const block = {
          type: 'image',
          title: conceptName + ': ' + String(drawn.says || 'what the picture shows').replace(/^a\s+|^an\s+|^the\s+/i, '').slice(0, 80),
          src: '/' + String(drawn.file).replace(/^\/+/, ''),
          alt: oneSentence(drawn.says || conceptName) || conceptName,
          caption: conceptName,
          drawn: true,
          // The markup is stored with the block, not only the file it was written to: a redeploy
          // wipes the public directory, and a lesson that pointed at a file on that disk lost its
          // picture while the block still claimed to have one.
          svg: svgOf(drawn.file),
          annotations: (drawn.boxes || []).map((b) => ({ label: String(b.label || '').slice(0, 24), note: oneSentence(b.note || ''), box: b.box })),
        };
        const bad = validateAnnotations(block);
        if (bad.length) return { block: null, why: 'the drawing was refused: ' + bad.slice(0, 3).join('; '), picture: drawn.file };
        return { block, why: '', picture: drawn.file, model: 'drawing:' + (drawn.template || '') };
      }
      return { block: null, why: 'this concept needs a drawing and the drawing path could not draw it: ' + conceptName };
    }
    return { block: null, why: 'no picture for ' + conceptName };
  }
  const describes = String(rec.visionReason || rec.describes || '');
  if (!describesConcept(describes, conceptName)) {
    return { block: null, why: 'picture is not about ' + conceptName + ': "' + describes.slice(0, 80) + '"', picture: rec.file };
  }
  const block = {
    type: 'image',
    // The heading names what the picture shows, in the lesson's own words, never a placeholder.
    title: conceptName + ': ' + (describes || 'what the picture shows').replace(/^a\s+|^an\s+|^the\s+/i, '').slice(0, 80),
    src: '/' + String(rec.file).replace(/^\/+/, ''),
    alt: oneSentence(describes || conceptName) || conceptName,
    caption: conceptName,
    annotations: annotationsFrom(rec.marks || rec.parts),
  };
  const problems = validateAnnotations(block);
  if (problems.length) return { block: null, why: problems.slice(0, 3).join('; '), picture: rec.file };
  // The figure gate, before the lesson is served. The labels are measured in the font the page draws
  // them in; when no browser is available the labels are not measured, and that is reported as a
  // warning on the block rather than counted as a pass.
  const widths = await measureLabels((block.annotations || []).map((a) => a.label));
  if (!widths) {
    block.labelFit = 'not measured: no browser was available to measure the labels';
  } else {
    const fit = checkLabels(block, { measure: (t) => widths.get(t) || 0, width: 390 });
    if (fit.length) return { block: null, why: fit.slice(0, 3).join('; '), picture: rec.file };
  }
  const centreProblems = checkCentre(block, { concepts: opts.concepts || [] });
  if (centreProblems.length) return { block: null, why: centreProblems.slice(0, 2).join('; '), picture: rec.file };
  return { block, why: '', picture: rec.file, model: rec.model || '' };
}
