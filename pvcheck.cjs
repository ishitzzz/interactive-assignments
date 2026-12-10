const puppeteer = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const p = await b.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
  await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await p.goto('http://localhost:3450/pv/abdba3ab?key=gZ15jH8TjfPjIW8hb2xIMPzm', { waitUntil: 'networkidle2' });
  await sleep(1500);
  const intro = await p.evaluate(() => document.getElementById('app').innerText.replace(/\s+/g, ' ').slice(0, 200));
  await p.evaluate(() => document.getElementById('st').click());
  await sleep(800);
  const card1 = await p.evaluate(() => document.querySelector('.card').innerText.replace(/\s+/g, ' ').slice(0, 160));
  for (let i = 0; i < 8; i++) { const q = await p.evaluate(() => document.querySelectorAll('.opt').length); if (q) break; await p.evaluate(() => document.getElementById('nx').click()); await sleep(300); }
  const qtext = await p.evaluate(() => document.querySelector('.card').innerText.replace(/\s+/g, ' ').slice(0, 200));
  await p.evaluate(() => document.querySelectorAll('.opt')[0].click());
  await sleep(400);
  const ans = await p.evaluate(() => document.getElementById('ansnote').innerText.replace(/\s+/g, ' ').slice(0, 200));
  await p.screenshot({ path: '/tmp/shots/preview-local.png' });
  console.log(JSON.stringify({ intro, card1, qtext, ans, errs }, null, 1));
  await b.close();
})();
