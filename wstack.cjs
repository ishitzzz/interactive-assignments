const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE || 'http://localhost:3450';
const AID = process.env.AID || 'stackhi';
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  const log = [];
  await p.goto(`${BASE}/a/${AID}`, { waitUntil: 'networkidle2' });
  await new Promise((r) => setTimeout(r, 800));
  const nameIn = await p.$('#nm');
  if (nameIn) { await nameIn.type('StackWalk' + Math.floor(Math.random() * 900 + 100)); const btn = await p.$('#go'); if (btn) await p.evaluate((e) => e.click(), btn); await new Promise((r) => setTimeout(r, 1600)); }
  log.push('FLOW0 ' + (await p.evaluate(() => (document.querySelector('#flow') || {}).innerText || '').then((t) => t.replace(/\s+/g, ' ').slice(0, 300))));
  const click = (re) => p.evaluate((src) => {
    const rx = new RegExp(src, 'i');
    const els = [...document.querySelectorAll('#flow button, #flow a.btn, .vz-bar button, button.btn')].filter((e) => e.offsetParent !== null && !e.disabled);
    const t = els.find((e) => rx.test(e.textContent || ''));
    if (t) { t.click(); return t.textContent.trim().slice(0, 30); }
    return null;
  }, re.source);
  for (let i = 0; i < 14; i++) {
    const st = await p.evaluate(() => {
      const t = (s) => { const e = document.querySelector(s); return e ? e.textContent.trim().slice(0, 90) : null; };
      return { fin: !!document.querySelector('#fin'), finText: document.querySelector('#fin') ? document.querySelector('#fin').innerText.replace(/\s+/g, ' ').slice(0, 400) : null, qb: t('#qbn'), vz: !!document.querySelector('.vz'), vzTitle: t('.vz-title'), btns: [...document.querySelectorAll('.vz-bar button')].map((x) => x.textContent.trim()), note: t('.vz-note'), skipHidden: (document.querySelector('#qbs') || {}).hidden, flow: (document.querySelector('#flow') || {}).innerText ? document.querySelector('#flow').innerText.replace(/\s+/g, ' ').slice(0, 120) : null };
    });
    log.push(i + ' ' + JSON.stringify(st));
    if (st.vz && !log.some((x) => x.startsWith('SHOT'))) { await p.screenshot({ path: '/tmp/shots/stackhi-390.png' }); log.push('SHOT'); }
    if (st.fin) { await p.screenshot({ path: '/tmp/shots/stackhi-finish-390.png' }); break; }
    let did = null;
    if (st.skipHidden === false) did = await click(/skip|छोड़/);
    if (!did) did = await click(/continue|next|start|got it|आगे|ठीक/);
    if (!did) did = await click(/./);
    log.push('  click ' + did);
    if (!did) break;
    await new Promise((r) => setTimeout(r, 900));
  }
  console.log(log.join('\n'));
  await b.close();
})();
