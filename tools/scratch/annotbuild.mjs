import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
const b64 = 'data:image/jpeg;base64,' + fs.readFileSync('/tmp/shots/blank.jpg').toString('base64');
const W = 312, H = 220;                 // frame at 390 viewport; source aspect 1.414, no crop
// callout: label pill at (lx,ly) fraction, leader to target (tx,ty) fraction
const calls = [
  { en: 'Condensation', hi: 'संघनन', lx: 0.235, ly: 0.115, tx: 0.365, ty: 0.285 },
  { en: 'Precipitation', hi: 'वर्षण', lx: 0.205, ly: 0.315, tx: 0.30, ty: 0.39 },
  { en: 'Evaporation', hi: 'वाष्पीकरण', lx: 0.795, ly: 0.70, tx: 0.925, ty: 0.565 },
];
const card = (lang) => {
  const lines = calls.map((c) => `<line x1="${(c.lx * W).toFixed(1)}" y1="${(c.ly * H).toFixed(1)}" x2="${(c.tx * W).toFixed(1)}" y2="${(c.ty * H).toFixed(1)}"/>`).join('');
  const dots = calls.map((c) => `<circle cx="${(c.tx * W).toFixed(1)}" cy="${(c.ty * H).toFixed(1)}" r="3"/>`).join('');
  const pills = calls.map((c) => `<b style="left:${(c.lx * W).toFixed(1)}px;top:${(c.ly * H).toFixed(1)}px">${lang === 'hi' ? c.hi : c.en}</b>`).join('');
  return `<div class="card"><div class="frame"><img src="${b64}">
<svg class="ld" viewBox="0 0 ${W} ${H}">${lines}${dots}</svg>${pills}</div>
<p class="cap">${lang === 'hi' ? 'समुद्र गरम होता है: वाष्प ऊपर उठती है, बादल बनते हैं और बारिश लौटती है।' : 'Warm the sea: vapour rises, forms clouds, and falls back as rain.'}</p></div>`;
};
const html = `<!doctype html><meta charset="utf-8"><style>
body{margin:0;padding:10px;background:#fff;font-family:system-ui,'Noto Sans Devanagari',sans-serif}
.card{width:${W}px;margin:0 0 22px}
.frame{position:relative;width:${W}px;height:${H}px;border-radius:10px;overflow:hidden;background:#8ed6de}
.frame img{width:100%;height:100%;display:block}
svg.ld{position:absolute;inset:0;width:100%;height:100%}
svg.ld line{stroke:#0c1a2c;stroke-width:1.2;stroke-linecap:round}
svg.ld circle{fill:#0c1a2c;stroke:#fff;stroke-width:1.2}
.frame b{position:absolute;transform:translate(-50%,-50%);background:#0c1a2c;color:#fff;font:600 11px/1 system-ui,'Noto Sans Devanagari';
 padding:3px 6px;border-radius:999px;white-space:nowrap;border:1px solid rgba(255,255,255,.9);box-shadow:0 1px 3px rgba(0,0,0,.35)}
.cap{margin:6px 0 0;font:400 12px/1.35 system-ui;color:#111}
h4{font:600 11px system-ui;margin:0 0 6px}
</style><h4>hindi callouts</h4>${card('hi')}<h4>english callouts</h4>${card('en')}`;
fs.writeFileSync('/tmp/annot3.html', html);
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 700, deviceScaleFactor: 2 });
await p.goto('file:///tmp/annot3.html', { waitUntil: 'networkidle0' });
await p.screenshot({ path: '/tmp/shots/callouts-390.png', fullPage: true });
await b.close();
console.log('ok');
