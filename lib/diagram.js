// A diagram we draw ourselves, for concepts whose parts are worth naming.
// Nothing is searched and nothing is guessed: the parts come from the concept the lesson is about,
// so a diagram is on topic by construction, it cannot be a power station under a section about cells,
// and it costs no network call. It is a picture of what the concept is made of, drawn as labelled
// regions around the idea, not a photograph and not a claim about what the thing looks like.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const PUB = path.join(process.cwd(), 'public');
const esc = (s) => String(s == null ? '' : s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));

// parts: [{label, note}] in the order the concept teaches them.
export function renderPartsDiagram(concept, parts, opts = {}) {
  const list = (parts || []).filter((p) => p && String(p.label || '').trim()).slice(0, 6);
  const W = 640, H = 400;
  const cx = W / 2, cy = H / 2, rx = 108, ry = 72, R = 40;
  const colours = ['#e8f0fe', '#e6f4ea', '#fef7e0', '#fce8e6', '#f3e8fd', '#e4f7fb'];
  // No numbers and no part names inside the picture: the block puts its own numbered badges on the
  // nodes and the names in the legend under it, so nothing is said twice and nothing overlaps at
  // phone width. What this returns is where each node is, so the badges land exactly on the circles.
  const nodes = list.map((p, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / Math.max(list.length, 1);
    const nx = cx + Math.cos(a) * 205, ny = cy + Math.sin(a) * 128;
    return { p, i, nx, ny, a };
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(concept)} and its parts">
<style>.c{font:700 17px system-ui,sans-serif;fill:#0b2149}</style>
<rect width="${W}" height="${H}" fill="#fff"/>
${nodes.map(({ nx, ny }) => `<line x1="${cx}" y1="${cy}" x2="${nx}" y2="${ny}" stroke="#9aa4b8" stroke-width="2"/>`).join('')}
<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#0b2149" opacity="0.07" stroke="#0b2149" stroke-width="2.5"/>
${centreText(concept, cx, cy)}
${nodes.map(({ i, nx, ny }) => `<circle cx="${nx}" cy="${ny}" r="${R}" fill="${colours[i % colours.length]}" stroke="#0b2149" stroke-width="2.5"/>`).join('')}
</svg>`;
  const name = 'dia-' + crypto.createHash('sha1').update(svg).digest('hex').slice(0, 12) + '.svg';
  const dir = path.join(PUB, 'img');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), svg);
  // Boxes are [x, y, w, h] normalised to the picture, the same space the block uses.
  const boxes = nodes.map(({ p, nx, ny }) => ({
    label: String(p.label || '').slice(0, 24),
    note: String(p.note || '').slice(0, 140),
    box: [(nx - R) / W, (ny - R) / H, (2 * R) / W, (2 * R) / H],
  }));
  // The markup travels with the block. A file on the deploy host's disk does not survive a redeploy:
  // every generated diagram 404'd after a few restarts while the lessons still pointed at it, and a
  // student saw the legend under nothing. An SVG is text, so it is stored in the assignment and drawn
  // inline, and there is no asset to lose.
  return { file: 'img/' + name, width: W, height: H, parts: list.length, boxes, svg };
}

// The parts a picture can label come from the lesson, and from nowhere else.
//
// This used to invent them from the reteach prose: label = the first three words of a sentence, note =
// words four to twelve. That produced a parts map whose legend read "Price elasticity of", "If a
// small", "It is calculated" - the boxes were placed correctly and the words in them were unusable.
// A sentence is not a list of parts, and no amount of wrapping rescues a three-word cut of one. When
// the concept names no parts, there is no picture: the lesson says on the row that no picture was
// drawn, which reads as a miss instead of shipping a diagram that cannot be read.
// A part label is a name, not a sentence stub. "Price elasticity of" and "If a small" are what a
// chopped sentence looks like, and a legend of four stubs teaches nothing while looking finished. A
// label is two to five words that name one component and does not end mid-thought.
const DEAD_END = new Set(['of', 'the', 'a', 'an', 'and', 'or', 'to', 'in', 'on', 'for', 'with', 'by', 'as', 'that', 'which', 'is', 'are', 'was', 'were', 'if', 'when', 'because', 'from', 'at', 'it', 'its', 'their', 'this', 'these']);
// A name does not start a sentence either: "If a small" and "It is calculated" are clauses with the
// first two words cut off, and they read as stubs however they end.
const BAD_START = new Set(['if', 'it', 'they', 'this', 'that', 'these', 'those', 'when', 'because', 'since', 'a', 'an', 'the', 'one', 'you', 'we', 'there', 'here', 'as', 'and', 'but', 'so', 'then', 'also']);
export function labelProblem(label) {
  const words = String(label || '').trim().replace(/\s+/g, ' ').split(' ').filter(Boolean);
  if (!words.length) return 'no label';
  // A single word is allowed when it is a real name ("Nucleus", "Chloroplast"): a cell's parts are named
  // with one word each, and refusing those would cost pictures that are right. A short fragment is not.
  if (words.length < 2 && words[0].length < 4) return 'label "' + words[0] + '" is too short to be a part name';
  if (words.length > 5) return 'label "' + words.join(' ') + '" is longer than five words';
  const last = words[words.length - 1].toLowerCase().replace(/[.,;:]$/, '');
  if (DEAD_END.has(last)) return 'label "' + words.join(' ') + '" ends mid-thought on "' + last + '"';
  // The lowercase-start rule is for clauses ("the part where pollen lands"), not for a part's own name.
  // "stigma", "petal", "xylem" are exactly how a biology teacher names a part, and refusing one of them
  // threw away a whole six-part flower: one bad label refuses the picture, so a false positive here
  // costs the figure entirely. A single word is a name whatever case it is in.
  if (words.length > 1 && /^[a-z]/.test(words[0])) return 'label "' + words.join(' ') + '" starts mid-sentence';
  if (BAD_START.has(words[0].toLowerCase())) return 'label "' + words.join(' ') + '" starts with "' + words[0] + '", which begins a sentence rather than naming a part';
  return '';
}

export function partsFromConcept(concept) {
  const named = Array.isArray(concept && concept.parts) ? concept.parts : [];
  const parts = named
    .map((p) => ({
      label: String((p && p.label) || '').trim().replace(/\s+/g, ' ').slice(0, 40),
      note: String((p && p.note) || '').trim().replace(/\s+/g, ' ').slice(0, 140),
    }))
    .filter((p) => p.label && p.note);
  // One bad label means the picture is refused, not shipped with a stub in the legend.
  for (const p of parts) {
    const why = labelProblem(p.label);
    if (why) { console.warn('[diagram] part refused:', why); return []; }
  }
  return parts;
}

// A centre label is the concept's own name, so it is never cut: it wraps at word boundaries onto
// as many lines as it needs, and the type shrinks a step when it has to. A label that stops
// mid-thought ("Price elasticity of") is the same fault as a placeholder heading.
const centreLines = (text, max = 18) => {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  for (const w of words) {
    const last = lines.length - 1;
    if (last >= 0 && (lines[last] + ' ' + w).length <= max) lines[last] += ' ' + w;
    else lines.push(w);
  }
  return lines.length ? lines.slice(0, 3) : [''];
};
const centreText = (text, cx, cy) => {
  const lines = centreLines(text);
  const fs = lines.length >= 3 ? 13 : lines.length === 2 ? 15 : 17;
  const y0 = cy + 6 - ((lines.length - 1) * fs * 1.2) / 2;
  const spans = lines.map((ln, i) => `<tspan x="${cx}" y="${(y0 + i * fs * 1.2).toFixed(1)}">${esc(ln)}</tspan>`).join('');
  return `<text x="${cx}" y="${(y0).toFixed(1)}" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="700" font-size="${fs}" fill="#0b2149">${spans}</text>`;
};

// Every view that serves a lesson block fills the markup in from the block's own boxes. The picture
// is text stored on the block, so no view may hand the browser a file path: a lesson written before
// the markup was stored still carries its boxes, and this turns them back into a drawing.
export const withInlineSvg = (b) => (b && b.type === 'image' && !b.svg && Array.isArray(b.annotations) && b.annotations.length
  ? { ...b, svg: partsMapSvgFromBoxes(b.caption || b.title || '', b.annotations) }
  : b);

// Rebuild the parts-map picture from what the block already carries: the caption and the normalised
// boxes of each part. Used for lessons written before the markup was stored, so a live lesson draws
// again without being rebuilt.
export function partsMapSvgFromBoxes(caption, boxes) {
  const W = 640, H = 400;
  const cx = W / 2, cy = H / 2, rx = 108, ry = 72;
  const list = (boxes || []).map((b) => (b && Array.isArray(b.box) ? b.box.map(Number) : null)).filter((b) => b && b.length === 4);
  if (!list.length) return '';
  const colours = ['#e8f0fe', '#e6f4ea', '#fef7e0', '#fce8e6', '#f3e8fd', '#e4f7fb'];
  const nodes = list.map((b, i) => ({ x: (b[0] + b[2] / 2) * W, y: (b[1] + b[3] / 2) * H, r: (b[2] * W) / 2, i }));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(caption)} and its parts">
<style>.c{font:700 17px system-ui,sans-serif;fill:#0b2149}</style>
<rect width="${W}" height="${H}" fill="#fff"/>
${nodes.map((n) => `<line x1="${cx}" y1="${cy}" x2="${n.x}" y2="${n.y}" stroke="#9aa4b8" stroke-width="2"/>`).join('')}
<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#0b2149" opacity="0.07" stroke="#0b2149" stroke-width="2.5"/>
${centreText(caption, cx, cy)}
${nodes.map((n) => `<circle cx="${n.x}" cy="${n.y}" r="${n.r || 40}" fill="${colours[n.i % colours.length]}" stroke="#0b2149" stroke-width="2.5"/>`).join('')}
</svg>`;
  return svg;
}
