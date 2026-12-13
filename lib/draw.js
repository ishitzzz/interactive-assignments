// Real drawings, one template per shape of thing, so a student sees what the thing looks like rather
// than a mind map of its parts. The template owns the geometry and the badges come from it, so a badge
// cannot drift onto the wrong part. Three templates cover most lessons: a cell, a circuit loop, a plot.
// A concept that fits none of them falls back to the parts map, labelled as a parts map.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const PUB = path.join(process.cwd(), 'public');
const W = 640, H = 400;
const esc = (s) => String(s == null ? '' : s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const box = (x, y, w, h) => [x / W, y / H, w / W, h / H];
// Where a badge sits, in picture pixels: beside a symbol rather than on top of it.
const pin = (x, y) => [x / W, y / H];
// The template owns the part NAME (it knows what it drew) and takes only the lesson's wording for the
// note when the concept mentions that part. A concept sentence is a sentence, not a label: "The
// nucleus holds" is not a part name, and a legend of sentence fragments is worse than no legend.
// Returns null when the concept says nothing about this part. It used to return the template's own
// label and note anyway, so a cell drawn for a concept that never mentioned a chloroplast still
// carried a badge saying "chloroplast - where photosynthesis happens". A missing part is honest; a
// confident badge for a part the lesson is not about is not.
const pick = (parts, re, label, note) => {
  const hit = (parts || []).find((p) => re.test(norm(p.label)) || re.test(norm(p.note)));
  if (!hit) return null;
  const said = String(hit.note || '').trim();
  const isSentence = said && said.length > 18 && /^[A-Z]/.test(said) && /[.!?]$/.test(said);
  return { label, note: isSentence ? said.slice(0, 140) : note };
};
const norm = (s) => String(s || '').toLowerCase();

function save(svg) {
  const name = 'drw-' + crypto.createHash('sha1').update(svg).digest('hex').slice(0, 12) + '.svg';
  const dir = path.join(PUB, 'img');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), svg);
  return 'img/' + name;
}

// Which template fits this concept, from its name. Nothing clever: the words a lesson uses.
export function templateFor(name) {
  const n = norm(name);
  if (/\bcell\b|organelle|nucleus|chloroplast|mitochondri/.test(n)) return 'cell';
  // A plot concept very often names the two things it plots ("current against voltage"), and those
  // are circuit words. The graph signal is checked first so the lesson gets the graph it is about
  // instead of a drawing of a circuit loop.
  if (/\bgraph\b|\bplot\b|\bcurve\b|\bslope\b|\bagainst\b|\bversus\b|\bvs\b|proportional|\bfunction\b|\brate\b/.test(n)) return 'plot';
  if (/circuit|resistor|battery|current|voltage|ohm|series|parallel/.test(n)) return 'circuit';
  return null;
}

