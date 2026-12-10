import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 460, deviceScaleFactor: 2 });
for (const [tag, q] of [['hi', 'u=30&t=75'], ['min', 'u=5&t=5'], ['mid', 'u=15&t=45']]) {
  await p.goto('http://localhost:3451/gtest.html?' + q, { waitUntil: 'networkidle0' });
  await p.waitForFunction('window.__done === true', { timeout: 5000 }).catch(() => {});
  await p.screenshot({ path: '/tmp/shots/graph-' + tag + '-390.png', fullPage: true });
}
await b.close();
console.log('ok');
