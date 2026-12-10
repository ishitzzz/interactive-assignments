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
        cmp++; push({ [j]: 'cmp', [j + 1]: 'cmp', ...sortedFrom(n - i) }, `Compare ${a[j]} and ${a[j + 1]}.`, { cmp, swp });
        if (a[j] > a[j + 1]) { [a[j], a[j + 1]] = [a[j + 1], a[j]]; swp++; swapped = true; push({ [j]: 'swap', [j + 1]: 'swap', ...sortedFrom(n - i) }, `${a[j + 1]} is bigger than ${a[j]}, so they swap.`, { cmp, swp }); }
      }
      push(sortedFrom(n - i - 1), `Pass ${i + 1} done. The largest value of the unsorted part is now in its final place.`, { cmp, swp });
      if (!swapped) break;
    }
    push(sortedFrom(0), tr('viz_algo_sorted_swaps', 'No more swaps needed. Sorted.'), { cmp, swp });
  } else if (alg === 'insertion') {
    push({ 0: 'sorted' }, 'The first item is a sorted part of size 1. Insert each next item into the sorted part.');
    for (let i = 1; i < n; i++) {
      let j = i; const key = a[i];
      push({ [i]: 'pivot', ...Object.fromEntries([...Array(i).keys()].map((k) => [k, 'sorted'])) }, `Take ${key} and find its place in the sorted part on the left.`, { cmp, swp });
      while (j > 0) {
        cmp++; push({ [j]: 'cmp', [j - 1]: 'cmp' }, `Compare ${a[j - 1]} and ${a[j]}.`, { cmp, swp });
        if (a[j - 1] > a[j]) { [a[j - 1], a[j]] = [a[j], a[j - 1]]; swp++; push({ [j]: 'swap', [j - 1]: 'swap' }, `${a[j]} is bigger, so it moves one place right.`, { cmp, swp }); j--; } else break;
      }
      push(Object.fromEntries([...Array(i + 1).keys()].map((k) => [k, 'sorted'])), `${key} is in place. The sorted part has ${i + 1} items.`, { cmp, swp });
    }
  } else if (alg === 'selection') {
    push({}, tr('viz_algo_selection_note', 'Find the smallest item in the unsorted part and put it first.'));
    for (let i = 0; i < n - 1; i++) {
      let m = i;
      for (let j = i + 1; j < n; j++) {
        cmp++; push({ [m]: 'pivot', [j]: 'cmp', ...Object.fromEntries([...Array(i).keys()].map((k) => [k, 'sorted'])) }, `Is ${a[j]} smaller than the current minimum ${a[m]}?`, { cmp, swp });
        if (a[j] < a[m]) m = j;
      }
      if (m !== i) { [a[i], a[m]] = [a[m], a[i]]; swp++; push({ [i]: 'swap', [m]: 'swap', ...Object.fromEntries([...Array(i).keys()].map((k) => [k, 'sorted'])) }, `Swap the minimum ${a[i]} into position ${i + 1}.`, { cmp, swp }); }
      push(Object.fromEntries([...Array(i + 1).keys()].map((k) => [k, 'sorted'])), `Position ${i + 1} is final.`, { cmp, swp });
    }
    push(sortedFrom(0), tr('viz_sorted', 'Sorted.'), { cmp, swp });
  } else if (alg === 'merge') {
    push({}, 'Split the list into halves until every piece has one item, then merge the pieces back in order.');
    const rec = (lo, hi) => {
      if (hi - lo < 1) return;
      const mid = (lo + hi) >> 1; rec(lo, mid); rec(mid + 1, hi);
      const L = a.slice(lo, mid + 1), R = a.slice(mid + 1, hi + 1); let i = 0, j = 0, k = lo;
      const range = {}; for (let x = lo; x <= hi; x++) range[x] = 'dim';
      push({ ...range }, `Merge the sorted pieces [${L.join(', ')}] and [${R.join(', ')}].`, { cmp, swp });
      while (i < L.length && j < R.length) { cmp++; if (L[i] <= R[j]) a[k++] = L[i++]; else a[k++] = R[j++]; swp++; push({ ...range, [k - 1]: 'swap' }, `Take the smaller front item, ${a[k - 1]}.`, { cmp, swp }); }
      while (i < L.length) { a[k++] = L[i++]; swp++; push({ ...range, [k - 1]: 'swap' }, `Copy the rest: ${a[k - 1]}.`, { cmp, swp }); }
      while (j < R.length) { a[k++] = R[j++]; swp++; push({ ...range, [k - 1]: 'swap' }, `Copy the rest: ${a[k - 1]}.`, { cmp, swp }); }
      const done = {}; for (let x = lo; x <= hi; x++) done[x] = 'sorted'; push(done, `Pieces merged into [${a.slice(lo, hi + 1).join(', ')}].`, { cmp, swp });
    };
    rec(0, n - 1); push(sortedFrom(0), tr('viz_sorted', 'Sorted.'), { cmp, swp });
  } else if (alg === 'quick') {
    push({}, 'Pick a pivot (the last item), put smaller items on its left and bigger on its right, then repeat on each side.');
    const fin = new Set();
    const mk = (extra) => { const m = {}; fin.forEach((k) => (m[k] = 'sorted')); return { ...m, ...extra }; };
    const rec = (lo, hi) => {
      if (lo > hi) return; if (lo === hi) { fin.add(lo); return; }
      const p = a[hi]; let i = lo;
      push(mk({ [hi]: 'pivot' }), `Pivot is ${p}. Move items smaller than ${p} to the left.`, { cmp, swp });
      for (let j = lo; j < hi; j++) {
        cmp++; push(mk({ [hi]: 'pivot', [j]: 'cmp', [i]: 'cmp' }), `Is ${a[j]} smaller than the pivot ${p}?`, { cmp, swp });
        if (a[j] < p) { if (i !== j) { [a[i], a[j]] = [a[j], a[i]]; swp++; push(mk({ [hi]: 'pivot', [i]: 'swap', [j]: 'swap' }), `Yes. Swap it to the left side.`, { cmp, swp }); } i++; }
      }
      [a[i], a[hi]] = [a[hi], a[i]]; swp++; fin.add(i); push(mk({}), `Put the pivot ${p} in its final place, position ${i + 1}.`, { cmp, swp });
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
    push({}, `Look for ${target} by checking items one at a time from the left.`);
    for (let i = 0; i < n; i++) { cmp++; push({ [i]: 'cmp' }, `Is ${a[i]} equal to ${target}?`); if (a[i] === target) { push({ [i]: 'found' }, `Found ${target} at position ${i + 1} after ${cmp} comparisons.`); return F; } }
    push({}, `${target} is not in the list. It took ${cmp} comparisons.`); return F;
  }
  let lo = 0, hi = n - 1;
  push({}, `The list is sorted. Look for ${target} by checking the middle and discarding half each time.`);
  while (lo <= hi) {
    const mid = (lo + hi) >> 1; cmp++;
    const m = {}; for (let k = 0; k < n; k++) if (k < lo || k > hi) m[k] = 'dim'; m[mid] = 'cmp';
    push(m, `Range is positions ${lo + 1} to ${hi + 1}. Middle is ${a[mid]}. Compare with ${target}.`);
    if (a[mid] === target) { push({ ...m, [mid]: 'found' }, `Found ${target} at position ${mid + 1} after ${cmp} comparison${cmp === 1 ? '' : 's'}.`); return F; }
    if (a[mid] < target) { push(m, `${a[mid]} is smaller than ${target}, so discard the left half.`); lo = mid + 1; } else { push(m, `${a[mid]} is bigger than ${target}, so discard the right half.`); hi = mid - 1; }
  }
  push(Object.fromEntries(a.map((_, k) => [k, 'dim'])), `${target} is not in the list. It took ${cmp} comparisons.`); return F;
}

