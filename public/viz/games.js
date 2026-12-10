import { h, btn, shuffle } from './core.js';
export function mount(el, d, ctx) {
  const W = (k, dflt) => String((ctx && ctx.strings && ctx.strings()[k]) || dflt);
  const _n = (x) => String(x || '').toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim();
  const _sim = (a, b) => { const A = new Set(_n(a).split(' ').filter(Boolean)), B = new Set(_n(b).split(' ').filter(Boolean)); if (!A.size || !B.size) return 0; let hit = 0; for (const w of A) if (B.has(w)) hit++; return hit / Math.min(A.size, B.size); };
  const hint = (d, tab) => (d.prompt ? d.prompt : (d.caption && _sim(d.caption, tab) >= 0.5 ? '' : tab));
  const DEV = /[\u0900-\u097F]/;
  const pick = (baked, k, dflt) => { const tab = W(k, dflt); if (!baked) return tab; if (DEV.test(baked)) return baked; return DEV.test(tab) ? tab : baked; };
  const mode = d.game === 'order' ? 'order' : d.game === 'bucket' ? 'bucket' : 'match';
  const root = h('div', { class: 'vz' }, h('div', { class: 'vz-title' }, d.title || { match: W('viz_match_title', 'Match the pairs'), order: W('viz_order_title', 'Put in order'), bucket: W('viz_bucket_title', 'Sort into groups') }[mode])); const note = h('div', { class: 'vz-note' }); let done = false; let tries = 0;
  const finish = (ok) => { if (done) return; done = true; const sc = Math.max(0, 1 - Math.max(0, tries - ok) * 0.15); note.textContent = W('viz_done', 'Done in {n} tries. Score {s}%.').replace('{n}', tries).replace('{s}', Math.round(sc * 100)); ctx.result && ctx.result(sc); ctx.changed(); };
  if (mode === 'match') {
    const pairs = (d.pairs || []).slice(0, 6); const L = pairs.map((p, i) => ({ t: String(p[0]), i })), R = shuffle(pairs.map((p, i) => ({ t: String(p[1]), i }))); let sel = null; const ok = new Set();
    const draw = () => { root.querySelector('.vz-match')?.remove(); const col = (arr, side) => h('div', { class: 'vz-mcol' }, arr.map((o) => h('button', { class: 'vz-mb' + (ok.has(o.i) ? ' ok' : '') + (sel && sel.side === side && sel.i === o.i ? ' sel' : ''), disabled: ok.has(o.i), onclick: () => { if (sel && sel.side !== side) { tries++; if (sel.i === o.i) ok.add(o.i); sel = null; if (ok.size === pairs.length) finish(pairs.length); } else sel = { side, i: o.i }; draw(); } }, o.t))); root.insertBefore(h('div', { class: 'vz-match' }, col(L, 'l'), col(R, 'r')), note); };
    root.append(note); draw(); note.textContent = hint(d, W('viz_match_note', 'Tap one on the left, then its partner on the right.')); note.hidden = !note.textContent;
  } else if (mode === 'order') {
    const correct = (d.items || []).slice(0, 8).map(String); let cur = shuffle(correct); if (cur.join() === correct.join() && cur.length > 1) cur.reverse();
    const list = h('div', { class: 'vz-order' }); const draw = () => list.replaceChildren(...cur.map((t, i) => h('div', { class: 'vz-orow' }, h('span', {}, t), h('span', {}, btn('\u2191', () => { if (i) { [cur[i - 1], cur[i]] = [cur[i], cur[i - 1]]; draw(); ctx.changed(); } }, 'ghost'), btn('\u2193', () => { if (i < cur.length - 1) { [cur[i + 1], cur[i]] = [cur[i], cur[i + 1]]; draw(); ctx.changed(); } }, 'ghost')))));
    draw(); root.append(list, note, btn(W('viz_check_order', 'Check order'), () => { tries++; const w = cur.filter((t, i) => t !== correct[i]).length; if (!w) { note.textContent = W('viz_correct_order', 'Correct order.'); finish(1); } else note.textContent = W('viz_partial', '{n} of {t} in the right place. Keep going.').replace('{n}', cur.length - w).replace('{t}', cur.length); }, 'primary')); note.textContent = hint(d, W('viz_order_note', 'Use the arrows to order these.')); note.hidden = !note.textContent;
  } else {
    const cats = (d.categories || []).slice(0, 4).map(String); const items = shuffle((d.items || []).slice(0, 10).map((x) => ({ t: String(x[0]), c: Number(x[1]) }))); const placed = {}; let sel = null;
    const draw = () => { root.querySelector('.vz-bk')?.remove(); const pool = items.filter((o) => placed[o.t] === undefined); root.insertBefore(h('div', { class: 'vz-bk' }, h('div', { class: 'vz-pool' }, pool.map((o) => h('button', { class: 'vz-chip' + (sel === o ? ' sel' : ''), onclick: () => { sel = o; draw(); } }, o.t))), h('div', { class: 'vz-buckets' }, cats.map((c, ci) => h('div', { class: 'vz-bucket', onclick: () => { if (!sel) return; tries++; if (sel.c === ci) { placed[sel.t] = ci; } else note.textContent = W('viz_wrong_group', '"{item}" does not belong in {group}.').replace('{item}', sel.t).replace('{group}', c); sel = null; draw(); if (Object.keys(placed).length === items.length) finish(items.length); } }, h('b', {}, c), items.filter((o) => placed[o.t] === ci).map((o) => h('span', { class: 'vz-chip ok' }, o.t)))))), note); };
    root.append(note); draw(); note.textContent = hint(d, W('viz_bucket_note', 'Tap an item, then tap the group it belongs to.')); note.hidden = !note.textContent;
  }
  el.append(root);
  return { get: () => ({ done }), set: () => {}, summary: () => ({ done, tries }) };
}
