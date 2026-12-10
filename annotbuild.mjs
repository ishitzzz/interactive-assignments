import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
const b64 = 'data:image/png;base64,' + fs.readFileSync('/home/sandbox/ia/public/img/46b61c6231bd.png').toString('base64');
// crop: keep sea on the left, all clouds, the mountains on the right
const X0 = 0.0, CW = 0.797;         // fraction of full width kept
const W = 312, H = 220;               // card frame at 390 viewport
const imgW = W / CW, imgH = imgW / 1.781, left = -X0 * imgW;
const marks = [
  { n: 1, x: 0.228, y: 0.325, hi: 'Evaporation', hn: 'वाष्पीकरण' },
  { n: 2, x: 0.655, y: 0.232, hi: 'Condensation', hn: 'संघनन' },
  { n: 3, x: 0.612, y: 0.343, hi: 'Precipitation', hn: 'वर्षण' },
  { n: 4, x: 0.782, y: 0.612, hi: 'Runoff', hn: 'अपवाह' },
];
const dots = marks.map((m) => `<i class="dot" style="left:${(m.x * W).toFixed(1)}px;top:${(m.y * H).toFixed(1)}px">${m.n}</i>`).join('');
const legend = (lang) => marks.map((m) => `<li><i>${m.n}</i>${lang === 'hi' ? m.hn : m.hi}</li>`).join('');
const html = `<!doctype html><meta charset="utf-8"><style>
body{margin:0;font-family:system-ui,'Noto Sans Devanagari',sans-serif;background:#fff;padding:10px}
.card{width:312px;margin:0 0 20px}
.frame{width:${W}px;height:${H}px;overflow:hidden;border-radius:10px;position:relative;background:#dbeafe}
.frame img{position:absolute;left:${left.toFixed(1)}px;top:0;width:${imgW.toFixed(1)}px;height:${imgH.toFixed(1)}px}
.dot{position:absolute;transform:translate(-50%,-50%);width:18px;height:18px;border-radius:50%;
 background:#0c1a2c;color:#fff;font:700 11px/18px system-ui;text-align:center;font-style:normal;
 border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.45)}
ul{list-style:none;margin:7px 0 0;padding:0;display:flex;flex-wrap:wrap;gap:4px 10px}
li{font:500 11px/1.3 system-ui;color:#111;display:flex;gap:4px;align-items:center}
li i{font-style:normal;background:#0c1a2c;color:#fff;width:14px;height:14px;border-radius:50%;
 font:700 9px/14px system-ui;text-align:center;flex:0 0 14px}
.cap{margin:6px 0 0;font:400 12px/1.35 system-ui;color:#111}
h4{font:600 11px system-ui;margin:0 0 6px}
</style>
<h4>english legend</h4>
<div class="card"><div class="frame"><img src="${b64}">${dots}</div>
<ul>${legend('en')}</ul>
<p class="cap">Warm the sea: vapour rises, cools into drops, and falls back as rain.</p></div>
<h4>hindi legend</h4>
<div class="card"><div class="frame"><img src="${b64}">${dots}</div>
<ul>${legend('hi')}</ul>
<p class="cap">समुद्र गरम होता है: वाष्प ऊपर उठती है, ठंडी होकर बूँदें बनती हैं और बारिश बनकर लौटती है।</p></div>
`;
fs.writeFileSync('/tmp/annot.html', html);
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 640, deviceScaleFactor: 2 });
await p.goto('file:///tmp/annot.html', { waitUntil: 'networkidle0' });
await p.screenshot({ path: '/tmp/shots/annot2-390.png', fullPage: true });
await b.close();
console.log('imgW', imgW.toFixed(1), 'imgH', imgH.toFixed(1), 'left', left.toFixed(1));
