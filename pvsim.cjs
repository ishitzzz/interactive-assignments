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
  await sleep(1500);
  await p.evaluate(() => document.getElementById('st')?.click());
  await sleep(1000);
  let simShot = false, sim = null;
  for (let i = 0; i < 12; i++) {
    const s = await p.evaluate(() => { const f = document.querySelector('iframe.pvsim'); return f ? { src: f.getAttribute('src'), w: Math.round(f.getBoundingClientRect().width), h: Math.round(f.getBoundingClientRect().height) } : null; });
    if (s && !simShot) { await sleep(3500); sim = s; await p.screenshot({ path: OUT + '-sim.png' }); simShot = true; break; }
    await p.evaluate(() => document.getElementById('nx')?.click()); await sleep(500);
  }
  console.log(JSON.stringify({ W, sim, simShot, errs }));
  await b.close();
})();
