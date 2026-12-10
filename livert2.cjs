const puppeteer = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const AID = process.argv[2] || '86d6434d';
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const p = await b.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e).slice(0, 160)));
  await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await p.goto('https://ia-demo-host.onrender.com/a/' + AID, { waitUntil: 'domcontentloaded' });
  await sleep(3000);
  const build = await p.evaluate(() => document.querySelector('meta[name=ia-build]')?.content);
  await p.evaluate(() => { const n = document.querySelector('#nm'); n.value = 'RetLive146b'; n.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#st').click(); });
  await sleep(4500);
  for (let i = 0; i < 12; i++) {
    if (await p.$('button.opt')) break;
    const ok = await p.evaluate(() => { const c = document.querySelector('.nxt button'); if (!c) return false; c.click(); return true; });
    if (!ok) break;
    await sleep(1800);
  }
  const press = (w) => p.evaluate((words) => { const b = [...document.querySelectorAll('button')].find((x) => words.some((y) => x.innerText.trim().startsWith(y))); if (!b) return false; b.click(); return true; }, w);
  const pick = (i) => p.evaluate((n) => { const os = [...document.querySelectorAll('button.opt')]; if (!os[n]) return false; os[n].click(); return true; }, i);
  const snap = () => p.evaluate(() => ({ label: document.querySelector('#qbn')?.innerText || '', card: [...document.querySelectorAll('#flow .card')].pop()?.innerText.replace(/\s+/g, ' ') || '', btn: document.querySelector('.nxt button')?.innerText || '' }));
  const q1 = await snap();
  await pick(0); await sleep(500); await press(['Check']); await sleep(2000);
  await press(['Pick another']); await sleep(900);
  await pick(3); await sleep(500); await press(['Check']); await sleep(2800);
  await sleep(22000);
  const afterTwo = await snap();
  const gateState = await p.evaluate(() => { const b = document.querySelector('.nxt button'); return { disabled: b ? b.disabled : null, txt: b ? b.innerText : '' }; });
  await p.screenshot({ path: '/tmp/shots/live146-gate.png' });
  await p.screenshot({ path: '/tmp/shots/live144-reteach.png' });
  await press(['Continue']); await sleep(2500);
  const next = await snap();
  await p.screenshot({ path: '/tmp/shots/live144-fresh.png' });
  console.log(JSON.stringify({ build, q1, afterTwo, gateState, next, errs }, null, 1));
  await b.close();
})();
