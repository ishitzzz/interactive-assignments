const puppeteer = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
  await p.goto('https://ia-demo-host.onrender.com/a/3a539319', { waitUntil: 'networkidle2' });
  await sleep(2500);
  await p.evaluate(() => { const n = document.querySelector('#nm'); n.value = 'Ver143'; n.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#st').click(); });
  await sleep(5000);
  let reached = false;
  for (let i = 0; i < 8; i++) {
    if (await p.$('#qbs')) { reached = true; break; }
    const ok = await p.evaluate(() => { const c = document.querySelector('.nxt button'); if (!c) return false; c.click(); return true; });
    if (!ok) break;
    await sleep(2200);
  }
  const before = await p.evaluate(() => document.querySelector('#qbn')?.innerText || 'no qbn');
  if (reached) { await p.evaluate(() => document.querySelector('#qbs').click()); await sleep(2500); }
  const after = await p.evaluate(() => document.querySelector('#qbn')?.innerText || 'no qbn');
  const build = await p.evaluate(() => document.querySelector('meta[name=ia-build]')?.content);
  await p.screenshot({ path: '/tmp/shots/live143-skip.png' });
  console.log(JSON.stringify({ build, reached, before, after, errs }));
  await b.close();
})();
