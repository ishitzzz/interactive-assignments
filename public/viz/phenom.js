const NS = 'http://www.w3.org/2000/svg';
const el = (n, a) => { const e = document.createElementNS(NS, n); for (const [k, v] of Object.entries(a || {})) e.setAttribute(k, v); return e; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function mount(host, data, ctx) {
  const W = 320, H = 210, pad = 8;
  const items = Array.isArray(data.items) ? data.items : [];
  const svg = el('svg', { width: '100%', height: 'auto', role: 'img', 'aria-label': data.caption || data.title || 'diagram' });
  const g = el('g', {});
  svg.append(g);
  const wrap = document.createElement('div');
  wrap.className = 'vz';
  wrap.append(svg);
  const ctl = data.control && typeof data.control === 'object' ? data.control : null;
  const targets = ctl ? (Array.isArray(ctl.targets) ? ctl.targets : (ctl.target !== undefined ? [{ i: ctl.target, prop: 'size', low: ctl.low ?? ctl.from ?? 0, high: ctl.high ?? ctl.to ?? 1 }] : [])) : [];
  let range = null, out = null;
  if (ctl) {
    const row = document.createElement('div');
    row.className = 'vz-ctl';
    const lab = document.createElement('label');
    lab.textContent = String(ctl.label || '');
    range = document.createElement('input');
    range.type = 'range';
    range.min = String(Number(ctl.min)); range.max = String(Number(ctl.max)); range.step = String(Number(ctl.step) || 1);
    range.value = String(Number(ctl.value ?? ctl.min));
    out = document.createElement('output');
    row.append(lab, range, out);
    wrap.append(row);
    range.addEventListener('input', () => { draw(); ctx.changed && ctx.changed(); });
  }
  const px = (f) => pad + clamp(Number(f) || 0, 0, 1) * (W - 2 * pad);
  const py = (f) => pad + clamp(Number(f) || 0, 0, 1) * (H - 2 * pad);
  const k = () => { if (!ctl || !range) return 1; const lo = Number(ctl.min), hi = Number(ctl.max); return clamp((Number(range.value) - lo) / Math.max(1e-6, hi - lo), 0, 1); };
  const at = (t, kk) => Number(t.low ?? 0) + kk * (Number(t.high ?? 1) - Number(t.low ?? 0));
  function draw() {
    g.replaceChildren();
    const kk = k();
    if (ctl && out) out.textContent = String(range.value) + (ctl.unit ? ' ' + ctl.unit : '');
    let maxY = 0;
    const lab = items.map((it) => {
      if (String(it.s) !== 'label') return null;
      const str = String(it.t || '');
      const usable = W - 2 * pad - 4;
      let fs = 11;
      const wide = (tx, f) => tx.length * f * 0.58;
      while (fs > 8 && wide(str, fs) > usable) fs -= 0.5;
      const parts = wide(str, fs) > usable ? str.split(' ') : [str];
      const lines = []; let cur = '';
      for (const wd of parts) { const nx = cur ? cur + ' ' + wd : wd; if (wide(nx, fs) > usable && cur) { lines.push(cur); cur = wd; } else cur = nx; }
      if (cur) lines.push(cur);
      const w0 = Math.max(...lines.map((l) => wide(l, fs)));
      return { lines, fs, w: w0, h: lines.length * (fs + 2), x: clamp(px(it.x), pad + w0 / 2, W - pad - w0 / 2), y: py(it.y) - fs };
    });
    const placed = [];
    lab.forEach((L) => {
      if (!L) return;
      for (let g2 = 0; g2 < 8; g2++) {
        const clash = placed.some((P) => Math.abs(P.x - L.x) < (P.w + L.w) / 2 + 2 && L.y < P.y + P.h + 1 && P.y < L.y + L.h + 1);
        if (!clash) break;
        L.y += L.h + 3;
      }
      placed.push(L);
    });
    items.forEach((it, i) => {
      const s = String(it.s || '');
      const mine = targets.filter((t) => Number(t.i) === i);
      const f = (prop, dflt) => { const t = mine.find((x) => x.prop === prop); return t ? at(t, kk) : dflt; };
      const size = f('size', 1), opac = f('opacity', it.opacity ?? 1);
      const nMax = Math.max(1, Math.min(12, Number(it.n) || 1));
      const n = it.n ? clamp(Math.round(f('count', nMax)), 0, nMax) : 1;
      const dx = Number(it.dx) || 0.06;
      const ys = [py(it.y), py(it.y2 ?? it.y)];
      if (s === 'region') { const h = Number(it.h) ? Number(it.h) * (H - 2 * pad) : 0.5 * (H - 2 * pad); g.append(el('rect', { x: px(it.x), y: py(it.y), width: px(it.w) - pad, height: h, rx: 10, fill: it.fill || '#eef2fb' })); ys.push(py(it.y) + h); }
      else if (s === 'surface') { const h = Number(it.h) ? Math.max(3, Number(it.h) * (H - 2 * pad)) : 7; g.append(el('rect', { x: px(it.x), y: py(it.y), width: Math.max(6, px(it.w) - pad), height: h, rx: 4, fill: it.fill || '#c9d6ea' })); ys.push(py(it.y) + h); }
      else if (s === 'drop' || s === 'dot') {
        const r0 = Math.max(1.5, Number(it.r || 4));
        for (let c = 0; c < n; c++) {
          const off = it.n ? (c - (nMax - 1) / 2) * dx : 0;
          const r = s === 'drop' ? Math.max(1.2, r0 * (0.35 + 0.65 * size) * (Number(it.rj || 1))) : Math.max(1, r0 * (0.4 + 0.6 * size));
          g.append(el('circle', { cx: px(Number(it.x) + off), cy: py(it.y), r, fill: it.fill || (s === 'drop' ? '#5b8def' : '#9bb7f0'), opacity: String(clamp(opac, 0, 1)) }));
        }
      }
      else if (s === 'arrow') { const x1 = px(it.x), y1 = py(it.y), x2 = px(it.x2 ?? it.x), y2 = py(it.y2 ?? it.y); g.append(el('line', { x1, y1, x2, y2, stroke: it.fill || '#1865f2', 'stroke-width': 2, opacity: String(clamp(opac, 0, 1)) })); const a = Math.atan2(y2 - y1, x2 - x1); g.append(el('path', { d: `M${x2},${y2} L${x2 - 7 * Math.cos(a - 0.4)},${y2 - 7 * Math.sin(a - 0.4)} L${x2 - 7 * Math.cos(a + 0.4)},${y2 - 7 * Math.sin(a + 0.4)} Z`, fill: it.fill || '#1865f2', opacity: String(clamp(opac, 0, 1)) })); }
      else if (s === 'label') {
        const L = lab[i];
        const ts = L.lines.map((l, li) => {
          const t = el('text', { x: L.x, y: L.y + L.fs + li * (L.fs + 2), 'font-size': L.fs, fill: '#21242c', 'text-anchor': 'middle', 'font-weight': 600, stroke: '#fff', 'stroke-width': 3, 'paint-order': 'stroke' });
          t.textContent = l; g.append(t); return t;
        });
        let bx = Infinity, bw = 0;
        ts.forEach((t) => { const b = t.getBBox(); bx = Math.min(bx, b.x); bw = Math.max(bw, b.x + b.width - bx); });
        if (Number.isFinite(bx) && bw) { let dx = 0; if (bx < pad) dx = pad - bx; else if (bx + bw > W - pad) dx = (W - pad) - (bx + bw); if (dx) ts.forEach((t) => t.setAttribute('transform', `translate(${dx} 0)`)); }
        ys.push(L.y + L.h + 2);
      }
      maxY = Math.max(maxY, ...ys);
    });
    svg.setAttribute('viewBox', `0 0 ${W} ${Math.round(Math.min(H, maxY + 4))}`);
  }
  host.append(wrap);
  draw();
  return { get() { return ctl && range ? { v: Number(range.value) } : null; } };
}
