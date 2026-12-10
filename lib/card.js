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

export function cardCSS() {
  const { frame, pill, leader, caption } = SPEC;
  return `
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

// marks: [{part, box:[x0,y0,x1,y1], lx, ly}] normalised. Pill at (lx,ly), leader to box centre.
export function cardHTML({ imgSrc, marks, labels, caption, lang }) {
  const { w: W, h: H } = SPEC.frame;
  const use = marks.slice(0, SPEC.maxCallouts);
  const pad = SPEC.edgePad / W;
  const lines = use.map((m) => {
    const cx = (m.box[0] + m.box[2]) / 2, cy = (m.box[1] + m.box[3]) / 2;
    return `<line x1="${(m.lx * W).toFixed(1)}" y1="${(m.ly * H).toFixed(1)}" x2="${(cx * W).toFixed(1)}" y2="${(cy * H).toFixed(1)}"/>`;
  }).join('');
  const dots = use.map((m) => {
    const cx = (m.box[0] + m.box[2]) / 2, cy = (m.box[1] + m.box[3]) / 2;
    return `<circle cx="${(cx * W).toFixed(1)}" cy="${(cy * H).toFixed(1)}" r="${SPEC.leader.dot}"/>`;
  }).join('');
  const pills = use.map((m) => {
    const lx = Math.max(pad, Math.min(1 - pad, m.lx)), ly = Math.max(pad, Math.min(1 - pad, m.ly));
    return `<b style="left:${(lx * W).toFixed(1)}px;top:${(ly * H).toFixed(1)}px">${labels[m.part] || m.part}</b>`;
  }).join('');
  return `<div class="card"><div class="frame"><img src="${imgSrc}"><svg class="ld" viewBox="0 0 ${W} ${H}">${lines}${dots}</svg>${pills}</div>` +
    (caption ? `<p class="cap">${caption}</p>` : '') + `</div>`;
}
