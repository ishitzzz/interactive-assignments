const puppeteer = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const AID = process.argv[2], W = +process.argv[3], OUT = process.argv[4];
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const p = await b.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
  await p.setViewport({ width: W, height: W > 800 ? 900 : 844, isMobile: W < 800, hasTouch: W < 800 });
  await p.goto('http://localhost:3450/pv/' + AID + '?key=gZ15jH8TjfPjIW8hb2xIMPzm', { waitUntil: 'networkidle2' });
  await sleep(1800);
  await p.screenshot({ path: OUT + '-intro.png' });
  await p.evaluate(() => document.getElementById('st')?.click());
  await sleep(1200);
  let found = null;
  for (let i = 0; i < 12; i++) {
    const has = await p.evaluate(() => document.querySelectorAll('.opt').length);
    if (has) { found = i; break; }
    await p.evaluate(() => document.getElementById('nx')?.click()); await sleep(400);
  }
  await p.evaluate(() => document.querySelectorAll('.opt')[0].click());
  await sleep(500);
  const txt = await p.evaluate(() => document.querySelector('.card').innerText.replace(/\s+/g, ' ').slice(0, 220));
  const visible = await p.evaluate(() => { const c = document.querySelector('.card'); const r = c.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), color: getComputedStyle(c).color }; });
  await p.screenshot({ path: OUT + '-q.png' });
  // next sim card
  for (let i = 0; i < 12; i++) {
    const sim = await p.evaluate(() => !!document.querySelector('iframe.pvsim'));
    if (sim) break;
    await p.evaluate(() => document.getElementById('nx')?.click()); await sleep(400);
  }
  await sleep(2500);
  const simInfo = await p.evaluate(() => { const f = document.querySelector('iframe.pvsim'); return f ? { src: f.getAttribute('src'), w: Math.round(f.getBoundingClientRect().width) } : null; });
  await p.screenshot({ path: OUT + '-sim.png' });
  console.log(JSON.stringify({ W, txt, visible, simInfo, errs }));
  await b.close();
})();
