const puppeteer = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  const stamp = await (await fetch('https://ia-demo-host.onrender.com/api/build')).json();
  const acts = [];
  p.on('request', (r) => { if (r.method() === 'POST' && /\/act$/.test(r.url())) { try { acts.push(JSON.parse(r.postData() || '{}')); } catch { acts.push({ raw: 1 }); } } });
  const name = 'S' + Math.floor(Math.random() * 9000 + 1000);
  await p.goto('https://ia-demo-host.onrender.com/a/3a539319?build=1', { waitUntil: 'networkidle2' });
  await sleep(1000);
  await p.$eval('#nm', (e, n) => { e.value = n; e.dispatchEvent(new Event('input', { bubbles: true })); }, name);
  await p.click('#st');
  await sleep(2500);
  const trail = [];
  let didSkip = false;
  for (let i = 0; i < 80; i++) {
    const st = await p.evaluate(() => {
      const fin = document.querySelector('#fin');
      const c = document.querySelector('#flow .card:last-child');
      const opts = [...(c ? c.querySelectorAll('button.opt') : [])].filter((x) => x.offsetParent && !x.disabled);
      const qbc = document.querySelector('#qbc');
      const nxt = c ? [...c.querySelectorAll('.nxt button')].filter((x) => x.offsetParent && !x.disabled) : [];
      const sk = document.querySelector('#qbs');
      return { fin: fin ? fin.innerText.replace(/\s+/g, ' ') : null, qb: (document.querySelector('#qbn') || {}).textContent || '', opts: opts.length, chk: !!(qbc && !qbc.hidden && !qbc.disabled), chkNext: !!(qbc && /next/.test(qbc.className)), nxt: nxt.length, skipOn: !!(sk && !sk.hidden && !sk.disabled), head: c ? (c.innerText || '').replace(/\s+/g, ' ').slice(0, 55) : '' };
    });
    if (st.fin) { trail.push({ FINISH: st.fin }); await p.screenshot({ path: '/tmp/shots/skip-finish.png' }); break; }
    if (st.nxt) {
      await p.evaluate(() => { const c = document.querySelector('#flow .card:last-child'); const b = [...c.querySelectorAll('.nxt button')].filter((x) => x.offsetParent && !x.disabled)[0]; if (b) b.click(); });
      trail.push({ i, act: 'CARD-CONTINUE', at: st.qb });
      await sleep(1200);
      continue;
    }
    if (st.chkNext) {
      await p.evaluate(() => document.querySelector('#qbc').click());
      trail.push({ i, act: 'NEXT', at: st.qb });
      await sleep(1200);
      continue;
    }
    if (st.opts && st.skipOn && !didSkip) {
      await p.evaluate(() => document.querySelector('#qbs').click());
      didSkip = true;
      trail.push({ i, act: 'SKIP', at: st.qb, head: st.head });
      await sleep(1400);
      continue;
    }
    if (st.opts) {
      const r = await p.evaluate(async () => {
        const c = document.querySelector('#flow .card:last-child');
        const o = [...c.querySelectorAll('button.opt')].filter((x) => x.offsetParent && !x.disabled)[0];
        if (!o) return null;
        const t = o.textContent; o.click();
        await new Promise((r) => setTimeout(r, 250));
        const chk = document.querySelector('#qbc'); if (chk && !chk.hidden && !chk.disabled) chk.click();
        await new Promise((r) => setTimeout(r, 1200));
        const pick = [...document.querySelectorAll('button')].find((x) => /Pick another/.test(x.innerText) && x.offsetParent);
        if (pick) { pick.click(); return { picked: t, verdict: 'wrong' }; }
        return { picked: t, verdict: 'ok' };
      });
      trail.push({ i, act: 'TRY', at: st.qb, r });
      await sleep(500);
      continue;
    }
    const moved = await p.evaluate(() => {
      const g = [...document.querySelectorAll('button')].filter((x) => x.offsetParent && !x.disabled && /Continue|Start|Got it|Next/.test(x.innerText) && x.id !== 'qbc');
      if (g.length) { g[g.length - 1].click(); return 'global'; }
      const c = document.querySelector('#flow .card:last-child');
      const bt = c ? [...c.querySelectorAll('button')].filter((x) => x.offsetParent && !x.disabled) : [];
      if (bt.length) { bt[bt.length - 1].click(); return 'card'; }
      return '';
    });
    trail.push({ i, act: 'ADVANCE', head: st.head, moved });
    if (!moved) break;
    await sleep(1200);
  }
  console.log(JSON.stringify({ stamp, name, trail, acts }, null, 1));
  await b.close();
})();
