const puppeteer = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const AID = process.argv[2];
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const p = await b.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e).slice(0, 160)));
  await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await p.goto('https://ia-demo-host.onrender.com/a/' + AID, { waitUntil: 'domcontentloaded' });
  await sleep(2500);
  const build = await p.evaluate(() => document.querySelector('meta[name=ia-build]')?.content);
  const title = await p.evaluate(() => document.querySelector('h1')?.innerText || '');
  await p.evaluate(() => { const n = document.querySelector('#nm'); n.value = 'RegFresh143'; n.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#st').click(); });
  await sleep(4000);
  let first = '';
  for (let i = 0; i < 14; i++) {
    const s = await p.evaluate(() => { const c = document.querySelector('#flow .card'); return { opt: !!document.querySelector('button.opt'), nxt: !!document.querySelector('.nxt button'), t: c ? c.innerText.replace(/\s+/g, ' ').slice(0, 100) : '' }; });
    if (!first && s.t) first = s.t;
    if (s.opt) break;
    if (s.nxt) { await p.evaluate(() => document.querySelector('.nxt button').click()); await sleep(1800); continue; }
    break;
  }
  const q = await p.evaluate(() => ({ label: document.querySelector('#qbn')?.innerText || '', opts: [...document.querySelectorAll('button.opt')].map((o) => o.innerText.trim().slice(0, 30)) }));
  await p.evaluate(() => document.querySelector('button.opt').click());
  await sleep(600);
  const checkTxt = await p.evaluate(() => document.querySelector('#qbc')?.innerText || '');
  await p.evaluate(() => document.querySelector('#qbc').click());
  await sleep(2200);
  const fb = await p.evaluate(() => { const f = document.querySelector('.fb'); return { fb: f ? f.innerText.replace(/\s+/g, ' ').slice(0, 120) : '', next: document.querySelector('#qbc')?.innerText || '', label: document.querySelector('#qbn')?.innerText || '' }; });
  await p.screenshot({ path: '/tmp/shots/fresh143.png' });
  console.log(JSON.stringify({ build, title, first, q, checkTxt, fb, errs }, null, 1));
  await b.close();
})();
