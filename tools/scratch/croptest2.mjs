import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { cardHTML, cardCSS } from './lib/card.js';
import puppeteer from 'puppeteer-core';
const SRC = '/tmp/shots/wc-c1.jpg', SA = 960 / 608;
const marks = [
  { part: 'evaporation', box: [0.245, 0.545, 0.31, 0.63], lx: 0.30, ly: 0.80 },
  { part: 'precipitation', box: [0.655, 0.13, 0.72, 0.30], lx: 0.60, ly: 0.10 },
];
const ocr = (c) => {
  execFileSync('python3', ['-c', `from PIL import Image
im=Image.open('${SRC}'); w,h=im.size; c=${JSON.stringify(c)}
im.crop((int(c['x0']*w),int(c['y0']*h),int((c['x0']+c['w'])*w),int((c['y0']+c['h'])*h))).save('/tmp/wc-ocr.png')`]);
  return execFileSync('tesseract', ['/tmp/wc-ocr.png', '-'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().split(/\s+/).filter((w) => /[a-z]{2,}/i.test(w)).length;
};
// least cropping: start at the largest aspect-correct window, shrink only while the frame is not clean
const pad = 0.06;
const x0 = Math.min(...marks.map((m) => m.box[0])) - pad, x1 = Math.max(...marks.map((m) => m.box[2])) + pad;
const y0 = Math.min(...marks.map((m) => m.box[1])) - pad, y1 = Math.max(...marks.map((m) => m.box[3])) + pad;
const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
const needW = x1 - x0, needH = y1 - y0;
const A = 1.414;
let best = null;
for (const scale of [1, 0.92, 0.84, 0.76, 0.68, 0.60, 0.52]) {
  let w = Math.max(needW, needH * A) * scale, h = w / A;
  if (w > 1) { w = 1; h = w / A; }
  const c = { x0: Math.max(0, Math.min(1 - w, cx - w / 2)), y0: Math.max(0, Math.min(1 - h, cy - h / 2)), w, h };
  const words = ocr(c);
  console.log('scale', scale, 'w', w.toFixed(3), 'ocr', words);
  if (words === 0) { best = c; break; }
}
if (!best) { console.log('NO CLEAN CROP'); process.exit(0); }
const b64 = 'data:image/jpeg;base64,' + fs.readFileSync(SRC).toString('base64');
const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:10px;background:#fff;font-family:system-ui,'Noto Sans Devanagari'}${cardCSS()}</style>`
  + cardHTML({ imgSrc: b64, marks, labels: { evaporation: 'Evaporation', precipitation: 'Precipitation' }, caption: 'Warm the sea: vapour rises and falls back as rain.', crop: best, srcAspect: SA });
fs.writeFileSync('/tmp/croptest2.html', html);
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 300, deviceScaleFactor: 2 });
await p.goto('file:///tmp/croptest2.html', { waitUntil: 'networkidle0' });
await p.screenshot({ path: '/tmp/shots/leastcrop-390.png', fullPage: true });
await b.close();
