import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
import { cardCSS, cardHTML } from './lib/card.js';
const css = fs.readFileSync(process.cwd() + '/public/style.css', 'utf8');
// render the app's own viz module at card width and screenshot only the diagram, not the controls
const shot = async (mod, data, sel, out) => {
  const html = `<!doctype html><meta charset="utf-8"><style>${css}
  body{margin:0;background:#fff;width:312px;font-family:system-ui,'Noto Sans Devanagari'}
  .vz{width:312px !important}</style><div id="root"></div>
  <script type="module">
  import { mount } from process.cwd() + '/public/viz/${mod}.js';
  mount(document.getElementById('root'), ${JSON.stringify(data)}, { strings: () => ({ viz_parts_shaded: 'Parts shaded ', viz_equal_parts: 'Equal parts ' }), changed: () => {} });
  window.__done = true;</script>`;
  const f = '/tmp/draw-' + mod + '.html'; fs.writeFileSync(f, html);
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const p = await b.newPage();
  await p.setViewport({ width: 312, height: 400, deviceScaleFactor: 2 });
  await p.goto('file://' + f, { waitUntil: 'networkidle0' });
  await p.waitForFunction('window.__done === true', { timeout: 5000 }).catch(() => {});
  const el = await p.$(sel);
  const box = await el.boundingBox();
  await el.screenshot({ path: out });
  await b.close();
  return box;
};
const box = await shot('frac', { mode: 'bar', fractions: [[1, 2], [2, 4]], title: 'Equivalent fractions' }, '.vz-fracs', '/tmp/shots/draw-fracs.png');
console.log('diagram box', JSON.stringify(box));
// drawing card: the diagram image in the same frame, no callouts, same caption
const b64 = 'data:image/png;base64,' + fs.readFileSync('/tmp/shots/draw-fracs.png').toString('base64');
const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:10px;background:#fff;font-family:system-ui,'Noto Sans Devanagari'}${cardCSS()}
.frame img{object-fit:contain;background:#fff}</style>`
  + cardHTML({ imgSrc: b64, marks: [], labels: {}, caption: 'Half and two quarters are the same amount.' });
fs.writeFileSync('/tmp/drawcard.html', html);
const b2 = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p2 = await b2.newPage();
await p2.setViewport({ width: 390, height: 300, deviceScaleFactor: 2 });
await p2.goto('file:///tmp/drawcard.html', { waitUntil: 'networkidle0' });
await p2.screenshot({ path: '/tmp/shots/drawcard-390.png', fullPage: true });
await b2.close();
console.log('ok');
