import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import { cardCSS, cardHTML } from './lib/card.js';
const b64 = (p) => 'data:image/jpeg;base64,' + fs.readFileSync(p).toString('base64');
const marks = [{ part: 'a', box: [0.3, 0.25, 0.6, 0.55], lx: 0.35, ly: 0.12 }];
// Fixture 1 is a genuine portrait canvas: the full landscape diagram scaled and padded,
// so every edge of the source is inside the frame. Nothing is cut to make it portrait.
const cards = [
  { kind: 'portrait', html: cardHTML({ imgSrc: b64('/tmp/shots/portrait-pad.jpg'), marks, labels: { a: 'संघनन' }, caption: 'जल का चक्र', lang: 'hi', srcAspect: 400 / 700, creditSite: 'teachmeanatomy.info', creditHref: 'https://teachmeanatomy.info/x' }) },
  { kind: 'landscape', html: cardHTML({ imgSrc: b64('/tmp/shots/wc-c1.jpg'), marks, labels: { a: 'Evaporation' }, caption: 'The water cycle', lang: 'en', srcAspect: 960 / 608, creditSite: 'openstax.org', creditHref: 'https://openstax.org/x' }) },
];
const html = `<!doctype html><meta charset="utf-8"><meta name=viewport content="width=390"><style>${cardCSS()} body{margin:0;padding:12px;background:#f4f6fa;font-family:system-ui}</style><body>${cards.map((c) => c.html).join('<div style="height:16px"></div>')}</body>`;
fs.writeFileSync('public/_card.html', html);
const browser = await puppeteer.launch({ executablePath: '/opt/google/chrome/chrome', args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 700, deviceScaleFactor: 2 });
await page.goto('http://localhost:3451/_card.html?v=' + Date.now(), { waitUntil: 'load' });
await new Promise((r) => setTimeout(r, 800));
const rows = await page.evaluate(() => [...document.querySelectorAll('.card')].map((card) => {
  const f = card.querySelector('.frame').getBoundingClientRect();
  const im = card.querySelector('.frame img');
  const i = im.getBoundingClientRect();
  const a = card.querySelector('.crd');
  return {
    frame: [Math.round(f.width), Math.round(f.height)],
    img: [Math.round(i.width), Math.round(i.height)],
    inside: { l: +(i.left - f.left).toFixed(1), t: +(i.top - f.top).toFixed(1), r: +(f.right - i.right).toFixed(1), b: +(f.bottom - i.bottom).toFixed(1) },
    natural: [im.naturalWidth, im.naturalHeight],
    renderedAspect: +(i.width / i.height).toFixed(3),
    naturalAspect: +(im.naturalWidth / im.naturalHeight).toFixed(3),
    credit: a ? { t: a.textContent, w: a.clientWidth, h: a.clientHeight } : null,
  };
}));
let fail = 0;
rows.forEach((r, n) => {
  const kind = cards[n].kind;
  const aspectOk = Math.abs(r.renderedAspect - r.naturalAspect) / r.naturalAspect < 0.02;
  // A letterboxed portrait must be fully inside the frame: every edge has non-negative slack.
  const contained = r.inside.l >= -0.5 && r.inside.t >= -0.5 && r.inside.r >= -0.5 && r.inside.b >= -0.5;
  const creditOk = !!r.credit && r.credit.w > 0 && r.credit.h <= 14;
  // Landscape is meant to crop and fill; portrait is meant to keep its whole aspect.
  const fills = Math.abs(r.img[0] - r.frame[0]) <= 1 && Math.abs(r.img[1] - r.frame[1]) <= 1;
  const pass = kind === 'portrait' ? aspectOk && contained && creditOk : fills && creditOk;
  if (!pass) fail++;
  console.log(kind, pass ? 'PASS' : 'FAIL', JSON.stringify({ ...r, aspectOk, contained, creditOk }));
});
await page.screenshot({ path: '/tmp/shots/cards-credit-390.png', fullPage: true });
await browser.close();
console.log(fail ? 'RESULT FAIL ' + fail : 'RESULT PASS 2');
process.exit(fail ? 1 : 0);
