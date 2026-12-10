import { h, btn, shuffle, esc } from './core.js';

export function framesFor(alg, input) {
  const a = input.slice(); const n = a.length; const F = [];
  const push = (marks, note, extra = {}) => F.push({ a: a.slice(), marks: { ...marks }, note, cmp: extra.cmp ?? 0, swp: extra.swp ?? 0 });
  let cmp = 0, swp = 0;
  const sortedFrom = (i) => { const m = {}; for (let k = i; k < n; k++) m[k] = 'sorted'; return m; };
  if (alg === 'bubble') {
    push({}, tr('viz_algo_bubble_note', 'Start. Compare neighbours and swap them if the left one is bigger.'));
    for (let i = 0; i < n - 1; i++) {
      let swapped = false;
      for (let j = 0; j < n - 1 - i; j++) {
        cmp++; push({ [j]: 'cmp', [j + 1]: 'cmp', ...sortedFrom(n - i) }, T('viz_algo_cmp', 'Compare {a} and {b}.', { a: a[j], b: a[j + 1] }), { cmp, swp });
        if (a[j] > a[j + 1]) { [a[j], a[j + 1]] = [a[j + 1], a[j]]; swp++; swapped = true; push({ [j]: 'swap', [j + 1]: 'swap', ...sortedFrom(n - i) }, T('viz_algo_swap_bigger', '{a} is bigger than {b}, so they swap.', { a: a[j + 1], b: a[j] }), { cmp, swp }); }
      }
      push(sortedFrom(n - i - 1), T('viz_algo_pass_done', 'Pass {n} done. The largest value of the unsorted part is now in its final place.', { n: i + 1 }), { cmp, swp });
      if (!swapped) break;
    }
    push(sortedFrom(0), tr('viz_algo_sorted_swaps', 'No more swaps needed. Sorted.'), { cmp, swp });
  } else if (alg === 'insertion') {
    push({ 0: 'sorted' }, T('viz_algo_insert_start', 'The first item is a sorted part of size 1. Insert each next item into the sorted part.'));
    for (let i = 1; i < n; i++) {
      let j = i; const key = a[i];
      push({ [i]: 'pivot', ...Object.fromEntries([...Array(i).keys()].map((k) => [k, 'sorted'])) }, T('viz_algo_take_place', 'Take {v} and find its place in the sorted part on the left.', { v: key }), { cmp, swp });
      while (j > 0) {
        cmp++; push({ [j]: 'cmp', [j - 1]: 'cmp' }, T('viz_algo_cmp', 'Compare {a} and {b}.', { a: a[j - 1], b: a[j] }), { cmp, swp });
        if (a[j - 1] > a[j]) { [a[j - 1], a[j]] = [a[j], a[j - 1]]; swp++; push({ [j]: 'swap', [j - 1]: 'swap' }, T('viz_algo_bigger_right', '{a} is bigger, so it moves one place right.', { a: a[j] }), { cmp, swp }); j--; } else break;
      }
      push(Object.fromEntries([...Array(i + 1).keys()].map((k) => [k, 'sorted'])), T('viz_algo_in_place', '{v} is in place. The sorted part has {n} items.', { v: key, n: i + 1 }), { cmp, swp });
    }
  } else if (alg === 'selection') {
    push({}, tr('viz_algo_selection_note', 'Find the smallest item in the unsorted part and put it first.'));
    for (let i = 0; i < n - 1; i++) {
      let m = i;
      for (let j = i + 1; j < n; j++) {
        cmp++; push({ [m]: 'pivot', [j]: 'cmp', ...Object.fromEntries([...Array(i).keys()].map((k) => [k, 'sorted'])) }, T('viz_algo_is_smaller', 'Is {a} smaller than the current minimum {m}?', { a: a[j], m: a[m] }), { cmp, swp });
        if (a[j] < a[m]) m = j;
      }
      if (m !== i) { [a[i], a[m]] = [a[m], a[i]]; swp++; push({ [i]: 'swap', [m]: 'swap', ...Object.fromEntries([...Array(i).keys()].map((k) => [k, 'sorted'])) }, T('viz_algo_swap_min', 'Swap the minimum {v} into position {n}.', { v: a[i], n: i + 1 }), { cmp, swp }); }
      push(Object.fromEntries([...Array(i + 1).keys()].map((k) => [k, 'sorted'])), T('viz_algo_pos_final', 'Position {n} is final.', { n: i + 1 }), { cmp, swp });
    }
    push(sortedFrom(0), tr('viz_sorted', 'Sorted.'), { cmp, swp });
  } else if (alg === 'merge') {
    push({}, T('viz_algo_merge_start', 'Split the list into halves until every piece has one item, then merge the pieces back in order.'));
    const rec = (lo, hi) => {
      if (hi - lo < 1) return;
      const mid = (lo + hi) >> 1; rec(lo, mid); rec(mid + 1, hi);
      const L = a.slice(lo, mid + 1), R = a.slice(mid + 1, hi + 1); let i = 0, j = 0, k = lo;
      const range = {}; for (let x = lo; x <= hi; x++) range[x] = 'dim';
      push({ ...range }, T('viz_algo_merge_pieces', 'Merge the sorted pieces [{l}] and [{r}].', { l: L.join(', '), r: R.join(', ') }), { cmp, swp });
      while (i < L.length && j < R.length) { cmp++; if (L[i] <= R[j]) a[k++] = L[i++]; else a[k++] = R[j++]; swp++; push({ ...range, [k - 1]: 'swap' }, T('viz_algo_take_smaller', 'Take the smaller front item, {v}.', { v: a[k - 1] }), { cmp, swp }); }
      while (i < L.length) { a[k++] = L[i++]; swp++; push({ ...range, [k - 1]: 'swap' }, T('viz_algo_copy_rest', 'Copy the rest: {v}.', { v: a[k - 1] }), { cmp, swp }); }
      while (j < R.length) { a[k++] = R[j++]; swp++; push({ ...range, [k - 1]: 'swap' }, T('viz_algo_copy_rest', 'Copy the rest: {v}.', { v: a[k - 1] }), { cmp, swp }); }
      const done = {}; for (let x = lo; x <= hi; x++) done[x] = 'sorted'; push(done, `Pieces merged into [${a.slice(lo, hi + 1).join(', ')}].`, { cmp, swp });
    };
    rec(0, n - 1); push(sortedFrom(0), tr('viz_sorted', 'Sorted.'), { cmp, swp });
  } else if (alg === 'quick') {
    push({}, T('viz_algo_quick_start', 'Pick a pivot (the last item), put smaller items on its left and bigger on its right, then repeat on each side.'));
    const fin = new Set();
    const mk = (extra) => { const m = {}; fin.forEach((k) => (m[k] = 'sorted')); return { ...m, ...extra }; };
    const rec = (lo, hi) => {
      if (lo > hi) return; if (lo === hi) { fin.add(lo); return; }
      const p = a[hi]; let i = lo;
      push(mk({ [hi]: 'pivot' }), T('viz_algo_pivot_move', 'Pivot is {p}. Move items smaller than {p} to the left.', { p }), { cmp, swp });
      for (let j = lo; j < hi; j++) {
        cmp++; push(mk({ [hi]: 'pivot', [j]: 'cmp', [i]: 'cmp' }), T('viz_algo_is_smaller_pivot', 'Is {a} smaller than the pivot {p}?', { a: a[j], p }), { cmp, swp });
        if (a[j] < p) { if (i !== j) { [a[i], a[j]] = [a[j], a[i]]; swp++; push(mk({ [hi]: 'pivot', [i]: 'swap', [j]: 'swap' }), T('viz_algo_swap_left', 'Yes. Swap it to the left side.'), { cmp, swp }); } i++; }
      }
      [a[i], a[hi]] = [a[hi], a[i]]; swp++; fin.add(i); push(mk({}), T('viz_algo_pivot_final', 'Put the pivot {p} in its final place, position {n}.', { p, n: i + 1 }), { cmp, swp });
      rec(lo, i - 1); rec(i + 1, hi);
    };
    rec(0, n - 1); push(sortedFrom(0), tr('viz_sorted', 'Sorted.'), { cmp, swp });
  } else if (alg === 'binary_search' || alg === 'linear_search') {
    return null;
  }
  return F;
}