// ---- the cell: a wall, a membrane, a vacuole, a nucleus, chloroplasts --------------------------
function cellSvg(parts) {
  const nucleus = pick(parts, /nucle|dna/, 'nucleus', 'Controls the cell and holds the DNA.');
  const chloro = pick(parts, /chloro|photosynth/, 'chloroplast', 'Where photosynthesis happens.');
  const vacuole = pick(parts, /vacu|water/, 'vacuole', 'Stores water and keeps the cell firm.');
  const wall = pick(parts, /wall|stiff/, 'cell wall', 'A stiff outer layer that gives the cell its shape.');
  const membrane = pick(parts, /membrane/, 'membrane', 'Controls what goes in and out of the cell.');
  const cyto = pick(parts, /cytoplasm|jelly/, 'cytoplasm', 'The jelly the other parts sit in.');
  // A cell drawing needs the concept to name at least two of its parts. With fewer, the picture is
  // the template's own idea of a cell rather than this lesson's, so it draws nothing and says why.
  const matched = [nucleus, chloro, vacuole, wall, membrane, cyto].filter(Boolean);
  if (matched.length < 2) return null;
  // Positions are the ones actually drawn below. Every badge is a small box centred on the shape it
  // names: a badge placed by slot rather than by shape ended up inside the vacuole while its legend
  // said chloroplast. Where a part appears several times, only the first is numbered.
  const vac = { cx: 244, cy: 190, rx: 108, ry: 76 };
  const nuc = { cx: 470, cy: 140, r: 50 };
  const chl = [{ cx: 148, cy: 96 }, { cx: 214, cy: 318 }, { cx: 512, cy: 296 }];
  const cyt = { cx: 350, cy: 312 };
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="A drawing of a plant cell with its parts">
<rect width="${W}" height="${H}" fill="#fff"/>
<rect x="60" y="46" width="520" height="308" rx="34" fill="#dfeccb" stroke="#4d6b2f" stroke-width="9"/>
<rect x="76" y="62" width="488" height="276" rx="26" fill="#eef7e2" stroke="#7a9a54" stroke-width="3"/>
<ellipse cx="${vac.cx}" cy="${vac.cy}" rx="${vac.rx}" ry="${vac.ry}" fill="#cfe6f7" stroke="#3b7ea8" stroke-width="3"/>
<circle cx="${nuc.cx}" cy="${nuc.cy}" r="${nuc.r}" fill="#f0d9ef" stroke="#8b4d88" stroke-width="3"/>
<circle cx="${nuc.cx}" cy="${nuc.cy}" r="18" fill="#d9a8d6"/>
<g fill="#5aa469" stroke="#2f6b3c" stroke-width="2.5">
${chl.map((c, i) => `<ellipse cx="${c.cx}" cy="${c.cy}" rx="32" ry="17" transform="rotate(${i === 0 ? -24 : i === 1 ? 18 : -12} ${c.cx} ${c.cy})"/>`).join('')}
</g>
</svg>`;
  const at = (cx, cy, w, h) => box(cx - w / 2, cy - h / 2, w, h);
  return {
    file: save(svg),
    says: 'A plant cell with its wall, membrane, nucleus, vacuole and chloroplasts.',
    // Only the parts this concept actually named get a badge. The others are still drawn as shapes,
    // because they are visibly there, but nothing claims they are what the lesson is about.
    boxes: [
      wall && { label: wall.label, note: wall.note, box: at(66, 200, 30, 96) },
      membrane && { label: membrane.label, note: membrane.note, box: at(558, 200, 26, 96) },
      vacuole && { label: vacuole.label, note: vacuole.note, box: at(vac.cx, vac.cy, 150, 110) },
      nucleus && { label: nucleus.label, note: nucleus.note, box: at(nuc.cx, nuc.cy, 100, 100) },
      chloro && { label: chloro.label, note: chloro.note, box: at(chl[0].cx, chl[0].cy, 60, 36) },
      cyto && { label: cyto.label, note: cyto.note, box: at(cyt.cx, cyt.cy, 56, 40) },
    ].filter(Boolean),
  };
}

// ---- the circuit: a loop with the four things a loop has in it -------------------------------
// Each component is drawn as its own symbol inside a gap in the wire: a battery is a long and a
// short plate, a resistor a small rectangle, a bulb a circle with a cross, a switch a hinged line.
// A badge sits beside its symbol rather than on it, because a 44px badge centred on a 49px-wide
// resistor hides the resistor and leaves a confident label on a plain line.
function circuitSvg(parts) {
  const battery = pick(parts, /batter|source|emf|cell/, 'battery', 'Pushes charge around the circuit.');
  const resistor = pick(parts, /resist|ohm/, 'resistor', 'Slows the current down and turns energy into heat.');
  const bulb = pick(parts, /bulb|lamp|light/, 'bulb', 'Lights up as current passes through it.');
  const wire = pick(parts, /wire|loop|conductor|cable/, 'wire', 'Carries the current around the loop.');
  const sw = pick(parts, /switch/, 'switch', 'Opens or closes the path so current can flow.');
  const S = '#2b2f3a';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="A circuit loop with a battery, a resistor, a bulb and a switch">
<rect width="${W}" height="${H}" fill="#fff"/>
<g stroke="${S}" stroke-width="6" fill="none" stroke-linecap="round">
<path d="M140 120 H256"/><path d="M352 120 H500"/>
<path d="M500 120 V180"/><path d="M500 240 V300"/>
<path d="M500 300 H360"/><path d="M280 300 H140"/>
<path d="M140 300 V200"/><path d="M140 180 V120"/>
</g>
<g stroke="${S}" stroke-width="6" fill="none">
<rect x="256" y="102" width="96" height="36" rx="3" fill="#f5e6c8"/>
<circle cx="500" cy="210" r="30" fill="#fdf3c9"/>
<path d="M482 192 L518 228 M518 192 L482 228"/>
<line x1="110" y1="180" x2="170" y2="180" stroke-width="7"/>
<line x1="124" y1="200" x2="156" y2="200" stroke-width="7"/>
<circle cx="280" cy="300" r="6" fill="${S}"/><circle cx="360" cy="300" r="6" fill="${S}"/>
<line x1="280" y1="300" x2="346" y2="270" stroke-width="6"/>
</g>
</svg>`;
  return {
    file: save(svg),
    says: 'A circuit loop with a battery, a resistor, a bulb, a switch and the wire between them.',
    boxes: [
      { label: battery.label, note: battery.note, box: box(110, 172, 60, 34), badge: pin(82, 190) },
      { label: resistor.label, note: resistor.note, box: box(254, 100, 100, 40), badge: pin(304, 68) },
      { label: bulb.label, note: bulb.note, box: box(468, 178, 64, 64), badge: pin(568, 210) },
      { label: wire.label, note: wire.note, box: box(168, 292, 96, 16), badge: pin(216, 330) },
      // The switch is drawn, so it gets a row: a symbol on the picture that the legend does not name
      // is the same fault as a badge on a part that is not there.
      { label: sw.label, note: sw.note, box: box(268, 262, 104, 48), badge: pin(304, 234) },
    ],
  };
}

