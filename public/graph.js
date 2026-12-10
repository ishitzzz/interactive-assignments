import { plainText } from './plain.js';
import { compile } from '/expr.js';
const COL = ['#2456d6', '#d6402f', '#1a8f55'];
const colOf = (b, i) => (/^#[0-9a-f]{3,8}$/i.test(b.series[i]?.color || '') ? b.series[i].color : COL[i % 3]);
const HEIGHTY = /\b(height|altitude|elevation|vertical position|position above|displacement)\b/i;
export const floorOf = (b) => {
  if (Number.isFinite(b.floor)) return b.floor;
  const lab = [b.ylabel || '', ...(b.series || []).map((x) => x.label || '')].join(' ');
  return HEIGHTY.test(lab) ? 0 : null;
};
export function mountGraph(el, b, init, onChange) {
  const vals = {}; b.params.forEach((p) => (vals[p.name] = init?.[p.name] ?? p.value));
  const fns = b.series.map((s) => compile(s.expr, ['x', ...b.params.map((p) => p.name)]));
  const used = b.params.map((p) => b.series.some((s) => new RegExp('\\b' + p.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(s.expr)));
  el.innerHTML = `<h2 style="margin-top:0">${esc(b.title)}</h2><canvas class="gcv" width="640" height="380" role="img" aria-label="Graph: ${esc(b.title)}, ${esc(b.ylabel||"y")} against ${esc(b.xlabel||"x")}. ${esc((b.series||[]).map(s=>s.label).join(', '))}"></canvas><div class="gleg sans"></div><div class="gctl sans"></div><p class="mute sans gcap">${esc(b.caption || '')}</p>`;
  const cv = el.querySelector('canvas'), ctx = cv.getContext('2d'), ctl = el.querySelector('.gctl');
  el.querySelector('.gleg').innerHTML = b.series.map((s, i) => `<span style="display:inline-block;margin:0 16px 4px 0"><i style="background:${colOf(b, i)};display:inline-block;width:18px;height:4px;border-radius:2px;margin-right:7px;vertical-align:middle"></i>${esc(s.label)}</span>`).join('');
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
    const W = cv.width, H = cv.height, R = 16, T = 48;
    let L = 64, Bt = 58;
    const floor = floorOf(b);
    let ymin = b.ymin, ymax = b.ymax, top = -Infinity, bot = Infinity;
    // Domain and range from the current curve, not from the spec: a trajectory that
    // lands past the spec's window must still be on the plot, and the apex must set
    // ymax. One shared path, so two drawings cannot disagree.
    const spanX = (b.xmax - b.xmin) || 1;
    let xmaxD = b.xmax;
    let landMax = null;
    fns.forEach((f) => {
      const y0 = f({ x: b.xmin, ...vals });
      let land = null, rising = Number.isFinite(y0) ? false : true;
      // Fine enough to find a landing 0.17 m out in a 200 m window: a coarse grid
      // steps straight over a short arc, misses the landing and lets the curve run
      // underground for the rest of the frame.
      const steps = 20000;
      for (let k = 1; k <= steps; k++) {
        const x = b.xmin + spanX * 20 * k / steps;
        const y = f({ x, ...vals });
        if (!Number.isFinite(y)) continue;
        if (y > y0 + 1e-9) rising = true;
        if (rising && y <= y0 + 1e-9) { land = x; break; }
      }
      // the plot spans where the curve actually goes: out to the landing when it
      // lands later than the spec window, and in when it lands earlier
      if (land !== null && (landMax === null || land > landMax)) landMax = land;
    });
    // The x domain is the range the curve actually has, with a hair of margin: a 0.87 m
    // throw in a 0-4 m window is the same bug as a 0.04 m apex on a 0.35 m axis.
    if (landMax !== null) xmaxD = Math.min(b.xmin + spanX * 20, landMax + Math.max(landMax - b.xmin, 1e-9) * 0.04);
    fns.forEach((f) => { for (let k = 0; k <= 240; k++) { const y = f({ x: b.xmin + (xmaxD - b.xmin) * k / 240, ...vals }); if (Number.isFinite(y)) { top = Math.max(top, y); bot = Math.min(bot, y); } } });
    // Fit y to the curve, not to the spec: a 1.4 m arc in a 0-20 m window is a hairline
    // on the axis. The same path as x - the plot uses the space it has.
    // The ground. A height axis whose curve starts at or above zero is measuring a throw on
    // level ground: the floor is zero, the path stops there, and the axis never goes below it.
    // Without this a parabola sampled a hair past its landing drew under the axis and pushed
    // the whole plot down with it (the 80-degree case on a stored lesson).
    const startYs = fns.map((f) => f({ x: b.xmin, ...vals })).filter((v) => Number.isFinite(v));
    const ground = floor !== null ? floor : (startYs.length && startYs.every((v) => v >= 0) ? 0 : null);
    if (Number.isFinite(top)) {
      // Pad from the apex, never from how far the curve dips: a parabola sampled past
      // its landing dips metres below zero and that made the pad thirty times the peak.
      const pad = Math.max(top, 1e-9) * 0.12;
      ymax = top + pad;
      ymin = ground !== null ? ground : (Number.isFinite(bot) && bot < 0 ? bot - pad : Math.min(0, ymin));
    }
    // a floor so the curve never collapses into a flat line, and never an empty frame
    const floorSpan = Math.max(1e-6, Math.abs(ymax) * 0.02, Math.abs(ymin) * 0.02);
    if (!(ymax - ymin > floorSpan)) ymax = ymin + floorSpan * 50;
    if (ground !== null && ymin < ground) ymin = ground;
    ctx.clearRect(0, 0, W, H); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    ctx.font = '24px system-ui,sans-serif';
    // The tick step comes from the data, not from a fixed scale: pick the 1-2-5 step
    // nearest to one fifth of the range, so the curve always occupies 4 to 8 steps.
    const stepNear = (span) => {
      if (!(span > 0)) return 1;
      const target = span / 5, e = Math.floor(Math.log10(target));
      const cands = [1, 2, 5, 10].flatMap((m) => [m * Math.pow(10, e), m * Math.pow(10, e + 1)]);
      return cands.reduce((best, c) => (Math.abs(Math.log10(c / target)) < Math.abs(Math.log10(best / target)) ? c : best), cands[0]);
    };
    const tx = stepNear(xmaxD - b.xmin);
    let ty = stepNear(ymax - ymin);
    ymax = Math.ceil(ymax / ty - 1e-9) * ty;
    cv.dataset.domain = ymin.toFixed(4) + ',' + ymax.toFixed(4);
    cv.dataset.debug = [top, bot, ty, xmaxD].map((v) => Number(v).toFixed(4)).join(',');
    // label precision follows the tick step, so small ranges do not print the same
    // number on every tick
    const dec = (step) => (step >= 1 ? 0 : Math.min(6, Math.max(0, Math.ceil(-Math.log10(step)))));
    const trim = (v, d) => { const t = v.toFixed(d); return t.includes('.') ? t.replace(/0+$/, '').replace(/\.$/, '') : t; };
    const fx = (v) => trim(v, dec(tx)), fy = (v) => trim(v, dec(ty));
    // tick values first, then size the gutter from the widest formatted label and the
    // baseline from the tallest: a label that does not fit is the same class of bug as
    // a curve that runs off the edge
    const xTicks = []; for (let x = Math.ceil(b.xmin / tx) * tx; x <= xmaxD + 1e-9; x += tx) xTicks.push(x);
    const yTicks = []; for (let y = Math.ceil(ymin / ty) * ty; y <= ymax + 1e-9; y += ty) yTicks.push(y);
    const widestY = yTicks.reduce((m, y) => Math.max(m, ctx.measureText(fy(y)).width), 0);
    const widestX = xTicks.reduce((m, x) => Math.max(m, ctx.measureText(fx(x)).width), 0);
    L = Math.max(64, Math.ceil(widestY) + 16);
    Bt = Math.max(58, Math.ceil(widestX * 0.35) + 40);
    const X = (x) => L + (x - b.xmin) / ((xmaxD - b.xmin) || 1) * (W - L - R), Y = (y) => H - Bt - (y - ymin) / (ymax - ymin) * (H - T - Bt);
    ctx.textAlign = 'center'; ctx.fillStyle = '#556'; ctx.strokeStyle = '#e6e8ee'; ctx.lineWidth = 1;
    for (const x of xTicks) { ctx.beginPath(); ctx.moveTo(X(x), T); ctx.lineTo(X(x), H - Bt); ctx.stroke(); ctx.fillText(fx(x), X(x), H - Bt + 24); }
    ctx.textAlign = 'right';
    for (const y of yTicks) { ctx.beginPath(); ctx.moveTo(L, Y(y)); ctx.lineTo(W - R, Y(y)); ctx.stroke(); ctx.fillText(fy(y), L - 8, Y(y) + 6); }
    ctx.strokeStyle = '#1f2a44'; ctx.lineWidth = 1.6;
    if (b.xmin <= 0 && xmaxD >= 0) { ctx.beginPath(); ctx.moveTo(X(0), T); ctx.lineTo(X(0), H - Bt); ctx.stroke(); }
    if (ymin <= 0 && ymax >= 0) { ctx.beginPath(); ctx.moveTo(L, Y(0)); ctx.lineTo(W - R, Y(0)); ctx.stroke(); }
    ctx.font = '28px system-ui,sans-serif'; ctx.fillStyle = '#1f2a44';
    ctx.textAlign = 'left'; ctx.fillText(plainText(b.ylabel) || 'y', 4, 24);
    ctx.textAlign = 'center'; ctx.fillText(plainText(b.xlabel) || 'x', (L + W - R) / 2, H - 10);
    ctx.save(); ctx.beginPath(); ctx.rect(L, T, W - L - R, H - T - Bt); ctx.clip();
    fns.forEach((f, i) => {
      ctx.strokeStyle = colOf(b, i); ctx.lineWidth = 2.6; ctx.beginPath(); let pen = false, prev = null;
      for (let k = 0; k <= 400; k++) {
        const x = b.xmin + (xmaxD - b.xmin) * k / 400; const y = f({ x, ...vals });
        // The path stops where it meets the ground: a drawn line under the axis reads as
        // "the object went below the floor", which never happened.
        if (ground !== null && Number.isFinite(y) && y < ground) break;
        if (!Number.isFinite(y) || (ground !== null && y < ground - 1e-9) || (prev !== null && Math.abs(y - prev) > (ymax - ymin) * 3)) { pen = false; prev = null; continue; }
        prev = y; pen ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y)); pen = true;
      }
      ctx.stroke();
    });
    ctx.restore();
    const placed = [];
    const lbl = (txt, x, y, align) => {
      const w = ctx.measureText(txt).width, x0 = align === 'right' ? x - w : x;
      const hit = (yy) => placed.some((r) => x0 < r.x1 && x0 + w > r.x0 && yy - 12 < r.y1 && yy + 3 > r.y0);
      let yy = y, n = 0; while (hit(yy) && n++ < 8) yy -= 16;
      if (hit(yy)) { yy = y; n = 0; while (hit(yy) && n++ < 8) yy += 16; }
      placed.push({ x0, x1: x0 + w, y0: yy - 12, y1: yy + 3 }); ctx.fillText(txt, x, yy);
    };
    const peakX = (si) => { let bx = b.xmin, by = -Infinity; for (let k = 0; k <= 400; k++) { const x = b.xmin + (xmaxD - b.xmin) * k / 400; const y = fns[si]({ x, ...vals }); if (Number.isFinite(y) && y > by) { by = y; bx = x; } } return bx; };
    const rootX = (si) => { let last = null; for (let k = 1; k <= 400; k++) { const x = b.xmin + (xmaxD - b.xmin) * k / 400; const y = fns[si]({ x, ...vals }); const x0 = b.xmin + (xmaxD - b.xmin) * (k - 1) / 400; const y0 = fns[si]({ x: x0, ...vals }); if (Number.isFinite(y) && Number.isFinite(y0) && y0 !== y && (y0 > 0) !== (y > 0)) last = x0 + (x - x0) * (Math.abs(y0) / Math.abs(y0 - y)); } return last; };
    (b.markers || []).forEach((m) => {
      const si = Math.min(Math.max(0, m.series | 0), fns.length - 1);
      const lab0 = String(m.label || '');
      const wantsPeak = m.feature === 'peak' || /peak|highest|maximum|top of|उच्चतम|ऊँचा|शिखर|सबसे ऊँचा/i.test(lab0);
      const wantsRoot = m.feature === 'landing' || /landing|range|hits the ground|ज़मीन|परास/i.test(lab0);
      let mx = Number(m.x);
      if (wantsPeak) mx = peakX(si);
      else if (wantsRoot) { const r = rootX(si); if (r !== null) mx = r; }
      if (!Number.isFinite(mx) || !(mx >= b.xmin && mx <= xmaxD)) return;
      const my0 = fns[si]({ x: mx, ...vals }), my = floor !== null && Number.isFinite(my0) && my0 < floor ? floor : my0, c = m.color || colOf(b, si);
      ctx.save(); ctx.strokeStyle = c; ctx.fillStyle = c; ctx.lineWidth = 1.4; ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.moveTo(X(mx), H - Bt); ctx.lineTo(X(mx), Number.isFinite(my) ? Y(my) : T); ctx.stroke(); ctx.setLineDash([]);
      if (Number.isFinite(my)) { ctx.beginPath(); ctx.arc(X(mx), Y(my), 5.5, 0, 7); ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke(); }
      if (m.label) { ctx.font = '600 24px system-ui,sans-serif'; ctx.textAlign = X(mx) > W * 0.7 ? 'right' : 'left'; ctx.fillStyle = c; lbl(String(m.label), X(mx) + (X(mx) > W * 0.7 ? -9 : 9), (Number.isFinite(my) ? Y(my) : T + 14) - 10, ctx.textAlign); }
      ctx.restore();
    });
    b.params.forEach((p, pi) => {
      if (used[pi] || !fns.length) return; const mx = vals[p.name]; if (!(mx >= b.xmin && mx <= xmaxD)) return;
      const my1 = fns[0]({ x: mx, ...vals }); if (!Number.isFinite(my1)) return;
      const my = floor !== null && my1 < floor ? floor : my1;
      const c = colOf(b, 0); ctx.save(); ctx.fillStyle = c;
      ctx.beginPath(); ctx.arc(X(mx), Y(my), 5.5, 0, 7); ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
      ctx.font = '600 13px system-ui,sans-serif'; ctx.textAlign = X(mx) > W * 0.7 ? 'right' : 'left'; ctx.fillStyle = c;
      lbl(fmt(mx) + ' → ' + fmt(my), X(mx) + (X(mx) > W * 0.7 ? -9 : 9), Y(my) - 10, ctx.textAlign);
      ctx.restore();
    });
  }
  draw();
  return { set(c) { if (!c) return; for (const k in c) if (sl[k] && document.activeElement !== sl[k].inp && vals[k] !== c[k]) { vals[k] = c[k]; sl[k].inp.value = c[k]; sl[k].out.textContent = fmt(c[k]); } draw(); } };
}
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (n) => String(Math.round(n * 100) / 100);
function nice(range) { const raw = range / 8, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p; return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p; }
