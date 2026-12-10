import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
const css = fs.readFileSync('/home/sandbox/ia/public/style.css', 'utf8');
const make = async (mod, data, out) => {
  const html = `<!doctype html><meta charset="utf-8"><style>${css}
  body{margin:0;background:#fff;width:312px;font-family:system-ui,'Noto Sans Devanagari'}
  .vz{width:312px !important}</style>
  <div id="root"></div><script type="module">
  import { mount } from '/home/sandbox/ia/public/viz/${mod}.js';
  const el = document.getElementById('root');
  const strings = { viz_parts_shaded: 'Parts shaded ', viz_equal_parts: 'Equal parts ' };
  mount(el, ${JSON.stringify(data)}, { strings: () => strings, changed: () => {} });
  window.__done = true;
  </script>`;
  const f = '/tmp/draw-' + mod + '.html';
  fs.writeFileSync(f, html);
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const p = await b.newPage();
  await p.setViewport({ width: 312, height: 260, deviceScaleFactor: 2 });
  await p.goto('file://' + f, { waitUntil: 'networkidle0' });
  await p.waitForFunction('window.__done === true', { timeout: 5000 }).catch(() => {});
  const el = await p.$('#root');
  await el.screenshot({ path: out });
  await b.close();
  return out;
};
await make('frac', { mode: 'bar', fractions: [[1, 2], [2, 4]], title: 'Equivalent fractions' }, '/tmp/shots/draw-frac.png');
console.log('frac done');
