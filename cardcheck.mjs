import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import { cardCSS, cardHTML } from './lib/card.js';
const b64 = (p) => 'data:image/jpeg;base64,' + fs.readFileSync(p).toString('base64');
const marks = [{ part: 'a', box: [0.3, 0.25, 0.6, 0.55], lx: 0.35, ly: 0.12 }];
const cards = [
  cardHTML({ imgSrc: b64('/tmp/shots/portrait.jpg'), marks, labels: { a: 'संघनन' }, caption: 'जल का चक्र', lang: 'hi', srcAspect: 300 / 520, creditSite: 'teachmeanatomy.info', creditHref: 'https://teachmeanatomy.info/x' }),
  cardHTML({ imgSrc: b64('/tmp/shots/wc-c1.jpg'), marks, labels: { a: 'Evaporation' }, caption: 'The water cycle', lang: 'en', srcAspect: 960 / 608, creditSite: 'openstax.org', creditHref: 'https://openstax.org/x' }),
];
const html = `<!doctype html><meta charset="utf-8"><meta name=viewport content="width=390"><style>${cardCSS()} body{margin:0;padding:12px;background:#f4f6fa;font-family:system-ui}</style><body>${cards.join('<div style="height:16px"></div>')}</body>`;
fs.writeFileSync('public/_card.html', html);
const browser = await puppeteer.launch({ executablePath: '/opt/google/chrome/chrome', args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 700, deviceScaleFactor: 2 });
await page.goto('http://localhost:3451/_card.html', { waitUntil: 'load' });
await new Promise((r) => setTimeout(r, 800));
const info = await page.evaluate(() => [...document.querySelectorAll('.crd')].map((a) => ({ t: a.textContent, w: a.clientWidth, lines: Math.round(a.clientHeight / 11) })));
console.log('credits', JSON.stringify(info));
await page.screenshot({ path: '/tmp/shots/cards-credit-390.png', fullPage: true });
await browser.close();
