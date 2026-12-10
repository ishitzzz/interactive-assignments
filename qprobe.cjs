const puppeteer = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const p = await b.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
  await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await p.goto('https://ia-demo-host.onrender.com/a/537b4133', { waitUntil: 'domcontentloaded' });
  await sleep(2500);
  await p.evaluate(() => { const n = document.querySelector('#nm'); n.value = 'RegProbe143'; n.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#st').click(); });
  await sleep(4000);
  for (let i = 0; i < 14; i++) {
    const s = await p.evaluate(() => ({ opt: !!document.querySelector('button.opt'), nxt: !!document.querySelector('.nxt button') }));
    if (s.opt) break;
    if (s.nxt) { await p.evaluate(() => document.querySelector('.nxt button').click()); await sleep(1800); continue; }
    break;
  }
  const before = await p.evaluate(() => ({ q: document.querySelector('#qbn')?.innerText || '', opts: [...document.querySelectorAll('button.opt')].map((o) => o.innerText.trim().slice(0, 40)), cls: document.body.className }));
  const want = '2';
  await p.evaluate((w) => { const o = [...document.querySelectorAll('button.opt')].find((x) => x.innerText.trim().startsWith(w)); (o || document.querySelector('button.opt')).click(); }, want);
  await sleep(2500);
  const after = await p.evaluate(() => ({ fb: [...document.querySelectorAll('.fb,.ok,.bad,.fbok,.fbad,[class*=fb]')].map((e) => e.className + ':' + e.innerText.replace(/\s+/g, ' ').slice(0, 80)), next: !!document.querySelector('#qbc'), nextTxt: document.querySelector('#qbc')?.innerText || '', optClasses: [...document.querySelectorAll('button.opt')].map((o) => o.className), cardText: [...document.querySelectorAll('#flow .card')].pop()?.innerText.replace(/\s+/g, ' ').slice(-160) || '' }));
  await p.screenshot({ path: '/tmp/shots/reg143-q.png' });
  console.log(JSON.stringify({ before, after, errs }, null, 1));
  await b.close();
})();
