import { h, btn } from './core.js';
const cell = (v, cls = '') => h('div', { class: 'vz-cell ' + cls }, String(v));
export function mount(el, d, ctx) {
  const tr = (k, dflt) => String((ctx && ctx.strings && ctx.strings()[k]) || dflt);
  const T = (k, dflt, vars) => { let x = tr(k, dflt); for (const a in (vars || {})) x = x.split('{' + a + '}').join(String(vars[a])); return x; };
  const _n = (x) => String(x || '').toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim();
  const _sim = (a, b) => { const A = new Set(_n(a).split(' ').filter(Boolean)), B = new Set(_n(b).split(' ').filter(Boolean)); if (!A.size || !B.size) return 0; let hit = 0; for (const w of A) if (B.has(w)) hit++; return hit / Math.min(A.size, B.size); };
  const hint = (d, tab) => (d.prompt ? d.prompt : (d.caption && _sim(d.caption, tab) >= 0.5 ? '' : tab));

  const kind = ['stack', 'queue', 'bst', 'heap', 'list'].includes(d.structure) ? d.structure : 'stack';
  let items = (d.items || [5, 3, 8]).map(Number).filter((x) => Number.isFinite(x)).slice(0, 12);
  const view = h('div', { class: 'vz-struct' }); const note = h('div', { class: 'vz-note' }); const inp = h('input', { type: 'number', class: 'vz-num', value: String(d.next ?? 7), style: 'width:70px' });
  let hl = [], order = [];
  const ins = (arr, v) => { arr.push(v); return arr; };
  const bstInsert = (a, v) => { if (!a.includes(v)) a.push(v); };
  const tree = () => { let root = null; const add = (n, v) => { if (!n) return { v }; if (v < n.v) n.l = add(n.l, v); else n.r = add(n.r, v); return n; }; items.forEach((v) => { root = add(root, v); }); return root; };
  const heapArr = () => items;
  const siftUp = (a, i) => { while (i > 0) { const p = (i - 1) >> 1; if (a[p] <= a[i]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } };
  const siftDown = (a, i) => { for (;;) { let m = i; const l = 2 * i + 1, r = l + 1; if (l < a.length && a[l] < a[m]) m = l; if (r < a.length && a[r] < a[m]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } };
  if (kind === 'heap') { const a = []; items.forEach((v) => { a.push(v); siftUp(a, a.length - 1); }); items = a; }
  if (kind === 'bst') { const a = []; items.forEach((v) => bstInsert(a, v)); items = a; }
  const layout = (root) => { const nodes = [], edges = []; let i = 0; const go = (n, depth) => { if (!n) return null; const l = go(n.l, depth + 1); const me = { v: n.v, x: i++, y: depth }; nodes.push(me); const r = go(n.r, depth + 1); if (l) edges.push([me, l]); if (r) edges.push([me, r]); return me; }; go(root, 0); return { nodes, edges }; };
  const treeSvg = (nodes, edges) => { const W = 600, n = Math.max(nodes.length, 1), dx = Math.min(54, (W - 40) / n), maxY = Math.max(0, ...nodes.map((x) => x.y)); const H = 60 + maxY * 62; const P = (o) => [20 + o.x * dx + dx / 2, 30 + o.y * 62]; return h('svg', { viewBox: `0 0 ${Math.max(W, 40 + n * dx)} ${H}`, class: 'vz-svg' }, edges.map(([a, b]) => { const [x1, y1] = P(a), [x2, y2] = P(b); return h('line', { x1, y1, x2, y2, stroke: '#c9cdea', 'stroke-width': 2 }); }), nodes.map((o) => { const [x, y] = P(o); const on = hl.includes(o.v); return [h('circle', { cx: x, cy: y, r: 19, fill: on ? '#4f46e5' : '#fff', stroke: '#4f46e5', 'stroke-width': 2.5 }), h('text', { x, y: y + 5, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 700, fill: on ? '#fff' : '#2a2f45' }, o.v)]; })); };
  const heapTree = () => { const nodes = items.map((v, i) => ({ v, i })); const lv = (i) => Math.floor(Math.log2(i + 1)); const W = 600; const per = {}; nodes.forEach((o) => { o.y = lv(o.i); per[o.y] = (per[o.y] || 0); }); nodes.forEach((o) => { const cnt = 2 ** o.y; const idx = o.i - (2 ** o.y - 1); o.px = W * (idx + 0.5) / cnt; o.py = 30 + o.y * 62; }); const maxY = Math.max(0, ...nodes.map((o) => o.y)); return h('svg', { viewBox: `0 0 ${W} ${60 + maxY * 62}`, class: 'vz-svg' }, nodes.filter((o) => o.i > 0).map((o) => { const p = nodes[(o.i - 1) >> 1]; return h('line', { x1: p.px, y1: p.py, x2: o.px, y2: o.py, stroke: '#c9cdea', 'stroke-width': 2 }); }), nodes.map((o) => [h('circle', { cx: o.px, cy: o.py, r: 19, fill: hl.includes(o.i) ? '#4f46e5' : '#fff', stroke: '#4f46e5', 'stroke-width': 2.5 }), h('text', { x: o.px, y: o.py + 5, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 700, fill: hl.includes(o.i) ? '#fff' : '#2a2f45' }, o.v)])); };
  const draw = () => {
    if (kind === 'stack') view.replaceChildren(h('div', { class: 'vz-stack' }, ...items.map((v, i) => cell(v, i === items.length - 1 ? 'top' : '')).reverse()), h('div', { class: 'vz-sub' }, items.length ? tr('viz_top_hl', 'top is highlighted') : tr('viz_empty', 'empty')));
    else if (kind === 'queue') view.replaceChildren(h('div', { class: 'vz-queue' }, h('span', { class: 'vz-ptr' }, tr('viz_front', 'front')), ...items.map((v) => cell(v)), h('span', { class: 'vz-ptr' }, tr('viz_back_ptr', 'back'))));
    else if (kind === 'list') view.replaceChildren(h('div', { class: 'vz-queue' }, h('span', { class: 'vz-ptr' }, tr('viz_head', 'head')), ...items.flatMap((v, i) => [cell(v), h('span', { class: 'vz-arrow' }, '\u2192')]), h('span', { class: 'vz-ptr' }, tr('viz_null', 'null'))));
    else if (kind === 'bst') { const { nodes, edges } = layout(tree()); view.replaceChildren(treeSvg(nodes, edges), order.length ? h('div', { class: 'vz-sub' }, tr('viz_visited', 'Visited: ') + order.join(', ')) : ''); }
    else view.replaceChildren(heapTree(), h('div', { class: 'vz-sub' }, tr('viz_as_array', 'As array: [') + items.join(', ') + ']  ' + tr('viz_as_array_parent', '(parent is always smaller than its children)')));
  };
  const say = (t) => { note.textContent = t; };
  const v = () => Number(inp.value);
  const act = {
    push: () => { if (items.length < 12) { items.push(v()); say(T('viz_stk_push', 'push({v}) puts it on top.', { v: v() })); } },
    pop: () => { if (items.length) { const x = items.pop(); say(T('viz_stk_pop', 'pop() removed {v}, the most recent item (last in, first out).', { v: x })); } else say(tr('viz_stack_empty', 'Stack is empty.')); },
    enq: () => { if (items.length < 12) { items.push(v()); say(T('viz_stk_enq', 'enqueue({v}) adds at the back.', { v: v() })); } },
    deq: () => { if (items.length) { const x = items.shift(); say(T('viz_stk_deq', 'dequeue() removed {v}, the oldest item (first in, first out).', { v: x })); } else say(tr('viz_queue_empty', 'Queue is empty.')); },
    app: () => { if (items.length < 12) { items.push(v()); say(T('viz_stk_app', 'Appended {v} at the tail.', { v: v() })); } },
    pre: () => { items.unshift(v()); items = items.slice(0, 12); say(T('viz_stk_pre', 'Prepended {v}: new head, old head becomes next.', { v: v() })); },
    rem: () => { const i = items.indexOf(v()); if (i >= 0) { items.splice(i, 1); say(T('viz_stk_rem', 'Removed {v}: its neighbours now link to each other.', { v: v() })); } else say(T('viz_stk_notin', '{v} is not in the list.', { v: v() })); },
    badd: () => { if (items.length < 12 && !items.includes(v())) { items.push(v()); say(T('viz_stk_badd', 'Inserted {v}: go left if smaller, right if larger, until a free spot.', { v: v() })); } },
    hadd: () => { if (items.length < 12) { items.push(v()); siftUp(items, items.length - 1); say(T('viz_stk_hadd', 'Inserted {v} at the end then moved it up while smaller than its parent.', { v: v() })); } },
    hpop: () => { if (items.length) { const m = items[0]; const last = items.pop(); if (items.length) { items[0] = last; siftDown(items, 0); } say(T('viz_stk_hpop', 'Removed the minimum {v}; the last item moved to the root and sank down.', { v: m })); } },
  };
  const run = (k) => () => { hl = []; order = []; act[k](); draw(); ctx.changed(); };
  const trav = (k) => () => { const t = tree(); const out = []; const go = (n) => { if (!n) return; if (k === 'pre') out.push(n.v); go(n.l); if (k === 'in') out.push(n.v); go(n.r); if (k === 'post') out.push(n.v); }; go(t); order = out; let i = 0; const step = () => { hl = out.slice(0, i + 1); draw(); if (++i < out.length) setTimeout(step, 450); }; if (out.length) step(); say({ pre: tr('viz_preorder_note', 'Pre-order: node, left, right.'), in: tr('viz_inorder_note', 'In-order: left, node, right. On a BST this gives sorted order.'), post: tr('viz_postorder_note', 'Post-order: left, right, node.') }[k]); };
  const set = { stack: [[tr('viz_push', 'Push'), 'push'], [tr('viz_pop', 'Pop'), 'pop']], queue: [[tr('viz_enqueue', 'Enqueue'), 'enq'], [tr('viz_dequeue', 'Dequeue'), 'deq']], list: [[tr('viz_append', 'Append'), 'app'], [tr('viz_prepend', 'Prepend'), 'pre'], [tr('viz_remove_value', 'Remove value'), 'rem']], bst: [[tr('viz_insert', 'Insert'), 'badd']], heap: [[tr('viz_insert', 'Insert'), 'hadd'], [tr('viz_extract_min', 'Extract min'), 'hpop']] }[kind];
  const bar = h('div', { class: 'vz-bar' }, inp, ...set.map(([l, k]) => btn(l, run(k), 'vz-b')));
  if (kind === 'bst') bar.append(btn(tr('viz_preorder', 'Pre-order'), trav('pre'), 'vz-b'), btn(tr('viz_inorder', 'In-order'), trav('in'), 'vz-b'), btn(tr('viz_postorder', 'Post-order'), trav('post'), 'vz-b'));
  el.append(h('div', { class: 'vz' }, h('div', { class: 'vz-title' }, d.title || { stack: tr('viz_struct_stack', 'Stack'), queue: tr('viz_struct_queue', 'Queue'), list: tr('viz_struct_list', 'Linked list'), bst: tr('viz_struct_bst', 'Binary search tree'), heap: tr('viz_struct_heap', 'Min-heap') }[kind]), view, note, bar)); draw(); say(d.prompt || hint(d, tr('viz_try_ops', 'Try the operations.')));
  return { get: () => items, set: (s) => { if (Array.isArray(s)) { items = s.map(Number); draw(); } }, summary: () => ({ size: items.length }) };
}
