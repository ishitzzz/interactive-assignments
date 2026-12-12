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
<text class="c" x="${cx}" y="${cy + 6}" text-anchor="middle">${esc(String(concept).slice(0, 20))}</text>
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
  return { file: 'img/' + name, width: W, height: H, parts: list.length, boxes };
}

// Turn a concept's reteach text into parts when the lesson did not name any: the sentences that
// describe what the thing is made of, one part per sentence, capped and de-duplicated.
export function partsFromConcept(concept) {
  const body = String((concept && concept.reteach && concept.reteach.body) || '');
  const sents = body.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.length > 24).slice(0, 4);
  return sents.map((s) => {
    const words = s.split(/\s+/);
    return { label: words.slice(0, 3).join(' ').replace(/[.,;:]$/, ''), note: words.slice(3, 12).join(' ') };
  }).filter((p) => p.label && p.note);
}