export function searchFrames(alg, input, target) {
  const a = input.slice(); const n = a.length; const F = []; let cmp = 0;
  const push = (marks, note) => F.push({ a: a.slice(), marks, note, cmp, swp: 0 });
  if (alg === 'linear_search') {
    push({}, T('viz_algo_linear_start', 'Look for {t} by checking items one at a time from the left.', { t: target }));
    for (let i = 0; i < n; i++) { cmp++; push({ [i]: 'cmp' }, T('viz_algo_is_equal', 'Is {a} equal to {t}?', { a: a[i], t: target })); if (a[i] === target) { push({ [i]: 'found' }, T('viz_algo_found', 'Found {t} at position {n} after {c} comparisons.', { t: target, n: i + 1, c: cmp })); return F; } }
    push({}, T('viz_algo_not_found', '{t} is not in the list. It took {c} comparisons.', { t: target, c: cmp })); return F;
  }
  let lo = 0, hi = n - 1;
  push({}, T('viz_algo_binary_start', 'The list is sorted. Look for {t} by checking the middle and discarding half each time.', { t: target }));
  while (lo <= hi) {
    const mid = (lo + hi) >> 1; cmp++;
    const m = {}; for (let k = 0; k < n; k++) if (k < lo || k > hi) m[k] = 'dim'; m[mid] = 'cmp';
    push(m, T('viz_algo_range', 'Range is positions {lo} to {hi}. Middle is {m}. Compare with {t}.', { lo: lo + 1, hi: hi + 1, m: a[mid], t: target }));
    if (a[mid] === target) { push({ ...m, [mid]: 'found' }, (cmp === 1 ? T('viz_algo_found_one', 'Found {t} at position {n} after 1 comparison.', { t: target, n: mid + 1 }) : T('viz_algo_found', 'Found {t} at position {n} after {c} comparisons.', { t: target, n: mid + 1, c: cmp }))); return F; }
    if (a[mid] < target) { push(m, T('viz_algo_discard_left', '{a} is smaller than {t}, so discard the left half.', { a: a[mid], t: target })); lo = mid + 1; } else { push(m, T('viz_algo_discard_right', '{a} is bigger than {t}, so discard the right half.', { a: a[mid], t: target })); hi = mid - 1; }
  }
  push(Object.fromEntries(a.map((_, k) => [k, 'dim'])), T('viz_algo_not_found', '{t} is not in the list. It took {c} comparisons.', { t: target, c: cmp })); return F;
}

