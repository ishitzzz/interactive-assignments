import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
import { cardCSS, cardHTML } from './lib/card.js';
const b64 = (p) => 'data:image/png;base64,' + fs.readFileSync(p).toString('base64');
const HI = { evaporation: 'वाष्पीकरण', condensation: 'संघनन', precipitation: 'वर्षण' };
const EN = { evaporation: 'Evaporation', condensation: 'Condensation', precipitation: 'Precipitation' };
const marks = [
  { part: 'evaporation', box: [0.06, 0.26, 0.20, 0.44], lx: 0.30, ly: 0.62 },
  { part: 'precipitation', box: [0.84, 0.04, 0.99, 0.22], lx: 0.62, ly: 0.10 },
];
const cards = [
  cardHTML({ imgSrc: b64('/tmp/shots/wcx-a.png'), marks, labels: EN, caption: 'Warm the sea: vapour rises, cools into cloud, and falls back as rain.' }),
  cardHTML({ imgSrc: b64('/tmp/shots/wcx-a.png'), marks, labels: HI, caption: 'समुद्र गरम होता है: वाष्प ऊपर उठती है, ठंडी होकर बादल बनती है और बारिश बनकर लौटती है।' }),
];
const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:10px;background:#fff;font-family:system-ui,'Noto Sans Devanagari'}${cardCSS()}
h4{font:600 11px system-ui;margin:0 0 6px}</style><h4>category pick, cropped to the region, english</h4>${cards[0]}<h4>same, hindi</h4>${cards[1]}`;
fs.writeFileSync('/tmp/drift2.html', html);
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 620, deviceScaleFactor: 2 });
await p.goto('file:///tmp/drift2.html', { waitUntil: 'networkidle0' });
await p.screenshot({ path: '/tmp/shots/catpick3-390.png', fullPage: true });
await b.close();
console.log('ok');
