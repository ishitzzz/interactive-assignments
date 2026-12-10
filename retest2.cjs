const puppeteer = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const p = await b.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e).slice(0, 160)));
  await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await p.goto('http://localhost:3450/a/demo0001', { waitUntil: 'networkidle2' });
  await sleep(1500);
  await p.evaluate(() => { const n = document.querySelector('#nm'); n.value = 'RetTest2'; n.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#st').click(); });
  await sleep(3500);
  for (let i = 0; i < 10; i++) {
    if (await p.$('button.opt')) break;
    const ok = await p.evaluate(() => { const c = document.querySelector('.nxt button'); if (!c) return false; c.click(); return true; });
    if (!ok) break;
    await sleep(1500);
  }
  const snap = () => p.evaluate(() => ({ label: document.querySelector('#qbn')?.innerText || '', card: [...document.querySelectorAll('#flow .card')].pop()?.innerText.replace(/\s+/g, ' ') || '', btn: document.querySelector('.nxt button')?.innerText || '', opts: document.querySelectorAll('button.opt').length }));
  const before = await snap();
  const press = (words) => p.evaluate((w) => { const b = [...document.querySelectorAll('button')].find((x) => w.some((y) => x.innerText.trim().startsWith(y))); if (!b) return false; b.click(); return true; }, words);
  const pick = (i) => p.evaluate((n) => { const os = [...document.querySelectorAll('button.opt')]; if (!os[n]) return false; os[n].click(); return true; }, i);
  const wrongTwice = async () => {
    await pick(0); await sleep(400);
    await press(['Check', 'जाँच']); await sleep(1800);
    await press(['Pick another', 'दूसरा विकल्प']); await sleep(800);
    await pick(1); await sleep(400);
    await press(['Check', 'जाँच']); await sleep(2400);
  };
  await wrongTwice();
  const afterTwo = await snap();
  await p.screenshot({ path: '/tmp/shots/reteach-card.png' });
  await p.evaluate(() => { const c = document.querySelector('.nxt button'); if (c) c.click(); }); await sleep(2200);
  const afterCard = await snap();
  await p.screenshot({ path: '/tmp/shots/reteach-next.png' });
  console.log(JSON.stringify({ before, afterTwo, afterCard, errs }, null, 1));
  await b.close();
})();
