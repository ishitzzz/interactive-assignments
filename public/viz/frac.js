import { h, gcd, fmt, COL } from './core.js';
export function mount(el, d, ctx) {
  const tr = (k, dflt) => String((ctx && ctx.strings && ctx.strings()[k]) || dflt);

  const mode = ['bar', 'pie'].includes(d.mode) ? d.mode : 'bar';
  const fr = (d.fractions && d.fractions.length ? d.fractions : [[1, 2], [2, 3]]).slice(0, 2).map(([n, dd]) => ({ n: Number(n), d: Math.max(1, Math.min(12, Number(dd))) }));
  const view = h('div', { class: 'vz-fracs' }); const note = h('div', { class: 'vz-note' });
  const pie = (f, c) => { const r = 62, cx = 70, cy = 70; const segs = []; for (let i = 0; i < f.d; i++) { const a0 = i / f.d * 2 * Math.PI - Math.PI / 2, a1 = (i + 1) / f.d * 2 * Math.PI - Math.PI / 2; const x0 = cx + r * Math.cos(a0), y0 = cy + r * Math.sin(a0), x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1); segs.push(h('path', { d: f.d === 1 ? `M ${cx - r} ${cy} a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0` : `M ${cx} ${cy} L ${x0} ${y0} A ${r} ${r} 0 ${1 / f.d > 0.5 ? 1 : 0} 1 ${x1} ${y1} Z`, fill: i < f.n ? c : '#f1f2f8', stroke: '#fff', 'stroke-width': 2.5 })); } return h('svg', { viewBox: '0 0 140 140', class: 'vz-pie' }, segs); };
  const bar = (f, c) => h('div', { class: 'vz-fbar' }, Array.from({ length: f.d }, (_, i) => h('i', { style: `background:${i < f.n ? c : '#f1f2f8'}` })));
  let moved = false;
  const draw = () => {
    view.replaceChildren(...fr.map((f, idx) => {
      f.n = Math.max(0, Math.min(f.n, f.d)); const g = gcd(f.n, f.d) || 1;
      const nI = h('input', { type: 'range', min: 0, max: f.d, value: f.n, oninput: () => { moved = true; f.n = Number(nI.value); draw(); ctx.changed(); } });
      const dI = h('input', { type: 'range', min: 1, max: 12, value: f.d, oninput: () => { moved = true; f.d = Number(dI.value); f.n = Math.min(f.n, f.d); draw(); ctx.changed(); } });
      return h('div', { class: 'vz-fcard' }, h('div', { class: 'vz-frac' }, h('span', {}, f.n), h('hr'), h('span', {}, f.d)), mode === 'pie' ? pie(f, COL[idx]) : bar(f, COL[idx]),
        d.detail === true ? h('div', { class: 'vz-sub' }, `= ${fmt(f.n / f.d, 3)}${g > 1 && f.n > 0 ? `   simplest form ${f.n / g}/${f.d / g}` : ''}`) : null,
        h('label', { class: 'vz-inl' }, tr('viz_parts_shaded', 'Parts shaded '), nI), h('label', { class: 'vz-inl' }, tr('viz_equal_parts', 'Equal parts '), dI));
    }));
    if (!moved && typeof d.note === 'string' && d.note.trim()) { note.textContent = d.note.slice(0, 160); return; }
    if (fr.length === 2) { const a = fr[0].n / fr[0].d, b = fr[1].n / fr[1].d; note.textContent = Math.abs(a - b) < 1e-9 ? `${fr[0].n}/${fr[0].d} and ${fr[1].n}/${fr[1].d} are equal (both ${fmt(a, 3)}).` : `${fr[0].n}/${fr[0].d} ${a > b ? '>' : '<'} ${fr[1].n}/${fr[1].d}  (${fmt(a, 3)} vs ${fmt(b, 3)})`; } else note.textContent = '';
  };
  el.append(h('div', { class: 'vz' }, h('div', { class: 'vz-title' }, d.title || tr('viz_frac_title', 'Fractions')), view, note)); draw();
  return { get: () => fr.map((f) => [f.n, f.d]), set: (s) => { if (Array.isArray(s) && s.length === fr.length) { s.forEach(([n, dd], i) => { fr[i].n = n; fr[i].d = dd; }); draw(); } }, summary: () => ({}) };
}
