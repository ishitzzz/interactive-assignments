import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
import { cardCSS, cardHTML, SPEC } from './lib/card.js';
const b64 = (p, mime) => 'data:image/' + mime + ';base64,' + fs.readFileSync(p).toString('base64');
const HI = { evaporation: 'वाष्पीकरण', condensation: 'संघनन', precipitation: 'वर्षण', runoff: 'अपवाह' };
const EN = { evaporation: 'Evaporation', condensation: 'Condensation', precipitation: 'Precipitation', runoff: 'Runoff' };
// concept 1: water cycle, region crop showing evaporation only
const wc = [
  { part: 'evaporation', box: [0.86, 0.50, 0.99, 0.62], lx: 0.80, ly: 0.72 },
  { part: 'condensation', box: [0.30, 0.22, 0.55, 0.33], lx: 0.235, ly: 0.115 },
];
// concept 2: fractions, same chrome, different picture
const fr = [
  { part: 'evaporation', box: [0.10, 0.15, 0.35, 0.35], lx: 0.30, ly: 0.08 },
];
const cards = [
  cardHTML({ imgSrc: b64('/tmp/shots/blank.jpg', 'jpeg'), marks: wc, labels: EN, caption: 'Warm the sea: vapour rises, forms clouds, and falls back as rain.' }),
  cardHTML({ imgSrc: b64('/tmp/shots/blank.jpg', 'jpeg'), marks: wc, labels: HI, caption: 'समुद्र गरम होता है: वाष्प ऊपर उठती है, बादल बनते हैं और बारिश लौटती है।' }),
  cardHTML({ imgSrc: b64(process.cwd() + '/public/img/a6d679d4ccaa.png', 'png'), marks: fr, labels: EN, caption: 'Same value, different numbers: half and two quarters.' }),
  cardHTML({ imgSrc: b64(process.cwd() + '/public/img/a6d679d4ccaa.png', 'png'), marks: fr, labels: HI, caption: 'एक ही मान, अलग संख्याएँ: आधा और दो चौथाई।' }),
];
const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:10px;background:#fff;font-family:system-ui,'Noto Sans Devanagari'}${cardCSS()}
h4{font:600 11px system-ui;margin:0 0 6px}</style>` + cards.map((c, i) => `<h4>card ${i + 1}</h4>${c}`).join('');
fs.writeFileSync('/tmp/drift.html', html);
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 1150, deviceScaleFactor: 2 });
await p.goto('file:///tmp/drift.html', { waitUntil: 'networkidle0' });
await p.screenshot({ path: '/tmp/shots/drift-390.png', fullPage: true });
// chrome consistency: measure every pill and dot box and compare across cards
const measured = await p.evaluate(() => [...document.querySelectorAll('.frame')].map((f) => ({
  frame: [f.getBoundingClientRect().width, f.getBoundingClientRect().height],
  pills: [...f.querySelectorAll('b')].map((b) => { const r = b.getBoundingClientRect(); const cs = getComputedStyle(b); return { w: +r.width.toFixed(1), h: +r.height.toFixed(1), font: cs.font, bg: cs.backgroundColor, left: +r.left.toFixed(1) }; }),
  dots: [...f.querySelectorAll('circle')].map((c) => +c.getAttribute('r')),
})));
console.log(JSON.stringify(measured, null, 1));
await b.close();
