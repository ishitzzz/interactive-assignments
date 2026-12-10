import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { cropFor, cardHTML, cardCSS } from './lib/card.js';
import puppeteer from 'puppeteer-core';
const SRC = '/tmp/shots/wc-c1.jpg';
const marks = [
  { part: 'evaporation', box: [0.245, 0.545, 0.31, 0.63], lx: 0.30, ly: 0.80 },
  { part: 'precipitation', box: [0.655, 0.40, 0.72, 0.50], lx: 0.60, ly: 0.14 },
];
// OCR the crop region itself; a non-zero word count means the crop is not clean
const ocrCrop = (crop) => {
  const out = '/tmp/wc-ocr.png';
  execFileSync('python3', ['-c', `from PIL import Image
im=Image.open('${SRC}'); w,h=im.size; c=${JSON.stringify(crop)}
im.crop((int(c['x0']*w),int(c['y0']*h),int((c['x0']+c['w'])*w),int((c['y0']+c['h'])*h))).save('${out}')`]);
  const txt = execFileSync('tesseract', [out, '-'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  return txt.split(/\s+/).filter((w) => /[a-z]{2,}/i.test(w)).length;
};
let chosen = null;
for (const margin of [0.10, 0.06, 0.03, 0.0]) {
  const c = cropFor(marks, 1.414, margin, 0.04);
  const words = ocrCrop(c);
  console.log('margin', margin, 'crop', JSON.stringify(Object.fromEntries(Object.entries(c).map(([k, v]) => [k, +v.toFixed(3)]))), 'ocrWords', words);
  if (words === 0) { chosen = c; break; }
}
if (!chosen) { console.log('NO CLEAN CROP'); process.exit(0); }
fs.writeFileSync('/tmp/crop.json', JSON.stringify(chosen));
const b64 = 'data:image/png;base64,' + fs.readFileSync(SRC).toString('base64');
const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:10px;background:#fff;font-family:system-ui,'Noto Sans Devanagari'}${cardCSS()}</style>`
  + cardHTML({ imgSrc: b64, marks, labels: { evaporation: 'Evaporation', precipitation: 'Precipitation' }, caption: 'Warm the sea: vapour rises and falls back as rain.', crop: chosen, srcAspect: 960 / 608 });
fs.writeFileSync('/tmp/croptest.html', html);
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 300, deviceScaleFactor: 2 });
await p.goto('file:///tmp/croptest.html', { waitUntil: 'networkidle0' });
await p.screenshot({ path: '/tmp/shots/cropfrommarks3-390.png', fullPage: true });
await b.close();
