const puppeteer = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const p = await b.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e).slice(0, 160)));
  await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await p.goto('http://localhost:3450/a/denom001', { waitUntil: 'networkidle2' });
  await sleep(1500);
  await p.evaluate(() => { const n = document.querySelector('#nm'); n.value = 'RetTest1'; n.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#st').click(); });
  await sleep(3500);
  for (let i = 0; i < 10; i++) {
    if (await p.$('button.opt')) break;
    const ok = await p.evaluate(() => { const c = document.querySelector('.nxt button'); if (!c) return false; c.click(); return true; });
    if (!ok) break;
    await sleep(1500);
  }
  const q1 = await p.evaluate(() => document.querySelector('#qbn')?.innerText || '');
  const stem1 = await p.evaluate(() => [...document.querySelectorAll('#flow .card')].pop()?.innerText.replace(/\s+/g, ' ').slice(0, 90) || '');
  const clickOpt = async (idx) => { await p.evaluate((i) => { const os = [...document.querySelectorAll('button.opt')]; (os[i] || os[0]).click(); }, idx); await sleep(500); await p.evaluate(() => document.querySelector('#qbc').click()); await sleep(1800); };
  await clickOpt(0);
  const fb1 = await p.evaluate(() => [...document.querySelectorAll('#flow .card')].pop()?.innerText.replace(/\s+/g, ' ').slice(-140) || '');
  await clickOpt(1);
  const fb2 = await p.evaluate(() => [...document.querySelectorAll('#flow .card')].pop()?.innerText.replace(/\s+/g, ' ').slice(-140) || '');
  await p.screenshot({ path: '/tmp/shots/retest-after2.png' });
  // advance to the card after the question
  await p.evaluate(() => { const c = document.querySelector('.nxt button'); if (c) c.click(); });
  await sleep(2200);
  const next1 = await p.evaluate(() => ({ card: [...document.querySelectorAll('#flow .card')].pop()?.innerText.replace(/\s+/g, ' ').slice(0, 400) || '', label: document.querySelector('#qbn')?.innerText || '' }));
  await p.screenshot({ path: '/tmp/shots/retest-reteach.png' });
  await p.evaluate(() => { const c = document.querySelector('.nxt button'); if (c) c.click(); });
  await sleep(2200);
  const next2 = await p.evaluate(() => ({ card: [...document.querySelectorAll('#flow .card')].pop()?.innerText.replace(/\s+/g, ' ').slice(0, 200) || '', label: document.querySelector('#qbn')?.innerText || '', opts: [...document.querySelectorAll('button.opt')].length }));
  await p.screenshot({ path: '/tmp/shots/retest-fresh.png' });
  console.log(JSON.stringify({ q1, stem1, fb1, fb2, next1, next2, errs }, null, 1));
  await b.close();
})();
