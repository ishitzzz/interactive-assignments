import { compile } from '/expr.js';
const COL = ['#2456d6', '#d6402f', '#1a8f55'];
export function mountGraph(el, b, init, onChange) {
  const vals = {}; b.params.forEach((p) => (vals[p.name] = init?.[p.name] ?? p.value));
  const fns = b.series.map((s) => compile(s.expr, ['x', ...b.params.map((p) => p.name)]));
  el.innerHTML = `<h2 style="margin-top:0">${esc(b.title)}</h2><canvas class="gcv" width="640" height="380"></canvas><div class="gleg sans"></div><div class="gctl sans"></div><p class="mute sans gcap">${esc(b.caption || '')}</p>`;
  const cv = el.querySelector('canvas'), ctx = cv.getContext('2d'), ctl = el.querySelector('.gctl');
  el.querySelector('.gleg').innerHTML = b.series.map((s, i) => `<span><i style="background:${COL[i]}"></i>${esc(s.label)}</span>`).join('');
  const sl = {};
  b.params.forEach((p) => {
    const row = document.createElement('label'); row.className = 'grow';
    row.innerHTML = `<span>${esc(p.label || p.name)} <b></b></span><input type="range" min="${p.min}" max="${p.max}" step="${p.step}" value="${vals[p.name]}">`;
    const inp = row.querySelector('input'), out = row.querySelector('b'); sl[p.name] = { inp, out };
    out.textContent = fmt(vals[p.name]);
    inp.oninput = () => { vals[p.name] = Number(inp.value); out.textContent = fmt(vals[p.name]); draw(); onChange?.(p.name, vals[p.name]); };
    ctl.append(row);
  });
  function draw() {
    const W = cv.width, H = cv.height, L = 52, R = 14, T = 12, Bt = 42;
    const X = (x) => L + (x - b.xmin) / (b.xmax - b.xmin) * (W - L - R), Y = (y) => H - Bt - (y - b.ymin) / (b.ymax - b.ymin) * (H - T - Bt);
    ctx.clearRect(0, 0, W, H); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    ctx.font = '13px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#667'; ctx.strokeStyle = '#e6e8ee'; ctx.lineWidth = 1;
    const tx = nice(b.xmax - b.xmin), ty = nice(b.ymax - b.ymin);
    for (let x = Math.ceil(b.xmin / tx) * tx; x <= b.xmax + 1e-9; x += tx) { ctx.beginPath(); ctx.moveTo(X(x), T); ctx.lineTo(X(x), H - Bt); ctx.stroke(); ctx.fillText(fmt(x), X(x), H - Bt + 16); }
    ctx.textAlign = 'right';
    for (let y = Math.ceil(b.ymin / ty) * ty; y <= b.ymax + 1e-9; y += ty) { ctx.beginPath(); ctx.moveTo(L, Y(y)); ctx.lineTo(W - R, Y(y)); ctx.stroke(); ctx.fillText(fmt(y), L - 6, Y(y) + 4); }
    ctx.strokeStyle = '#1f2a44'; ctx.lineWidth = 1.6;
    if (b.xmin <= 0 && b.xmax >= 0) { ctx.beginPath(); ctx.moveTo(X(0), T); ctx.lineTo(X(0), H - Bt); ctx.stroke(); }
    if (b.ymin <= 0 && b.ymax >= 0) { ctx.beginPath(); ctx.moveTo(L, Y(0)); ctx.lineTo(W - R, Y(0)); ctx.stroke(); }
    ctx.fillStyle = '#1f2a44'; ctx.textAlign = 'center'; ctx.fillText(b.xlabel || 'x', (L + W - R) / 2, H - 8);
    ctx.save(); ctx.translate(14, (T + H - Bt) / 2); ctx.rotate(-Math.PI / 2); ctx.fillText(b.ylabel || 'y', 0, 0); ctx.restore();
    ctx.save(); ctx.beginPath(); ctx.rect(L, T, W - L - R, H - T - Bt); ctx.clip();
    fns.forEach((f, i) => {
      ctx.strokeStyle = COL[i]; ctx.lineWidth = 2.6; ctx.beginPath(); let pen = false, prev = null;
      for (let k = 0; k <= 400; k++) {
        const x = b.xmin + (b.xmax - b.xmin) * k / 400; const y = f({ x, ...vals });
        if (!Number.isFinite(y) || (prev !== null && Math.abs(y - prev) > (b.ymax - b.ymin) * 3)) { pen = false; prev = null; continue; }
        prev = y; pen ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y)); pen = true;
      }
      ctx.stroke();
    });
    ctx.restore();
  }
  draw();
  return { set(c) { if (!c) return; for (const k in c) if (sl[k] && document.activeElement !== sl[k].inp && vals[k] !== c[k]) { vals[k] = c[k]; sl[k].inp.value = c[k]; sl[k].out.textContent = fmt(c[k]); } draw(); } };
}
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (n) => String(Math.round(n * 100) / 100);
function nice(range) { const raw = range / 8, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p; return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p; }
