const puppeteer = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  const stamp = await (await fetch('https://ia-demo-host.onrender.com/api/build')).json();
  const acts = [];
  p.on('request', (r) => { if (r.method() === 'POST' && /\/act$/.test(r.url())) { try { acts.push(JSON.parse(r.postData() || '{}')); } catch { acts.push({ raw: 1 }); } } });
  const name = 'Skip' + Math.floor(Math.random() * 9000 + 1000);
  await p.goto('https://ia-demo-host.onrender.com/a/3a539319?build=1', { waitUntil: 'networkidle2' });
  await sleep(1000);
  await p.$eval('#nm', (e, n) => { e.value = n; e.dispatchEvent(new Event('input', { bubbles: true })); }, name);
  await p.click('#st');
  await sleep(2500);
  const trail = [];
  let didSkip = false;
  for (let i = 0; i < 60; i++) {
    const st = await p.evaluate(() => {
      const fin = document.querySelector('#fin');
      const c = document.querySelector('#flow .card:last-child');
      const opts = [...(c ? c.querySelectorAll('button.opt') : [])].filter((x) => x.offsetParent && !x.disabled);
      const cont = [...document.querySelectorAll('button')].filter((x) => x.offsetParent && !x.disabled && /Continue/.test(x.innerText));
      const pick = [...document.querySelectorAll('button')].filter((x) => x.offsetParent && !x.disabled && /Pick another/.test(x.innerText));
      const sk = document.querySelector('#qbs');
      return { fin: fin ? fin.innerText.replace(/\s+/g, ' ') : null, qb: (document.querySelector('#qbn') || {}).textContent || '', opts: opts.length, cont: cont.length, pick: pick.length, skipOn: !!(sk && !sk.hidden && !sk.disabled), head: c ? (c.innerText || '').replace(/\s+/g, ' ').slice(0, 60) : '' };
    });
    if (st.fin) { trail.push({ FINISH: st.fin }); await p.screenshot({ path: '/tmp/shots/skip-walk-finish.png' }); break; }
    if (st.opts && st.skipOn && !didSkip && !st.cont) {
      await p.evaluate(() => document.querySelector('#qbs').click());
      didSkip = true;
      trail.push({ i, act: 'SKIP', at: st.qb, head: st.head });
      await sleep(1300);
      continue;
    }
    if (st.cont) {
      await p.evaluate(() => { const g = [...document.querySelectorAll('button')].filter((x) => x.offsetParent && !x.disabled && /Continue/.test(x.innerText)); g[g.length - 1].click(); });
      trail.push({ i, act: 'CONTINUE', head: st.head });
      await sleep(1100);
      continue;
    }
    if (st.pick) {
      await p.evaluate(() => { const g = [...document.querySelectorAll('button')].filter((x) => x.offsetParent && !x.disabled && /Pick another/.test(x.innerText)); if (g.length) g[0].click(); });
      await sleep(500);
      continue;
    }
    if (st.opts) {
      const r = await p.evaluate(async () => {
        const c = document.querySelector('#flow .card:last-child');
        const opts = [...c.querySelectorAll('button.opt')].filter((x) => x.offsetParent && !x.disabled);
        const o = opts[0]; if (!o) return null;
        const t = o.textContent;
        o.click();
        await new Promise((r) => setTimeout(r, 200));
        const chk = document.querySelector('#qbc');
        if (chk && !chk.hidden && !chk.disabled) chk.click();
        await new Promise((r) => setTimeout(r, 900));
        return { picked: t };
      });
      trail.push({ i, act: 'TRY', at: st.qb, head: st.head, r });
      await sleep(400);
      continue;
    }
    const moved = await p.evaluate(() => {
      const g = [...document.querySelectorAll('button')].filter((x) => x.offsetParent && !x.disabled && /Continue|Start|Got it/.test(x.innerText));
      if (g.length) { g[g.length - 1].click(); return 'global'; }
      const c = document.querySelector('#flow .card:last-child');
      const bt = c ? [...c.querySelectorAll('button')].filter((x) => x.offsetParent && !x.disabled && !/opt|Pick another/.test(x.className + x.innerText)) : [];
      if (bt.length) { bt[bt.length - 1].click(); return 'card:' + bt[bt.length - 1].textContent.trim().slice(0, 12); }
      return '';
    });
    trail.push({ i, act: 'ADVANCE', head: st.head, moved });
    if (!moved) break;
    await sleep(1100);
  }
  console.log(JSON.stringify({ stamp, name, trail, acts }, null, 1));
  await b.close();
})();
