// THE card spec. Every picture card renders through here. No per-card tuning.
// Frame 312x220 at a 390 viewport (aspect 1.414, radius 10). Pill: #0c1a2c, white
// 600 11px/1, pad 3x6, radius 999, 1px white border. Leader 1.2px, dot r3 white ring.
// Max 3 callouts, lesson language, pill >=6px inside the frame, leader ends on the
// named part, pill never covers its own target. Caption 12px/1.35 under the frame.
export const SPEC = {
  frame: { w: 312, h: 220, radius: 10 },
  pill: { bg: '#0c1a2c', fg: '#fff', font: '600 11px/1', pad: '3px 6px', radius: 999, border: '1px solid rgba(255,255,255,.9)' },
  leader: { color: '#0c1a2c', width: 1.2, dot: 3, dotRing: 1.2 },
  maxCallouts: 3,
  edgePad: 6,
  caption: { font: '400 12px/1.35', color: '#111' },
};

const CREDIT_CSS = '.crd{display:block;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:9px;line-height:1.2;color:#8b93a1;text-decoration:none;padding:2px 6px 0;text-align:right}';

export function cardCSS() {
  const { frame, pill, leader, caption } = SPEC;
  return `${CREDIT_CSS}
.card{width:${frame.w}px;margin:0 0 16px}
.frame{position:relative;width:${frame.w}px;height:${frame.h}px;border-radius:${frame.radius}px;overflow:hidden;background:#dbeafe}
.frame img{width:100%;height:100%;display:block}
svg.ld{position:absolute;inset:0;width:100%;height:100%}
svg.ld line{stroke:${leader.color};stroke-width:${leader.width};stroke-linecap:round}
svg.ld circle{fill:${leader.color};stroke:#fff;stroke-width:${leader.dotRing}}
.frame b{position:absolute;transform:translate(-50%,-50%);background:${pill.bg};color:${pill.fg};
 font:${pill.font} system-ui,'Noto Sans Devanagari',sans-serif;padding:${pill.pad};border-radius:${pill.radius}px;
 white-space:nowrap;border:${pill.border};box-shadow:0 1px 3px rgba(0,0,0,.3)}
.cap{margin:6px 0 0;font:${caption.font} system-ui,'Noto Sans Devanagari',sans-serif;color:${caption.color}}`;
}

// Crop derived from the marks, never guessed: the union of the mark boxes plus a
// margin, grown to the frame aspect. A guessed crop leaks label text.
export function cropFor(marks, aspect = 1.414, pad = 0.06) {
  // Least cropping that satisfies the constraints: the largest aspect-correct
  // window that contains every mark box plus padding. The full frame when the
  // source already matches the aspect. Crop tighter only when a word or a line
  // actually forces it - tight-to-marks zooms in until the picture stops reading.
  if (!marks || !marks.length) return { x0: 0, y0: 0, w: 1, h: 1 };
  const x0 = Math.min(...marks.map((m) => m.box[0])) - pad;
  const x1 = Math.max(...marks.map((m) => m.box[2])) + pad;
  const y0 = Math.min(...marks.map((m) => m.box[1])) - pad;
  const y1 = Math.max(...marks.map((m) => m.box[3])) + pad;
  const needW = x1 - x0, needH = y1 - y0;
  let w, h;
  if (needW / needH > aspect) { w = needW; h = w / aspect; } else { h = needH; w = h * aspect; }
  // grow outward to the largest window the source allows, centred on the marks
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const maxW = Math.min(1, aspect), maxH = Math.min(1, 1 / aspect);
  w = Math.min(maxW, Math.max(w, needW)); h = w / aspect;
  if (h > 1) { h = 1; w = h * aspect; }
  const wx = Math.max(0, Math.min(1 - w, cx - w / 2)), wy = Math.max(0, Math.min(1 - h, cy - h / 2));
  return { x0: wx, y0: wy, w, h };
}