let STR = null;
const tr = (k, dflt) => String((STR && STR[k]) || dflt);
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
  const playB = btn(tr('viz_play', 'Play'), () => (timer ? stop() : play()), 'vz-b');
  const draw = () => {
    const f = frames[i]; const max = Math.max(...arr, 1);
    bars.replaceChildren(...f.a.map((v, k) => h('div', { class: 'vz-col' }, h('div', { class: 'vz-bar-fill m-' + (f.marks[k] || 'n'), style: `height:${Math.max(6, v / max * 100)}%` }), h('span', { class: 'vz-val' }, v), isSearch && f.marks[k] === 'cmp' ? h('span', { class: 'vz-ptr' }, '^') : null)));
    note.textContent = f.note; stat.textContent = tr('viz_step_of', 'Step {n} of {t}').replace('{n}', i + 1).replace('{t}', frames.length) + ' \u00b7 ' + tr('viz_cmp', 'Comparisons {n}').replace('{n}', f.cmp) + (isSearch ? '' : ' \u00b7 ' + tr('viz_moves', 'Moves {n}').replace('{n}', f.swp));
    prog.max = frames.length - 1; prog.value = i;
  };
  const stop = () => { clearInterval(timer); timer = null; playB.textContent = tr('viz_play', 'Play'); };
  const play = () => { if (i >= frames.length - 1) i = 0; playB.textContent = tr('viz_pause', 'Pause'); timer = setInterval(() => { if (i >= frames.length - 1) { stop(); return; } i++; draw(); }, 1100 - speed * 95); draw(); };
  const go = (n) => { stop(); i = Math.max(0, Math.min(frames.length - 1, n)); draw(); ctx.changed(); };
  prog.oninput = () => go(Number(prog.value));
  const sp = h('input', { type: 'range', min: 1, max: 10, value: speed, 'aria-label': tr('viz_speed', 'Speed'), oninput: () => { speed = Number(sp.value); if (timer) { stop(); play(); } } });
  const tIn = h('input', { type: 'number', value: target, class: 'vz-num', 'aria-label': tr('viz_value_to_find', 'Value to find'), onchange: () => { target = Number(tIn.value); i = 0; stop(); build(); draw(); ctx.changed(); } });
  const newB = btn(tr('viz_new_list', 'New list'), () => { stop(); const len = arr.length; arr = Array.from({ length: len }, () => 1 + Math.floor(Math.random() * 40)); if (alg === 'binary_search') arr.sort((x, y) => x - y); if (isSearch) target = arr[Math.floor(Math.random() * arr.length)]; tIn.value = target; i = 0; build(); draw(); ctx.changed(); });
  const root = h('div', { class: 'vz vz-algo' },
    h('div', { class: 'vz-title' }, NAMESM[alg]), bars, note, stat,
    h('div', { class: 'vz-bar' }, btn(tr('viz_back', 'Back'), () => go(i - 1)), playB, btn(tr('viz_next', 'Next'), () => go(i + 1)), btn(tr('viz_reset', 'Reset'), () => go(0)), newB, isSearch ? h('label', { class: 'vz-inl' }, 'Find ', tIn) : null),
    h('div', { class: 'vz-bar' }, h('label', { class: 'vz-inl' }, tr('viz_step', 'Step') + ' ', prog), h('label', { class: 'vz-inl' }, tr('viz_speed', 'Speed') + ' ', sp)));
  el.append(root); draw();
  return {
    get: () => ({ arr, target, i }),
    set: (s) => { if (!s || !Array.isArray(s.arr)) return; stop(); arr = s.arr; target = s.target ?? target; tIn.value = target; build(); i = Math.min(s.i || 0, frames.length - 1); draw(); },
    summary: () => ({ step: i, of: frames.length }),
  };
}
