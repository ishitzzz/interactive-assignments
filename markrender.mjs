import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
import { askMarks, acceptMarks } from './lib/marks.js';
const HI = { evaporation: 'वाष्पीकरण', condensation: 'संघनन', precipitation: 'वर्षण', runoff: 'अपवाह' };
const EN = { evaporation: 'Evaporation', condensation: 'Condensation', precipitation: 'Precipitation', runoff: 'Runoff' };
const ask = await askMarks('/tmp/shots/blank.jpg', 9000);
const marks = acceptMarks(ask.parts);
console.log('vision ms', ask.ms, 'raw parts', (ask.parts || []).length, 'accepted', marks.length, JSON.stringify(marks.map((m) => [m.part, m.box.map((n) => +n.toFixed(2))])));
fs.writeFileSync('/tmp/marks.json', JSON.stringify({ ms: ask.ms, marks }));
const W = 312, H = 220, b64 = 'data:image/jpeg;base64,' + fs.readFileSync('/tmp/shots/blank.jpg').toString('base64');
// pill sits just outside its box, leader from pill edge to box centre
const card = (L) => {
  const pills = marks.map((m) => {
    const [x0, y0, x1, y1] = m.box; const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const left = cx > 0.55 ? x0 - 0.02 : x1 + 0.02;
    const lx = Math.max(0.10, Math.min(0.90, left)), ly = Math.max(0.08, Math.min(0.92, y0 + 0.02));
    return { ...m, lx, ly, cx, cy };
  });
  const lines = pills.map((p) => `<line x1="${(p.lx * W).toFixed(1)}" y1="${(p.ly * H).toFixed(1)}" x2="${(p.cx * W).toFixed(1)}" y2="${(p.cy * H).toFixed(1)}"/>`).join('');
  const dots = pills.map((p) => `<circle cx="${(p.cx * W).toFixed(1)}" cy="${(p.cy * H).toFixed(1)}" r="3"/>`).join('');
  const tags = pills.map((p) => `<b style="left:${(p.lx * W).toFixed(1)}px;top:${(p.ly * H).toFixed(1)}px">${L[p.part]}</b>`).join('');
  return `<div class="card"><div class="frame"><img src="${b64}"><svg class="ld" viewBox="0 0 ${W} ${H}">${lines}${dots}</svg>${tags}</div></div>`;
};
const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:10px;background:#fff;font-family:system-ui,'Noto Sans Devanagari'}
.card{width:${W}px;margin:0 0 16px}.frame{position:relative;width:${W}px;height:${H}px;border-radius:10px;overflow:hidden;background:#8ed6de}
.frame img{width:100%;height:100%;display:block}svg.ld{position:absolute;inset:0;width:100%;height:100%}
svg.ld line{stroke:#0c1a2c;stroke-width:1.2}svg.ld circle{fill:#0c1a2c;stroke:#fff;stroke-width:1.2}
.frame b{position:absolute;transform:translate(-50%,-50%);background:#0c1a2c;color:#fff;font:600 11px/1 system-ui,'Noto Sans Devanagari';padding:3px 6px;border-radius:999px;white-space:nowrap;border:1px solid rgba(255,255,255,.9)}
h4{font:600 11px system-ui;margin:0 0 6px}</style><h4>vision marks, hindi</h4>${card(HI)}<h4>vision marks, english</h4>${card(EN)}`;
fs.writeFileSync('/tmp/mark.html', html);
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 560, deviceScaleFactor: 2 });
await p.goto('file:///tmp/mark.html', { waitUntil: 'networkidle0' });
await p.screenshot({ path: '/tmp/shots/marks-vision-390.png', fullPage: true });
await b.close();
