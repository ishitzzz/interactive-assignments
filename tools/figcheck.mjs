// Run the figure gate over the image blocks of live lessons, measuring label widths in the real
// drawing font at phone width. Usage: node tools/figcheck.mjs 3218843b,bf85cdd6
import puppeteer from 'puppeteer-core';
import { checkFigureBlock } from '../lib/figcheck.mjs';

const BASE = process.env.IA_BASE || 'https://ia-demo-host.onrender.com';
const ids = (process.argv[2] || '').split(',').filter(Boolean);
if (!ids.length) { console.error('give one or more lesson ids'); process.exit(2); }

const br = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'], headless: 'new' });
const page = await br.newPage();
// The legend font is the one the student page uses for a label span.
const FONT = process.env.IA_FIG_FONT || '700 15px Lato, system-ui, sans-serif';
await page.setViewport({ width: 390, height: 900 });
const measure = async (text) => page.evaluate(([t, f]) => {
  const c = document.createElement('canvas').getContext('2d');
  c.font = f;
  return c.measureText(t).width;
}, [text, FONT]);

for (const id of ids) {
  const res = await fetch(`${BASE}/api/assignments/${id}`);
  const lesson = await res.json();
  if (lesson.error) { console.log(id, 'unavailable:', lesson.error); continue; }
  const images = (lesson.blocks || []).filter((b) => b && b.type === 'image');
  console.log(`\n${id} — ${lesson.title || ''} (${images.length} figure block(s))`);
  for (const b of images) {
    const cache = new Map();
    const m = (t) => { if (!cache.has(t)) cache.set(t, 0); return cache.get(t); };
    const widths = {};
    for (const a of b.annotations || []) widths[a.label] = await measure(String(a.label || ''));
    const mm = (t) => widths[t] || 0;
    const r = checkFigureBlock(b, lesson, { measure: mm, width: 390 });
    console.log('  ' + (b.id || '?') + ' "' + (b.title || '') + '" -> ' + (r.problems.length ? 'REFUSED: ' + r.problems.join(' | ') : 'pass') + (r.problems.length ? '' : ' (' + (b.annotations || []).length + ' labels, widest ' + Math.round(Math.max(0, ...Object.values(widths))) + 'px in ' + FONT + ')'));
  }
}
await br.close();