// ---- the plot: axes and a curve --------------------------------------------------------------
function plotSvg(parts) {
  const axes = pick(parts, /axis|axes/, 'axes', 'One quantity on each axis.');
  const curve = pick(parts, /curve|line|slope|rate/, 'line', 'How one quantity changes with the other.');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="A drawing of a graph with a straight line">
<rect width="${W}" height="${H}" fill="#fff"/>
<line x1="90" y1="330" x2="580" y2="330" stroke="#2b2f3a" stroke-width="3"/>
<line x1="90" y1="330" x2="90" y2="60" stroke="#2b2f3a" stroke-width="3"/>
<g stroke="#cfd6e4" stroke-width="1"><line x1="90" y1="250" x2="580" y2="250"/><line x1="90" y1="170" x2="580" y2="170"/><line x1="90" y1="90" x2="580" y2="90"/><line x1="212" y1="60" x2="212" y2="330"/><line x1="334" y1="60" x2="334" y2="330"/><line x1="456" y1="60" x2="456" y2="330"/></g>
<line x1="110" y1="300" x2="560" y2="96" stroke="#c2410c" stroke-width="4"/>
<circle cx="334" cy="199" r="7" fill="#c2410c"/>
</svg>`;
  return {
    file: save(svg),
    says: 'A graph with one quantity on each axis and a straight line showing how they change together.',
    boxes: [
      { label: axes.label, note: axes.note, box: box(74, 150, 30, 180), badge: pin(66, 130) },
      { label: curve.label, note: curve.note, box: box(300, 160, 120, 70), badge: pin(360, 248) },
    ],
  };
}

const TEMPLATES = { cell: cellSvg, circuit: circuitSvg, plot: plotSvg };

// Draw the concept with the template that fits it. Returns null when none fits.
export function drawFor(conceptName, parts) {
  const t = templateFor(conceptName);
  if (!t) return null;
  const out = TEMPLATES[t](parts);
  // A template that cannot match this concept's own parts draws nothing, and the caller leaves the
  // figure out rather than shipping a drawing of some other lesson's idea.
  if (!out) return null;
  return { ...out, template: t };
}
