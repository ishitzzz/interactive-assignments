const W = 900, H = 560;
const PAL = ['#2456d6', '#d6402f', '#1a8f55', '#8a4fd0', '#c77700', '#0b8aa8'];
export const colorOf = (n) => { let h = 0; for (const ch of n) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return PAL[h % PAL.length]; };
export function mountBoard(root, me, send, cursor, tr) {
  // A missing translation renders the English string, never the word "undefined".
  const T = (k, d) => { try { const v = tr && tr(k, d); return (v && v !== 'undefined') ? String(v) : String(d == null ? '' : d); } catch { return String(d == null ? '' : d); } };
  root.innerHTML = `<div class="btools sans"><button class="ghost" data-t="pen"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg> ${T('wb_pen','Pen')}</button><button class="ghost" data-t="note"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15.5 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.5Z"/><path d="M15 3v6h6"/></svg> ${T('wb_note','Note')}</button><button class="ghost" data-t="clear"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg> ${T('wb_clear','Clear')}</button></div><div class="bpal sans"><i class="pc on" data-pc="" title="${T('wb_your_colour','Your colour')}"></i><i class="pc" data-pc="#1f2a44" style="background:#1f2a44"></i><i class="pc" data-pc="#d6402f" style="background:#d6402f"></i><i class="pc" data-pc="#2456d6" style="background:#2456d6"></i><i class="pc" data-pc="#1a8f55" style="background:#1a8f55"></i><button class="ghost" data-pe="1">${T('wb_eraser','Eraser')}</button></div><div class="mute sans" id="bhint" style="font-size:13px;margin:-4px 0 8px">${T('wb_hint','Draw or add notes. Everyone sees it live.')}</div><div class="bwrap"><canvas width="${W}" height="${H}" role="img" aria-label="${T('wb_area','Whiteboard drawing area')}"></canvas><div class="blay"></div></div>`;
  const cv = root.querySelector('canvas'), ctx = cv.getContext('2d'), lay = root.querySelector('.blay'), wrap = root.querySelector('.bwrap');
  let tool = 'pen', strokes = [], cur = null, stickies = [];
  const setTool = (t) => { tool = t; root.querySelectorAll('.btools button').forEach((b) => b.classList.toggle('on', b.dataset.t === t)); };
  setTool('pen');
  root.querySelectorAll('.btools button').forEach((b) => (b.onclick = () => { if (b.dataset.t === 'clear') { if (b.dataset.armed) { send({ type: 'clear' }); b.dataset.armed = ''; b.innerHTML = b._h; } else { b._h = b.innerHTML; b.dataset.armed = '1'; b.textContent = 'Clear all? Tap again'; setTimeout(() => { if (b.dataset.armed) { b.dataset.armed = ''; b.innerHTML = b._h; } }, 3000); } } else if (b.dataset.t === 'note') { send({ type: 'sticky', x: 40 + Math.random() * 300, y: 40 + Math.random() * 200, text: '' }); b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 500); } else setTool(b.dataset.t); }));
  const pos = (e) => { const r = cv.getBoundingClientRect(); const t = e.touches ? e.touches[0] : e; return [(t.clientX - r.left) * W / r.width, (t.clientY - r.top) * H / r.height]; };
  let lastC = 0, penC = '', erase = false;
  root.querySelectorAll('.pc').forEach((b) => { if (b.dataset.pc === '') b.style.background = colorOf(me); b.onclick = () => { penC = b.dataset.pc; erase = false; root.querySelectorAll('.pc').forEach((x) => x.classList.toggle('on', x === b)); root.querySelector('[data-pe]').classList.remove('on'); setTool('pen'); }; });
  root.querySelector('[data-pe]').onclick = () => { erase = !erase; root.querySelector('[data-pe]').classList.toggle('on', erase); setTool('pen'); };
  const down = (e) => { e.preventDefault(); cur = { by: me, c: penC || colorOf(me), e: erase, pts: [pos(e)] }; };
  const move = (e) => { const p = pos(e); const n = Date.now(); if (n - lastC > 70) { lastC = n; cursor(p[0], p[1]); } if (!cur) return; e.preventDefault(); cur.pts.push(p); redraw(); };
  const up = () => { if (cur && cur.pts.length > 1) send({ type: 'stroke', c: cur.c, e: cur.e, pts: cur.pts }); strokes.push(cur); cur = null; };
  cv.addEventListener('mousedown', down); cv.addEventListener('mousemove', move); window.addEventListener('mouseup', () => cur && up());
  cv.addEventListener('touchstart', down, { passive: false }); cv.addEventListener('touchmove', move, { passive: false }); cv.addEventListener('touchend', () => cur && up());
  function redraw() {
    ctx.clearRect(0, 0, W, H); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = 3;
    for (const s of [...strokes, ...(cur ? [cur] : [])]) { if (!s) continue; ctx.globalCompositeOperation = s.e ? 'destination-out' : 'source-over'; ctx.lineWidth = s.e ? 22 : 3; ctx.strokeStyle = s.c; ctx.beginPath(); s.pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke(); }
  }
  const cursors = {};
  function showCursor(c) {
    if (c.name === me) return; let d = cursors[c.name];
    if (!d) { d = cursors[c.name] = document.createElement('div'); d.className = 'ccur'; d.innerHTML = `<i style="background:${colorOf(c.name)}"></i><span style="background:${colorOf(c.name)}">${c.name.replace(/[<>&]/g, '')}</span>`; lay.append(d); }
    d.style.left = (c.x / W * 100) + '%'; d.style.top = (c.y / H * 100) + '%'; d.style.display = 'block';
    clearTimeout(d._t); d._t = setTimeout(() => (d.style.display = 'none'), 4000);
  }
  function renderStickies() {
    const ids = new Set(stickies.map((s) => s.id));
    lay.querySelectorAll('.stk').forEach((n) => { if (!ids.has(n.dataset.id)) n.remove(); });
    for (const s of stickies) {
      let n = lay.querySelector(`.stk[data-id="${s.id}"]`);
      if (!n) {
        n = document.createElement('div'); n.className = 'stk'; n.dataset.id = s.id;
        n.innerHTML = `<div class="sh"><span></span><button title="Delete">x</button></div><textarea rows="3" placeholder="Type a note..."></textarea>`;
        const ta = n.querySelector('textarea'); let t; const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 150) + 'px'; ta.style.overflowY = ta.scrollHeight > 150 ? 'auto' : 'hidden'; }; ta.oninput = () => { grow(); clearTimeout(t); t = setTimeout(() => send({ type: 'sticky', id: s.id, text: ta.value }), 350); };
        const del = n.querySelector('button');
        del.onclick = () => send({ type: 'sticky', id: s.id, del: true });
        del.addEventListener('mousedown', (e) => e.stopPropagation());
        del.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
        const sh = n.querySelector('.sh'); let drag = null;
        const mv = (e) => { if (!drag) return; const r = wrap.getBoundingClientRect(); const t = e.touches ? e.touches[0] : e; n.style.left = ((t.clientX - r.left - drag[0]) / r.width * 100) + '%'; n.style.top = ((t.clientY - r.top - drag[1]) / r.height * 100) + '%'; drag.moved = true; };
        const end = () => { if (!drag) return; const r = wrap.getBoundingClientRect(); const x = parseFloat(n.style.left) / 100 * W, y = parseFloat(n.style.top) / 100 * H; drag = null; send({ type: 'sticky', id: s.id, x, y }); };
        sh.addEventListener('mousedown', (e) => { const r = n.getBoundingClientRect(); drag = [e.clientX - r.left, e.clientY - r.top]; }); window.addEventListener('mousemove', mv); window.addEventListener('mouseup', end);
        sh.addEventListener('touchstart', (e) => { const r = n.getBoundingClientRect(); drag = [e.touches[0].clientX - r.left, e.touches[0].clientY - r.top]; }, { passive: true }); window.addEventListener('touchmove', mv, { passive: true }); window.addEventListener('touchend', end);
        lay.append(n);
      }
      n.style.left = (s.x / W * 100) + '%'; n.style.top = (s.y / H * 100) + '%'; n.style.borderTopColor = colorOf(s.by); n.querySelector('.sh span').textContent = s.by;
      const ta = n.querySelector('textarea'); if (document.activeElement !== ta && ta.value !== s.text) ta.value = s.text; ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px';
    }
  }
  return { update(board) { strokes = board.strokes.slice(); stickies = board.stickies; redraw(); renderStickies(); }, cursor: showCursor };
}
