export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export function h(tag, attrs = {}, ...kids) {
  const ns = ['svg', 'g', 'path', 'circle', 'rect', 'line', 'text', 'polygon', 'polyline', 'ellipse'].includes(tag);
  const e = ns ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') e.setAttribute('class', v);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'text') e.textContent = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) if (k !== null && k !== undefined && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
export const fmt = (n, d = 2) => { const r = Math.round(n * 10 ** d) / 10 ** d; return String(Object.is(r, -0) ? 0 : r); };
export const COL = ['#4f46e5', '#db2777', '#0f9d6b', '#d97706', '#0891b2', '#7c3aed'];
export function controls(el, items) {
  const bar = h('div', { class: 'vz-bar' });
  for (const it of items) bar.append(it);
  el.append(bar); return bar;
}
export const btn = (label, onclick, cls = 'ghost', title) => h('button', { class: cls + ' vz-b', onclick, title }, label);
export function seededRand(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
