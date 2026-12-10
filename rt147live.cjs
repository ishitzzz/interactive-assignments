const puppeteer = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const AID = process.argv[2] || 'vizhi001', NAME = process.argv[3] || 'RetPh147a';
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const p = await b.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await p.goto('https://ia-demo-host.onrender.com/a/' + AID, { waitUntil: 'domcontentloaded' }); await sleep(4000);
  await p.evaluate((n) => { const x = document.querySelector('#nm'); x.value = n; x.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#st').click(); }, NAME);
  await sleep(6000);
  const press = (w) => p.evaluate((words) => { const btn = [...document.querySelectorAll('button')].find((x) => words.some((y) => x.innerText.trim().startsWith(y))); if (!btn) return false; btn.click(); return true; }, w);
  const pick = (i) => p.evaluate((n) => { const os = [...document.querySelectorAll('button.opt')]; if (!os[n]) return false; os[n].click(); return true; }, i);
  for (let i = 0; i < 24; i++) { if (await p.$('button.opt')) break; await p.evaluate(() => { const c = document.querySelector('.nxt button'); if (c) c.click(); }); await sleep(1600); }
  const q1 = await p.evaluate(() => ({ stem: [...document.querySelectorAll('button.opt')].map((o) => o.innerText.trim().slice(0, 30)) }));
  await pick(0); await sleep(400); await press(['Check']); await sleep(4000);
  await press(['Pick another']); await sleep(700); await pick(3); await sleep(400); await press(['Check']); await sleep(1200);
  const meas = () => p.evaluate(() => {
    const card = [...document.querySelectorAll('#flow .card')].pop();
    const btn = document.querySelector('.nxt button');
    const svg = card ? card.querySelector('svg') : null;
    const r = card ? card.getBoundingClientRect() : null;
    return { txt: card ? card.innerText.replace(/\s+/g, ' ').slice(0, 260) : '', txtLen: card ? card.innerText.replace(/\s+/g, ' ').length : 0, svg: !!svg, svgH: svg ? Math.round(svg.getBoundingClientRect().height) : 0, cardH: r ? Math.round(r.height) : 0, cardBottom: r ? Math.round(r.bottom) : 0, btn: btn ? btn.innerText.trim() : '', disabled: btn ? btn.disabled : null, btnBottom: btn ? Math.round(btn.getBoundingClientRect().bottom) : 0, vh: window.innerHeight, scroll: document.documentElement.scrollHeight };
  });
  const frames = [];
  for (let i = 0; i < 24; i++) { const m = await meas(); frames.push(m); if (m.svg) break; await sleep(4000); }
  const firstCard = frames.find((f) => f.txtLen > 40);
  const last = frames[frames.length - 1];
  await p.screenshot({ path: '/tmp/shots/live147-card-390.png' });
  await press(['Continue']); await sleep(2500);
  const next = await meas();
  console.log(JSON.stringify({ q1, firstCard, last, next, frames: frames.length, errs }, null, 1));
  await b.close();
})();