// marks: [{part, box:[x0,y0,x1,y1], lx, ly}] normalised. Pill at (lx,ly), leader to box centre.
export function cardHTML({ imgSrc, marks, labels, caption, lang, crop, srcAspect, creditSite, creditHref }) {
  // Visible credit is the site name only: one line, tiny, low contrast, tappable.
  // The artist, exact licence and file page stay on the asset record.
  const credit = creditSite
    ? `<a class="crd" href="${creditHref || '#'}" target="_blank" rel="noopener">${creditSite}</a>`
    : '';
  const { w: W, h: H } = SPEC.frame;
  const c = crop || { x0: 0, y0: 0, w: 1, h: 1 };
  const sa = srcAspect || 1.414;
  // the frame shows the crop window; the source image is scaled and offset under it
  // A portrait source is letterboxed, never cropped: a padded diagram reads fine,
  // a cropped one loses its labels. Landscape still crops.
  const portrait = sa < 1;
  const fitH = portrait ? H : H / c.h;
  const fitW = portrait ? H * sa : W / c.w;
  const imgW = fitW, imgH = fitH;
  const cssImg = portrait
    ? `position:absolute;left:${((W - fitW) / 2).toFixed(1)}px;top:0px;width:${fitW.toFixed(1)}px;height:${fitH.toFixed(1)}px`
    : `position:absolute;left:${(-c.x0 * imgW).toFixed(1)}px;top:${(-c.y0 * (H / c.h)).toFixed(1)}px;width:${imgW.toFixed(1)}px;height:${(H / c.h).toFixed(1)}px`;
  const padX = portrait ? ((W - fitW) / 2) / W : 0;
  const scaleX = portrait ? (H * sa) / W : 1 / c.w;
  const toCrop = (m) => (portrait
    ? { ...m, box: [padX + m.box[0] * scaleX, m.box[1], padX + m.box[2] * scaleX, m.box[3]] }
    : { ...m, box: [(m.box[0] - c.x0) / c.w, (m.box[1] - c.y0) / c.h, (m.box[2] - c.x0) / c.w, (m.box[3] - c.y0) / c.h] });
  const use = marks.slice(0, SPEC.maxCallouts).map(toCrop);
  const pad = SPEC.edgePad / W;
  const lines = use.map((m) => {
    const cx = (m.box[0] + m.box[2]) / 2, cy = (m.box[1] + m.box[3]) / 2;
    const p = m._pill || { lx: m.lx, ly: m.ly };
    return `<line x1="${(p.lx * W).toFixed(1)}" y1="${(p.ly * H).toFixed(1)}" x2="${(cx * W).toFixed(1)}" y2="${(cy * H).toFixed(1)}"/>`;
  }).join('');
  const dots = use.map((m) => {
    const cx = (m.box[0] + m.box[2]) / 2, cy = (m.box[1] + m.box[3]) / 2;
    return `<circle cx="${(cx * W).toFixed(1)}" cy="${(cy * H).toFixed(1)}" r="${SPEC.leader.dot}"/>`;
  }).join('');
  // Pill placement rule: no pill may overlap another pill or another pill's leader.
  // Estimate the pill box from its text, then push a colliding pill to the other
  // side of its own box until it clears.
  const pillW = (t) => 12 + String(t).length * 6.4, pillH = 19;
  const placed = [];
  const labelsFor = use.map((m) => String(labels[m.part] || m.part));
  use.forEach((m, i) => {
    const w = pillW(labelsFor[i]);
    const cx = (m.box[0] + m.box[2]) / 2, cy = (m.box[1] + m.box[3]) / 2;
    const cands = [m.ly, m.box[3] + 0.1, m.box[1] - 0.1, m.ly - 0.16, m.ly + 0.16];
    let lx = Math.max(pad + w / 2 / W, Math.min(1 - pad - w / 2 / W, m.lx));
    let ly = m.ly, chosen = null;
    for (const cy2 of cands) {
      const ly2 = Math.max(pad, Math.min(1 - pad, cy2));
      const rect = { x0: lx * W - w / 2, x1: lx * W + w / 2, y0: ly2 * H - pillH / 2, y1: ly2 * H + pillH / 2 };
      const hitsPill = placed.some((p) => !(rect.x1 < p.x0 || rect.x0 > p.x1 || rect.y1 < p.y0 || rect.y0 > p.y1));
      // does it sit on top of the leader of another mark?
      const hitsLeader = use.some((o, j) => j !== i && (() => {
        const ocx = (o.box[0] + o.box[2]) / 2, ocy = (o.box[1] + o.box[3]) / 2;
        const ax = lx, ay = ly2, bx = ocx, by = ocy;
        for (let t = 0.15; t <= 0.85; t += 0.05) {
          const px = ax + (bx - ax) * t, py = ay + (by - ay) * t;
          if (px * W >= rect.x0 && px * W <= rect.x1 && py * H >= rect.y0 && py * H <= rect.y1) return true;
        }
        return false;
      })());
      if (!hitsPill && !hitsLeader) { chosen = ly2; break; }
    }
    const fy = chosen === null ? ly : chosen;
    placed.push({ x0: lx * W - w / 2, x1: lx * W + w / 2, y0: fy * H - pillH / 2, y1: fy * H + pillH / 2 });
    use[i]._pill = { lx, ly: fy };
  });
  const overlaps = placed.reduce((n, r, i) => n + placed.slice(i + 1).filter((q) => !(r.x1 < q.x0 || r.x0 > q.x1 || r.y1 < q.y0 || r.y0 > q.y1)).length, 0);
  const pills = use.map((m, i) => `<b style="left:${(m._pill.lx * W).toFixed(1)}px;top:${(m._pill.ly * H).toFixed(1)}px">${labelsFor[i]}</b>`).join('');
  return `<div class="card"><div class="frame"><img src="${imgSrc}" style="${cssImg}"><svg class="ld" viewBox="0 0 ${W} ${H}">${lines}${dots}</svg>${pills}</div>` +
    (caption ? `<p class="cap">${caption}</p>` : '') + credit + `</div>`;
}
