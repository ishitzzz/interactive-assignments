// An image block with numbered annotations: geometry checks and the block builder.
// Boxes are [x, y, w, h] normalised to the picture, so one block renders the same at 390px and 1200px.
// Taken from the research lane's imgspec.mjs; the renderer lives in public/imgblock.js because a
// <script> inserted with innerHTML does not run.
export const IMAGE_BLOCK = { type: 'image', src: '', alt: '', caption: '', annotations: [] };

export function validateAnnotations(block) {
  const problems = [];
  if (!block || block.type !== 'image') problems.push('not an image block');
  if (!block.src) problems.push('no src');
  if (!block.alt || String(block.alt).trim().length < 8) problems.push('alt text is missing or too short to be useful');
  const list = block.annotations || [];
  if (!list.length) problems.push('an image block with no annotations is just a picture');
  if (list.length > 8) problems.push('too many annotations (' + list.length + '): the legend stops being scannable');
  const seen = new Set();
  list.forEach((a, i) => {
    const name = String(a.label || '').trim().toLowerCase();
    if (!name) problems.push('annotation ' + (i + 1) + ' has no label');
    if (seen.has(name)) problems.push('two annotations are both called "' + name + '"');
    seen.add(name);
    const b = a.box;
    if (!Array.isArray(b) || b.length !== 4 || b.some((v) => !isFinite(Number(v)))) { problems.push('annotation "' + name + '" has no usable box'); return; }
    const [x, y, w, h] = b.map(Number);
    if (w <= 0 || h <= 0) problems.push('annotation "' + name + '" has an empty box');
    if (x < -0.01 || y < -0.01 || x + w > 1.01 || y + h > 1.01) problems.push('annotation "' + name + '" reaches outside the picture');
    if (w * h > 0.9) problems.push('annotation "' + name + '" covers almost the whole picture');
    if (w < 0.02 || h < 0.02) problems.push('annotation "' + name + '" is smaller than 2% of the picture, which is not tappable on a phone');
    // Optional badge point: a drawn template pins its number beside the symbol so the number does not
    // cover the thing it names.
    if (a.badge != null) {
      const q = a.badge;
      if (!Array.isArray(q) || q.length !== 2 || q.some((v) => !isFinite(Number(v)))) problems.push('annotation "' + name + '" has an unusable badge point');
      else if (q.map(Number).some((v) => v < 0 || v > 1)) problems.push('annotation "' + name + '" pins its badge outside the picture');
    }
  });
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i].box, b = list[j].box;
    if (!a || !b || a.length !== 4 || b.length !== 4) continue;
    const ix = Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]));
    const iy = Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]));
    const inter = ix * iy, small = Math.min(a[2] * a[3], b[2] * b[3]);
    const contains = (p, q) => p[0] <= q[0] + 1e-9 && p[1] <= q[1] + 1e-9 && p[0] + p[2] >= q[0] + q[2] - 1e-9 && p[1] + p[3] >= q[1] + q[3] - 1e-9;
    const big = (q) => q[2] * q[3] > 0.15;
    const nested = (contains(a, b) && big(a)) || (contains(b, a) && big(b));
    if (small > 0 && inter / small > 0.6 && !nested) problems.push('annotations "' + list[i].label + '" and "' + list[j].label + '" sit on top of each other');
  }
  return problems;
}

// [x0,y0,x1,y1] from the vision model to [x,y,w,h] for the block, clamped to the picture.
export const boxFromCorners = (c) => {
  const [x0, y0, x1, y1] = (c || []).map(Number);
  if (![x0, y0, x1, y1].every((v) => isFinite(v))) return null;
  const x = Math.min(x0, x1), y = Math.min(y0, y1);
  const w = Math.abs(x1 - x0), h = Math.abs(y1 - y0);
  return [Math.max(0, x), Math.max(0, y), Math.min(1 - Math.max(0, x), w), Math.min(1 - Math.max(0, y), h)];
};
