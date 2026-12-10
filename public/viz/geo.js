import { h, fmt, COL } from './core.js';
const NS = 'http://www.w3.org/2000/svg';
export function mount(el, d, ctx) {
  const tr = (k, dflt) => String((ctx && ctx.strings && ctx.strings()[k]) || dflt);

  const shape = d.shape === 'circle' ? 'circle' : 'polygon';
  let pts = (d.points && d.points.length >= 2 ? d.points : [{ name: 'A', x: 1, y: 1 }, { name: 'B', x: 7, y: 1 }, { name: 'C', x: 4, y: 6 }]).slice(0, 6).map((p, i) => ({ name: String(p.name || String.fromCharCode(65 + i)).slice(0, 2), x: Number(p.x), y: Number(p.y) }));
  const view = d.view || [-1, 10, -1, 8]; const [x0, x1, y0, y1] = view;
  const show = new Set(d.show || ['sides', 'angles', 'area']);
  const W = 600, H = Math.round(600 * (y1 - y0) / (x1 - x0));
  const X = (x) => (x - x0) / (x1 - x0) * W, Y = (y) => H - (y - y0) / (y1 - y0) * H;
  const svg = h('svg', { viewBox: `0 0 ${W} ${H}`, class: 'vz-svg', style: 'touch-action:none' }); const info = h('div', { class: 'vz-info' }); const note = h('div', { class: 'vz-note' }, d.prompt || tr('viz_geo_note', 'Drag the points.'));
  const ang = (a, b, c) => { const v1 = [a.x - b.x, a.y - b.y], v2 = [c.x - b.x, c.y - b.y]; const cs = (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2) || 1); return Math.acos(Math.max(-1, Math.min(1, cs))) * 180 / Math.PI; };
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  let drag = -1;
  const draw = () => {
    svg.replaceChildren();
    for (let x = Math.ceil(x0); x <= x1; x++) { svg.append(h('line', { x1: X(x), y1: 0, x2: X(x), y2: H, stroke: x === 0 ? '#9aa1b8' : '#eceef6', 'stroke-width': x === 0 ? 1.6 : 1 })); if (x % 2 === 0) svg.append(h('text', { x: X(x), y: H - 4, 'font-size': 11, fill: '#9aa1b8', 'text-anchor': 'middle' }, x)); }
    for (let y = Math.ceil(y0); y <= y1; y++) { svg.append(h('line', { x1: 0, y1: Y(y), x2: W, y2: Y(y), stroke: y === 0 ? '#9aa1b8' : '#eceef6', 'stroke-width': y === 0 ? 1.6 : 1 })); if (y % 2 === 0 && y !== 0) svg.append(h('text', { x: 4, y: Y(y) - 3, 'font-size': 11, fill: '#9aa1b8' }, y)); }
    const lines = [];
    if (shape === 'circle') {
      const c = pts[0], p = pts[1]; const r = dist(c, p);
      svg.append(h('ellipse', { cx: X(c.x), cy: Y(c.y), rx: r / (x1 - x0) * W, ry: r / (y1 - y0) * H, fill: 'rgba(79,70,229,.08)', stroke: COL[0], 'stroke-width': 2.5 }));
      svg.append(h('line', { x1: X(c.x), y1: Y(c.y), x2: X(p.x), y2: Y(p.y), stroke: COL[1], 'stroke-width': 2.5, 'stroke-dasharray': '6 4' }));
      lines.push(`Radius r = ${fmt(r)}`, `Diameter = ${fmt(2 * r)}`, `Circumference 2\u03c0r = ${fmt(2 * Math.PI * r)}`, `Area \u03c0r\u00b2 = ${fmt(Math.PI * r * r)}`);
    } else {
      const n = pts.length; const poly = pts.map((p) => `${X(p.x)},${Y(p.y)}`).join(' ');
      svg.append(h(n > 2 ? 'polygon' : 'polyline', { points: poly, fill: n > 2 ? 'rgba(79,70,229,.10)' : 'none', stroke: COL[0], 'stroke-width': 2.5, 'stroke-linejoin': 'round' }));
      if (show.has('sides')) { pts.forEach((p, i) => { const q = pts[(i + 1) % n]; if (n === 2 && i === 1) return; svg.append(h('text', { x: X((p.x + q.x) / 2), y: Y((p.y + q.y) / 2) - 8, 'font-size': 12.5, 'font-weight': 600, fill: '#2a2f45', 'text-anchor': 'middle' }, fmt(dist(p, q)))); }); }
      if (n > 2) {
        let area = 0; pts.forEach((p, i) => { const q = pts[(i + 1) % n]; area += p.x * q.y - q.x * p.y; }); area = Math.abs(area) / 2;
        const sumAng = pts.map((p, i) => ang(pts[(i + n - 1) % n], p, pts[(i + 1) % n]));
        if (show.has('angles')) pts.forEach((p, i) => svg.append(h('text', { x: X(p.x) + (X(p.x) > W / 2 ? -10 : 10), y: Y(p.y) + (Y(p.y) > H / 2 ? 24 : -14), 'font-size': 12, fill: COL[1], 'font-weight': 700, 'text-anchor': X(p.x) > W / 2 ? 'end' : 'start' }, fmt(sumAng[i], 1) + '\u00b0')));
        if (show.has('angles')) lines.push(`Angles: ${sumAng.map((a) => fmt(a, 1) + '\u00b0').join(' + ')} = ${fmt(sumAng.reduce((a, b) => a + b, 0), 1)}\u00b0`);
        if (show.has('perimeter')) lines.push(`Perimeter = ${fmt(pts.reduce((s, p, i) => s + dist(p, pts[(i + 1) % n]), 0))}`);
        if (show.has('area')) lines.push(`Area = ${fmt(area)}`);
      } else lines.push(`Length = ${fmt(dist(pts[0], pts[1]))}`, `Slope = ${pts[1].x === pts[0].x ? 'undefined' : fmt((pts[1].y - pts[0].y) / (pts[1].x - pts[0].x))}`);
    }
    pts.forEach((p, i) => { svg.append(h('circle', { cx: X(p.x), cy: Y(p.y), r: 11, fill: '#fff', stroke: COL[i % 6], 'stroke-width': 3, style: 'cursor:grab', 'data-i': i })); svg.append(h('text', { x: X(p.x), y: Y(p.y) + 4, 'font-size': 11, 'font-weight': 700, fill: COL[i % 6], 'text-anchor': 'middle', style: 'pointer-events:none' }, p.name)); });
    info.replaceChildren(...lines.map((l) => h('div', {}, l)));
  };
  const pos = (e) => { const r = svg.getBoundingClientRect(); const t = e.touches ? e.touches[0] : e; return [x0 + (t.clientX - r.left) / r.width * (x1 - x0), y0 + (1 - (t.clientY - r.top) / r.height) * (y1 - y0)]; };
  const down = (e) => { const c = e.target.closest && e.target.closest('circle[data-i]'); if (c) { drag = Number(c.dataset.i); e.preventDefault(); } };
  const move = (e) => { if (drag < 0) return; e.preventDefault(); const [x, y] = pos(e); pts[drag].x = Math.max(x0, Math.min(x1, Math.round(x * 2) / 2)); pts[drag].y = Math.max(y0, Math.min(y1, Math.round(y * 2) / 2)); draw(); };
  const up = () => { if (drag >= 0) { drag = -1; ctx.changed(); } };
  svg.addEventListener('mousedown', down); svg.addEventListener('mousemove', move); window.addEventListener('mouseup', up);
  svg.addEventListener('touchstart', down, { passive: false }); svg.addEventListener('touchmove', move, { passive: false }); svg.addEventListener('touchend', up);
  el.append(h('div', { class: 'vz' }, h('div', { class: 'vz-title' }, d.title || tr('viz_geo_title', 'Geometry')), svg, info, note)); draw();
  return { get: () => pts.map((p) => [p.x, p.y]), set: (s) => { if (Array.isArray(s) && s.length === pts.length && drag < 0) { s.forEach(([x, y], i) => { pts[i].x = x; pts[i].y = y; }); draw(); } }, summary: () => ({}) };
}
