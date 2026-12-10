const puppeteer = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = 'http://localhost:3450';
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const p = await b.newPage();
  await p.setViewport({ width: 1265, height: 950 });
  const name = 'TchCheck' + Math.floor(Math.random() * 90 + 10);
  await p.goto(BASE + '/a/denom001?fresh=1', { waitUntil: 'networkidle2' });
  await sleep(800);
  await p.$eval('#nm', (e, n) => { e.value = n; e.dispatchEvent(new Event('input', { bubbles: true })); }, name);
  await p.click('#st');
  await sleep(2000);
  let didSkip = false;
  for (let i = 0; i < 40; i++) {
    const st = await p.evaluate(() => {
      const fin = document.querySelector('#fin');
      const c = document.querySelector('#flow .card:last-child');
      const opts = [...(c ? c.querySelectorAll('button.opt') : [])].filter((x) => x.offsetParent && !x.disabled);
      const qbc = document.querySelector('#qbc');
      const nxt = c ? [...c.querySelectorAll('.nxt button')].filter((x) => x.offsetParent && !x.disabled) : [];
      const sk = document.querySelector('#qbs');
      return { fin: !!fin, opts: opts.length, chkNext: !!(qbc && /next/.test(qbc.className)), nxt: nxt.length, skipOn: !!(sk && !sk.hidden && !sk.disabled) };
    });
    if (st.fin) break;
    if (st.nxt) { await p.evaluate(() => { const c = document.querySelector('#flow .card:last-child'); const x = [...c.querySelectorAll('.nxt button')].filter((y) => y.offsetParent && !y.disabled)[0]; if (x) x.click(); }); await sleep(1000); continue; }
    if (st.chkNext) { await p.evaluate(() => document.querySelector('#qbc').click()); await sleep(1000); continue; }
    if (st.opts && st.skipOn && !didSkip) { await p.evaluate(() => document.querySelector('#qbs').click()); didSkip = true; await sleep(1200); continue; }
    if (st.opts) {
      await p.evaluate(async () => {
        const c = document.querySelector('#flow .card:last-child');
        const o = [...c.querySelectorAll('button.opt')].filter((x) => x.offsetParent && !x.disabled)[0];
        if (o) { o.click(); await new Promise((r) => setTimeout(r, 250)); }
        const chk = document.querySelector('#qbc'); if (chk && !chk.hidden && !chk.disabled) chk.click();
        await new Promise((r) => setTimeout(r, 1100));
        const pick = [...document.querySelectorAll('button')].find((x) => /Pick another/.test(x.innerText) && x.offsetParent);
        if (pick) pick.click();
      });
      await sleep(400); continue;
    }
    const moved = await p.evaluate(() => { const g = [...document.querySelectorAll('button')].filter((x) => x.offsetParent && !x.disabled && /Continue/.test(x.innerText)); if (g.length) { g[g.length - 1].click(); return 1; } return 0; });
    if (!moved) break;
    await sleep(1000);
  }
  const fin = await p.evaluate(() => (document.querySelector('#fin') || {}).innerText || '');
  await p.goto(BASE + '/t/denom001?key=gk1', { waitUntil: 'networkidle2' });
  await sleep(2500);
  const row = await p.evaluate((n) => {
    const tr = [...document.querySelectorAll('tr')].find((x) => x.innerText.indexOf(n) >= 0);
    const heads = [...document.querySelectorAll('table.hm th')].map((x) => x.innerText.trim());
    const cells = tr ? [...tr.querySelectorAll('td')].map((x) => x.innerText.trim()) : [];
    const qheads = [...document.querySelectorAll('.card b')].map((x) => x.innerText.replace(/\s+/g, ' ').slice(0, 90)).filter((t) => /^Q\d/.test(t));
    return { heads, cells, qheads };
  }, name);
  await p.screenshot({ path: '/tmp/shots/teacher-skip-local.png' });
  console.log(JSON.stringify({ name, fin: fin.replace(/\s+/g, ' ').slice(0, 400), row }, null, 1));
  await b.close();
})();
