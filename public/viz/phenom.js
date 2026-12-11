const NS = 'http://www.w3.org/2000/svg';
const el = (n, a) => { const e = document.createElementNS(NS, n); for (const [k, v] of Object.entries(a || {})) e.setAttribute(k, v); return e; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
let mctx = null;
const measure = (t, fs) => { if (!mctx) { const c = document.createElement('canvas'); mctx = c.getContext('2d'); } mctx.font = `600 ${fs}px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`; return mctx.measureText(t).width; };

function processItems(data) {
  const parts = (Array.isArray(data.parts) ? data.parts : []).filter((p) => p && (p.name || p.id)).slice(0, 4);
  if (parts.length < 2) return [];
  const n = parts.length, top = 0.16, bottom = 0.84;
  const yOf = (i) => (n === 1 ? 0.5 : bottom - (bottom - top) * (i / (n - 1)));
  const idx = {};
  parts.forEach((p, i) => { idx[String(p.id || p.name).toLowerCase()] = i; idx[String(p.name || '').toLowerCase()] = i; });
  const items = [];
  parts.forEach((p, i) => {
    const y = yOf(i), draws = String(p.draws || p.draw || '').toLowerCase();
    if (draws === 'drops' || draws === 'dots') { items.push({ s: 'dot', x: 0.18, y, n: 5, dx: 0.07 }); }
    else if (draws === 'cloud') items.push({ s: 'region', x: 0.34, y: y - 0.03, w: 0.34, h: 0.1 });
    else if (draws === 'surface' || draws === 'cloth' || draws === 'ground') { items.push({ s: 'surface', x: 0.14, y, w: 0.44, h: 0.02 }); items.push({ s: 'dot', x: 0.16, y: y - 0.035, n: 5, dx: 0.06 }); }
    else if (draws === 'region') items.push({ s: 'region', x: 0.16, y: y - 0.03, w: 0.36, h: 0.09 });
    items.push({ s: 'label', x: 0.72, y, t: String(p.name || p.id) });
  });
  let ci = 0;
  (Array.isArray(data.changes) ? data.changes : []).slice(0, 6).forEach((c) => {
    if (!c) return;
    const a = idx[String(c.from || '').toLowerCase()], b = idx[String(c.to || '').toLowerCase()];
    if (a === undefined || b === undefined || a === b) return;
    const lane = Math.abs(a - b) === 1 ? 0.46 : 0.34;
    items.push({ s: 'arrow', x: lane, y: yOf(a), x2: lane, y2: yOf(b) });
  });
  return items;
}

export function mount(host, data, ctx) {
  const W = 320, H = 210, pad = 8;
  const items = Array.isArray(data.items) && data.items.length ? data.items : processItems(data);
  // height="auto" is not a valid SVG length attribute and every browser logs an error for it, which
  // a console-error check reads as a broken page. The viewBox keeps the aspect ratio; the height
  // belongs in CSS.
  const svg = el('svg', { width: '100%', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': data.caption || data.title || 'diagram' });
  svg.style.display = 'block';
  svg.style.height = 'auto';
  const g = el('g', {});
  svg.append(g);
  const wrap = document.createElement('div');
  wrap.className = 'vz';
  wrap.append(svg);
  if (Array.isArray(data.legend) && data.legend.length) {
    const lg = document.createElement('div');
    lg.className = 'vz-lg';
    lg.textContent = data.legend.map((e) => `${e.k} ${e.t}`).join(' \u00b7 ');
    wrap.append(lg);
  }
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
      let fs = 12;
      const wide = (tx, f) => measure(tx, f);
      while (fs > 10 && wide(str, fs) > usable) fs -= 0.5;
      const parts = wide(str, fs) > usable ? str.split(' ') : [str];
      const lines = []; let cur = '';
      for (const wd of parts) { const nx = cur ? cur + ' ' + wd : wd; if (wide(nx, fs) > usable && cur) { lines.push(cur); cur = wd; } else cur = nx; }
      if (cur) lines.push(cur);
      const w0 = Math.max(...lines.map((l) => wide(l, fs)));
      const w1 = w0 * 1.08, h1 = lines.length * (fs + 2);
      const x0 = clamp(px(it.x) - w1 / 2, pad, Math.max(pad, W - pad - w1));
      const y0 = clamp(py(it.y) - fs, pad, Math.max(pad, H - pad - h1));
      return { lines, fs, w: w1, h: h1, x: x0, y: y0 };
    });
    const obs = [];
    items.forEach((it) => {
      const s2 = String(it.s || '');
      if (s2 === 'label' || s2 === 'region') return;
      if (s2 === 'surface') { const h = Number(it.h) ? Math.max(3, Number(it.h) * (H - 2 * pad)) : 7; obs.push({ x: px(it.x), y: py(it.y), w: Math.max(6, px(it.w) - pad - px(it.x)), h }); }
      else if (s2 === 'arrow') { const x1 = px(it.x), y1 = py(it.y), x2 = px(it.x2 ?? it.x), y2 = py(it.y2 ?? it.y); obs.push({ x: Math.min(x1, x2) - 3, y: Math.min(y1, y2) - 3, w: Math.abs(x2 - x1) + 6, h: Math.abs(y2 - y1) + 6 }); }
      else if (s2 === 'drop' || s2 === 'dot') { const r = Math.max(1.5, Number(it.r || 4)); const nMax = Math.max(1, Math.min(12, Number(it.n) || 1)); const dx = Number(it.dx) || 0.06; const half = it.n ? ((nMax - 1) / 2) * dx * (W - 2 * pad) + r : r; obs.push({ x: px(it.x) - half, y: py(it.y) - r, w: half * 2, h: r * 2 }); }
    });
    const hit = (a, b2) => a.x < b2.x + b2.w + 2 && b2.x < a.x + a.w + 2 && a.y < b2.y + b2.h + 2 && b2.y < a.y + a.h + 2;
    const inFrame = (L) => L.x >= pad && L.x + L.w <= W - pad && L.y >= 0 && L.y + L.h <= H - 2;
    const placed = [];
    lab.forEach((L) => {
      if (!L) return;
      const x0 = L.x, y0 = L.y;
      const stepY = L.h + 3, stepX = Math.max(16, L.w * 0.4);
      const cands = [];
      for (let r2 = 0; r2 <= 5; r2++) for (const sy of (r2 === 0 ? [0] : [1, -1])) for (const sx of [0, 1, -1, 2, -2]) cands.push({ x: x0 + sx * stepX, y: y0 + sy * r2 * stepY });
      let best = null, bestScore = Infinity;
      for (const c of cands) {
        const T = { x: clamp(c.x, pad, Math.max(pad, W - pad - L.w)), y: clamp(c.y, pad, Math.max(pad, H - pad - L.h)), w: L.w, h: L.h };
        const score = placed.filter((P) => hit(T, P)).length * 2 + obs.filter((O) => hit(T, O)).length + (inFrame(T) ? 0 : 3);
        if (score < bestScore) { bestScore = score; best = T; }
        if (score === 0) break;
      }
      L.x = best.x; L.y = best.y;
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
          const t = el('text', { x: L.x + L.w / 2, y: L.y + L.fs + li * (L.fs + 2), 'font-size': L.fs, fill: '#21242c', 'text-anchor': 'middle', 'font-weight': 600, stroke: '#fff', 'stroke-width': 3, 'paint-order': 'stroke' });
          t.textContent = l; g.append(t); return t;
        });
        const usable = W - 2 * pad;
        const len0 = Math.max(...ts.map((t) => t.getComputedTextLength()));
        if (len0 > usable && L.fs > 9) { L.fs = Math.max(9, L.fs - Math.ceil((len0 - usable) / 6)); ts.forEach((t) => t.setAttribute('font-size', L.fs)); }
        const sb = svg.getBoundingClientRect();
        const scale = sb.width ? sb.width / W : 1;
        for (let pass = 0; pass < 2; pass++) {
          const rects = ts.map((t) => t.getBoundingClientRect());
          const left = Math.min(...rects.map((r) => r.left)) - sb.left;
          const right = Math.max(...rects.map((r) => r.right)) - sb.left;
          let dx = 0;
          if (left / scale < pad) dx = pad - left / scale;
          else if (right / scale > W - pad) dx = (W - pad) - right / scale;
          if (!dx) break;
          ts.forEach((t) => t.setAttribute('x', Number(t.getAttribute('x')) + dx));
        }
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
