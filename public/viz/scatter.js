import { plainText } from '../plain.js';
import { h, fmt, COL } from './core.js';
export function mount(el, d, ctx) {
  const tr = (k, dflt) => String((ctx && ctx.strings && ctx.strings()[k]) || dflt);

  let pts = (d.points || [[1, 2], [2, 4.2], [3, 5.8], [4, 8.1], [5, 9.9], [6, 12.2]]).map(([x, y]) => [Number(x), Number(y)]).slice(0, 40);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const yGround = /\b(height|altitude|elevation|vertical position|position above|displacement)\b/i.test(String(d.ylabel || '')); const x0 = d.xmin ?? Math.floor(Math.min(...xs, 0)), x1 = d.xmax ?? Math.ceil(Math.max(...xs) * 1.2), y0 = d.ymin ?? (yGround ? Math.max(0, Math.floor(Math.min(...ys))) : Math.floor(Math.min(...ys, 0))), y1 = d.ymax ?? Math.ceil(Math.max(...ys) * 1.2);
  const W = 600, H = 360, L = 44, B = 34; const X = (x) => L + (x - x0) / (x1 - x0) * (W - L - 10), Y = (y) => H - B - (y - y0) / (y1 - y0) * (H - B - 10);
  const svg = h('svg', { viewBox: `0 0 ${W} ${H}`, class: 'vz-svg', style: 'touch-action:none' }); const info = h('div', { class: 'vz-info' }); let drag = -1;
  const fit = () => { const n = pts.length; if (n < 2) return null; const mx = pts.reduce((a, p) => a + p[0], 0) / n, my = pts.reduce((a, p) => a + p[1], 0) / n; const sxx = pts.reduce((a, p) => a + (p[0] - mx) ** 2, 0), sxy = pts.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0), syy = pts.reduce((a, p) => a + (p[1] - my) ** 2, 0); if (!sxx) return null; const b = sxy / sxx, a = my - b * mx; return { a, b, r: syy ? sxy / Math.sqrt(sxx * syy) : 0 }; };
  const draw = () => {
    svg.replaceChildren(); const tx = Math.max(1, Math.round((x1 - x0) / 8)), ty = Math.max(1, Math.round((y1 - y0) / 6));
    for (let x = Math.ceil(x0 / tx) * tx; x <= x1; x += tx) { svg.append(h('line', { x1: X(x), y1: 10, x2: X(x), y2: H - B, stroke: '#eceef6' }), h('text', { x: X(x), y: H - B + 16, 'font-size': 11, fill: '#8b92a8', 'text-anchor': 'middle' }, x)); }
    for (let y = Math.ceil(y0 / ty) * ty; y <= y1; y += ty) { svg.append(h('line', { x1: L, y1: Y(y), x2: W - 10, y2: Y(y), stroke: '#eceef6' }), h('text', { x: L - 6, y: Y(y) + 4, 'font-size': 11, fill: '#8b92a8', 'text-anchor': 'end' }, y)); }
    svg.append(h('text', { x: (L + W) / 2, y: H - 4, 'font-size': 12, fill: '#2a2f45', 'text-anchor': 'middle' }, plainText(d.xlabel) || 'x'));
    const f = fit(); if (f) svg.append(h('line', { x1: X(x0), y1: Y(f.a + f.b * x0), x2: X(x1), y2: Y(f.a + f.b * x1), stroke: COL[1], 'stroke-width': 2.5, 'stroke-dasharray': '7 5' }));
    pts.forEach((p, i) => svg.append(h('circle', { cx: X(p[0]), cy: Y(p[1]), r: 7.5, fill: COL[0], 'fill-opacity': .85, stroke: '#fff', 'stroke-width': 2, 'data-i': i, style: 'cursor:grab' })));
    info.replaceChildren(h('div', {}, f ? tr('viz_fit_line', 'Line of best fit: y = {eq}').replace('{eq}', `${fmt(f.a)} ${f.b < 0 ? '-' : '+'} ${fmt(Math.abs(f.b))}x`) : tr('viz_need_points', 'Need at least 2 points')), h('div', {}, f ? tr('viz_correlation', 'Correlation r = {r} (r squared = {r2})').replace('{r}', fmt(f.r, 3)).replace('{r2}', fmt(f.r * f.r, 3)) : ''), h('div', { class: 'vz-sub' }, tr('viz_points_help', '{n} points. Click empty space to add a point, drag to move, double-click a point to remove it.').replace('{n}', pts.length)));
  };
  const pos = (e) => { const r = svg.getBoundingClientRect(); const t = e.touches ? e.touches[0] : e; const sx = (t.clientX - r.left) / r.width * W, sy = (t.clientY - r.top) / r.height * H; return [x0 + (sx - L) / (W - L - 10) * (x1 - x0), y0 + (H - B - sy) / (H - B - 10) * (y1 - y0)]; };
  svg.addEventListener('mousedown', (e) => { const c = e.target.closest('circle[data-i]'); if (c) { drag = Number(c.dataset.i); e.preventDefault(); } else { const [x, y] = pos(e); if (x >= x0 && x <= x1 && y >= y0 && y <= y1 && pts.length < 40) { pts.push([Math.round(x * 10) / 10, Math.round(y * 10) / 10]); draw(); ctx.changed(); } } });
  svg.addEventListener('dblclick', (e) => { const c = e.target.closest('circle[data-i]'); if (c && pts.length > 2) { pts.splice(Number(c.dataset.i), 1); draw(); ctx.changed(); } });
  svg.addEventListener('mousemove', (e) => { if (drag < 0) return; const [x, y] = pos(e); pts[drag] = [Math.max(x0, Math.min(x1, Math.round(x * 10) / 10)), Math.max(y0, Math.min(y1, Math.round(y * 10) / 10))]; draw(); });
  window.addEventListener('mouseup', () => { if (drag >= 0) { drag = -1; ctx.changed(); } });
  el.append(h('div', { class: 'vz' }, h('div', { class: 'vz-title' }, d.title || tr('viz_scatter_title', 'Scatter plot')), svg, info, h('div', { class: 'vz-note' }, d.prompt || tr('viz_scatter_note', 'Move a point far from the line and watch r change.')))); draw();
  return { get: () => pts, set: (s) => { if (Array.isArray(s) && drag < 0) { pts = s; draw(); } }, summary: () => ({}) };
}
