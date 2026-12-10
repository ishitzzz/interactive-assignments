import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
import { cardCSS, cardHTML, cropFor } from './lib/card.js';
const parts = JSON.parse(fs.readFileSync('/tmp/gem.json', 'utf8')).parts;
// Gemini returns [ymin,xmin,ymax,xmax] on 0-1000; card wants [x0,y0,x1,y1] normalised
const marks = parts.map((p) => {
  const [ymin, xmin, ymax, xmax] = p.box.map((n) => n / 1000);
  return { part: p.part, box: [xmin, ymin, xmax, ymax], lx: 0.2, ly: 0.1 };
});
// pills: put each one near its box, on the side with room
marks.forEach((m) => { m.lx = Math.max(0.14, Math.min(0.86, (m.box[0] + m.box[2]) / 2)); m.ly = Math.max(0.08, m.box[1] - 0.09); });
const crop = cropFor(marks, 1.414, 0.06);
console.log('crop', JSON.stringify(Object.fromEntries(Object.entries(crop).map(([k, v]) => [k, +v.toFixed(3)]))));
const b64 = 'data:image/jpeg;base64,' + fs.readFileSync('/tmp/shots/wc-c1.jpg').toString('base64');
const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:10px;background:#fff;font-family:system-ui,'Noto Sans Devanagari'}${cardCSS()}</style>`
  + cardHTML({ imgSrc: b64, marks, labels: { evaporation: 'वाष्पीकरण', condensation: 'संघनन', precipitation: 'वर्षण' }, caption: 'समुद्र गरम होता है: वाष्प ऊपर उठती है, बादल बनते हैं और बारिश लौटती है।', crop, srcAspect: 960 / 608 });
fs.writeFileSync('/tmp/gemcard.html', html);
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 320, deviceScaleFactor: 2 });
await p.goto('file:///tmp/gemcard.html', { waitUntil: 'networkidle0' });
await p.screenshot({ path: '/tmp/shots/gem-card-390.png', fullPage: true });
await b.close();
console.log('ok');
