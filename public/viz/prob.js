import { h, btn, fmt } from './core.js';
const presets = {
  coin: { labels: ['Heads', 'Tails'], probs: [0.5, 0.5], title: 'Flip a coin' },
  die: { labels: ['1', '2', '3', '4', '5', '6'], probs: Array(6).fill(1 / 6), title: 'Roll a die' },
  two_dice: { labels: ['2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'], probs: [1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1].map((x) => x / 36), title: 'Roll two dice and add' },
};
export function mount(el, d, ctx) {
  let spec = presets[d.experiment];
  if (!spec) {
    const labels = (d.outcomes || ['A', 'B']).map(String).slice(0, 10); let p = (d.probs || []).map(Number);
    if (p.length !== labels.length || p.some((x) => !(x >= 0)) || Math.abs(p.reduce((a, b) => a + b, 0) - 1) > 0.02) p = labels.map(() => 1 / labels.length);
    spec = { labels, probs: p, title: d.title || 'Spinner' };
  }
  const k = spec.labels.length; let counts = Array(k).fill(0);
  const roll = () => { if (d.experiment === 'two_dice') return Math.floor(Math.random() * 6) + Math.floor(Math.random() * 6); let r = Math.random(), a = 0; for (let i = 0; i < k; i++) { a += spec.probs[i]; if (r < a) return i; } return k - 1; };
  const chart = h('div', { class: 'vz-hist' }); const note = h('div', { class: 'vz-note' }); const last = h('div', { class: 'vz-last' });
  const draw = () => {
    const n = counts.reduce((a, b) => a + b, 0); const mx = Math.min(1, Math.max(Math.max(...spec.probs) * 1.5, ...counts.map((c) => (n ? (c / n) * 1.12 : 0)), 0.05));
    chart.replaceChildren(...spec.labels.map((l, i) => { const f = n ? counts[i] / n : 0; return h('div', { class: 'vz-hcol' }, h('div', { class: 'vz-hbox' }, h('div', { class: 'vz-hfill', style: `height:${f / mx * 100}%` }), h('div', { class: 'vz-htheory', style: `bottom:${spec.probs[i] / mx * 100}%` })), h('span', { class: 'vz-val' }, l), h('span', { class: 'vz-sub' }, n ? fmt(f * 100, 1) + '%' : 'expect ' + fmt(spec.probs[i] * 100, 0) + '%')); }));
    note.textContent = n ? `${n} trial${n === 1 ? '' : 's'}. The dark line on each column is the theoretical chance (${spec.labels.map((l, i) => `${l}: ${fmt(spec.probs[i] * 100, 1)}%`).join(', ')}). More trials bring the bars closer to the lines.` : 'Run some trials. The dark line on each column is the theoretical chance.';
  };
  const run = (n) => { let lastI = 0; for (let t = 0; t < n; t++) { lastI = roll(); counts[lastI]++; } last.textContent = 'Last result: ' + spec.labels[lastI]; draw(); ctx.changed(); };
  const root = h('div', { class: 'vz' }, h('div', { class: 'vz-title' }, spec.title), chart, last, note,
    h('div', { class: 'vz-bar' }, btn('Run 1', () => run(1), 'vz-b'), btn('Run 10', () => run(10), 'vz-b'), btn('Run 100', () => run(100), 'vz-b'), btn('Run 1000', () => run(1000), 'vz-b'), btn('Reset', () => { counts = Array(k).fill(0); last.textContent = ''; draw(); ctx.changed(); })));
  el.append(root); draw();
  return { get: () => ({ counts }), set: (s) => { if (s && Array.isArray(s.counts) && s.counts.length === k) { counts = s.counts.map(Number); draw(); } }, summary: () => ({ trials: counts.reduce((a, b) => a + b, 0) }) };
}
