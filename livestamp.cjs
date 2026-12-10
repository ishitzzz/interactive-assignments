const puppeteer = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const p = await b.newPage();
  const logs = [];
  p.on('console', (m) => { const t = m.text(); if (t.startsWith('[ia]')) logs.push(t); });
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  await p.goto('https://ia-demo-host.onrender.com/a/stackhi?build=1', { waitUntil: 'networkidle2' });
  await sleep(1200);
  await p.screenshot({ path: '/tmp/shots/stamp-badge-390.png' });
  const badge = await p.evaluate(() => { const e = document.querySelector('.ia-build'); return e ? e.textContent : null; });
  const meta = await p.evaluate(() => { const m = document.querySelector('meta[name="ia-build"]'); return m ? m.outerHTML : null; });
  await p.$eval('#nm', (e) => (e.value = 'Stamp138'));
  await p.click('#st');
  await sleep(2000);
  const notes = [];
  for (let i = 0; i < 14; i++) {
    const st = await p.evaluate(() => {
      const cards = [...document.querySelectorAll('#flow .card')];
      const c = cards[cards.length - 1];
      if (!c) return { none: true };
      const viz = c.querySelector('.vz');
      return { hasViz: !!viz, title: (c.querySelector('.vz-title') || {}).textContent || '', note: (c.querySelector('.vz-note') || {}).textContent || '', card: c.innerText.replace(/\s+/g, ' ').slice(0, 140) };
    });
    if (st.none) break;
    if (st.hasViz) {
      notes.push({ title: st.title, note: st.note });
      if (/स्टैक/.test(st.title)) {
        await p.evaluate(() => { const b = [...document.querySelectorAll('.vz-bar button')].find((x) => /डालें/.test(x.textContent)); if (b) b.click(); });
        await sleep(400);
        notes.push({ after_push: await p.evaluate(() => (document.querySelector('.vz-note') || {}).textContent || '') });
        await p.evaluate(() => { const c = [...document.querySelectorAll('#flow .card')]; if (c.length) c[c.length - 1].scrollIntoView({ block: 'center' }); });
        await sleep(300);
        await p.screenshot({ path: '/tmp/shots/stamp-stack-card-390.png' });
      }
      if (/सॉर्ट|बबल/.test(st.title)) {
        await p.evaluate(() => { const b = [...document.querySelectorAll('.vz-bar button')].find((x) => /आगे/.test(x.textContent)); if (b) { b.click(); b.click(); b.click(); } });
        await sleep(400);
        notes.push({ algo_after_next: await p.evaluate(() => (document.querySelector('.vz-note') || {}).textContent || '') });
        await p.evaluate(() => { const c = [...document.querySelectorAll('#flow .card')]; if (c.length) c[c.length - 1].scrollIntoView({ block: 'center' }); });
        await sleep(300);
        await p.screenshot({ path: '/tmp/shots/stamp-algo-card-390.png' });
      }
    }
    const moved = await p.evaluate(() => {
      const cards = [...document.querySelectorAll('#flow .card')];
      const c = cards[cards.length - 1];
      const pick = (sel) => [...c.querySelectorAll(sel)].filter((x) => x.offsetParent && !x.disabled);
      const sk = pick('button.skip'); if (sk.length) { sk[0].click(); return 'skip'; }
      const cont = [...document.querySelectorAll('button')].filter((x) => x.offsetParent && !x.disabled && /Continue|आगे/.test(x.innerText));
      if (cont.length) { cont[cont.length - 1].click(); return 'cont'; }
      return '';
    });
    if (!moved) break;
    await sleep(1400);
  }
  console.log(JSON.stringify({ badge, meta, logs, notes }, null, 1));
  await b.close();
})();