let STR = null;
const tr = (k, dflt) => String((STR && STR[k]) || dflt);
const T = (k, dflt, vars) => { let x = tr(k, dflt); for (const a in (vars || {})) x = x.split('{' + a + '}').join(String(vars[a])); return x; };
const NAMES = () => ({ bubble: tr('viz_algo_bubble', 'Bubble sort'), insertion: tr('viz_algo_insertion', 'Insertion sort'), selection: tr('viz_algo_selection', 'Selection sort'), merge: tr('viz_algo_merge', 'Merge sort'), quick: tr('viz_algo_quick', 'Quick sort'), binary_search: tr('viz_algo_binary', 'Binary search'), linear_search: tr('viz_algo_linear', 'Linear search') });
export function mount(el, d, ctx) {
  STR = (ctx && ctx.strings && ctx.strings()) || null;

  const NAMESM = NAMES();
  const alg = d.algorithm in NAMESM ? d.algorithm : 'bubble';
  const isSearch = alg.endsWith('_search');
  let arr = (d.array || [5, 2, 9, 1, 7, 3]).map(Number).slice(0, 14);
  if (alg === 'binary_search') arr.sort((x, y) => x - y);
  let target = d.target !== undefined ? Number(d.target) : arr[Math.floor(arr.length / 2)];
  let frames, i = 0, timer = null, speed = 5;
  const build = () => { frames = isSearch ? searchFrames(alg, arr, target) : framesFor(alg, arr); i = Math.min(i, frames.length - 1); };
  build();
  const bars = h('div', { class: 'vz-bars' });
  const note = h('div', { class: 'vz-note' });
  const stat = h('div', { class: 'vz-stat' });
  const prog = h('input', { type: 'range', min: 0, max: frames.length - 1, value: 0, 'aria-label': tr('viz_step', 'Step') });
  const progV = h('span', { class: 'vz-val' }, '1 / ' + frames.length);
  const playB = btn(tr('viz_play', 'Play'), () => (timer ? stop() : play()), 'vz-b');
  const draw = () => {
    const f = frames[i]; const max = Math.max(...arr, 1);
    bars.replaceChildren(...f.a.map((v, k) => h('div', { class: 'vz-col' }, h('div', { class: 'vz-bar-fill m-' + (f.marks[k] || 'n'), style: `height:${Math.max(6, v / max * 100)}%` }), h('span', { class: 'vz-val' }, v), isSearch && f.marks[k] === 'cmp' ? h('span', { class: 'vz-ptr' }, '^') : null)));
    note.textContent = f.note; stat.textContent = tr('viz_step_of', 'Step {n} of {t}').replace('{n}', i + 1).replace('{t}', frames.length) + ' \u00b7 ' + tr('viz_cmp', 'Comparisons {n}').replace('{n}', f.cmp) + (isSearch ? '' : ' \u00b7 ' + tr('viz_moves', 'Moves {n}').replace('{n}', f.swp));
    prog.max = frames.length - 1; prog.value = i; progV.textContent = (i + 1) + ' / ' + frames.length; prog.setAttribute('aria-valuetext', (i + 1) + ' / ' + frames.length);
  };
  const stop = () => { clearInterval(timer); timer = null; playB.textContent = tr('viz_play', 'Play'); };
  const play = () => { if (i >= frames.length - 1) i = 0; playB.textContent = tr('viz_pause', 'Pause'); timer = setInterval(() => { if (i >= frames.length - 1) { stop(); return; } i++; draw(); }, 1100 - speed * 95); draw(); };
  const go = (n) => { stop(); i = Math.max(0, Math.min(frames.length - 1, n)); draw(); ctx.changed(); };
  prog.oninput = () => { go(Number(prog.value)); progV.textContent = (Number(prog.value) + 1) + ' / ' + frames.length; prog.setAttribute('aria-valuetext', (Number(prog.value) + 1) + ' / ' + frames.length); };
  const sp = h('input', { type: 'range', min: 1, max: 10, value: speed, 'aria-label': tr('viz_speed', 'Speed'), oninput: () => { speed = Number(sp.value); spV.textContent = String(speed); sp.setAttribute('aria-valuetext', String(speed)); if (timer) { stop(); play(); } } });
  const spV = h('span', { class: 'vz-val' }, String(speed));
  sp.setAttribute('aria-valuetext', String(speed));
  const tIn = h('input', { type: 'number', value: target, class: 'vz-num', 'aria-label': tr('viz_value_to_find', 'Value to find'), onchange: () => { target = Number(tIn.value); i = 0; stop(); build(); draw(); ctx.changed(); } });
  const newB = btn(tr('viz_new_list', 'New list'), () => { stop(); const len = arr.length; arr = Array.from({ length: len }, () => 1 + Math.floor(Math.random() * 40)); if (alg === 'binary_search') arr.sort((x, y) => x - y); if (isSearch) target = arr[Math.floor(Math.random() * arr.length)]; tIn.value = target; i = 0; build(); draw(); ctx.changed(); });
  const root = h('div', { class: 'vz vz-algo' },
    h('div', { class: 'vz-title' }, NAMESM[alg]), bars, note, stat,
    h('div', { class: 'vz-bar vz-bar-grid' }, btn(tr('viz_back', 'Back'), () => go(i - 1)), playB, btn(tr('viz_next', 'Next'), () => go(i + 1)), btn(tr('viz_reset', 'Reset'), () => go(0)), newB, isSearch ? h('label', { class: 'vz-inl' }, 'Find ', tIn) : null),
    h('div', { class: 'vz-bar vz-bar-sliders' }, h('label', { class: 'vz-inl' }, tr('viz_step', 'Step') + ' ', prog, progV), h('label', { class: 'vz-inl' }, tr('viz_speed', 'Speed') + ' ', sp, spV)));
  el.append(root); draw();
  return {
    get: () => ({ arr, target, i }),
    set: (s) => { if (!s || !Array.isArray(s.arr)) return; stop(); arr = s.arr; target = s.target ?? target; tIn.value = target; build(); i = Math.min(s.i || 0, frames.length - 1); draw(); },
    summary: () => ({ step: i, of: frames.length }),
  };
}
