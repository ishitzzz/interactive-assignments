const puppeteer = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  const stamp = await (await fetch('https://ia-demo-host.onrender.com/api/build')).json();
  const acts = [];
  p.on('request', (r) => { if (r.method() === 'POST' && /\/act$/.test(r.url())) { try { acts.push(JSON.parse(r.postData() || '{}')); } catch { acts.push({ raw: (r.postData() || '').slice(0, 80) }); } } });
  const name = 'Walk142';
  await p.goto('https://ia-demo-host.onrender.com/a/3a539319?build=1', { waitUntil: 'networkidle2' });
  await sleep(1000);
  await p.$eval('#nm', (e, n) => { e.value = n; e.dispatchEvent(new Event('input', { bubbles: true })); }, name);
  await p.click('#st');
  await sleep(2500);
  const trail = [];
  let didSkip = false;
  for (let i = 0; i < 40; i++) {
    const st = await p.evaluate(() => {
      const fin = document.querySelector('#fin');
      const c = document.querySelector('#flow .card:last-child');
      const opts = [...(c ? c.querySelectorAll('button.opt') : [])].filter((x) => x.offsetParent && !x.disabled);
      const sk = document.querySelector('#qbs');
      return { fin: fin ? fin.innerText.replace(/\s+/g, ' ') : null, qb: (document.querySelector('#qbn') || {}).textContent || '', opts: opts.length, skipOn: !!(sk && !sk.hidden && !sk.disabled), head: c ? (c.innerText || '').replace(/\s+/g, ' ').slice(0, 70) : '', fb: (c && c.querySelector('.fb') ? c.querySelector('.fb').innerText : '') || '' };
    });
    if (st.fin) { trail.push({ FINISH: st.fin }); await p.screenshot({ path: '/tmp/shots/walk142-finish.png' }); break; }
    if (st.opts && st.skipOn && !didSkip) {
      await p.evaluate(() => document.querySelector('#qbs').click());
      didSkip = true;
      trail.push({ i, act: 'SKIP', at: st.qb, head: st.head });
      await sleep(1200);
      continue;
    }
    if (st.opts) {
      let got = null;
      for (let k = 0; k < 4; k++) {
        const r = await p.evaluate(async () => {
          const c = document.querySelector('#flow .card:last-child');
          const opts = [...c.querySelectorAll('button.opt')].filter((x) => x.offsetParent && !x.disabled);
          if (!opts.length) return { none: true };
          opts[0].click();
          await new Promise((r) => setTimeout(r, 250));
          const chk = document.querySelector('#qbc');
          if (chk && !chk.hidden && !chk.disabled) chk.click();
          await new Promise((r) => setTimeout(r, 900));
          const fb = (c.querySelector('.fb') || {}).innerText || '';
          return { opt: opts[0].textContent, fb: fb.replace(/\s+/g, ' ').slice(0, 90) };
        });
        if (r.none) break;
        got = r;
        if (/सही|correct|Right|Exactly|Well done/i.test(r.fb) && !/नहीं|not/i.test(r.fb)) break;
      }
      trail.push({ i, act: 'ANSWER', at: st.qb, head: st.head, got });
      await sleep(400);
      await p.evaluate(() => { const bt = [...document.querySelectorAll('button')].filter((x) => x.offsetParent && !x.disabled && /Continue/.test(x.innerText)); if (bt.length) bt[bt.length - 1].click(); });
      await sleep(1200);
      continue;
    }
    const moved = await p.evaluate(() => { const g = [...document.querySelectorAll('button')].filter((x) => x.offsetParent && !x.disabled && /Continue/.test(x.innerText)); if (g.length) { g[g.length - 1].click(); return 'Continue'; } const c = document.querySelector('#flow .card:last-child'); const bt = c ? [...c.querySelectorAll('button')].filter((x) => x.offsetParent && !x.disabled) : []; if (bt.length) { bt[bt.length - 1].click(); return bt[bt.length - 1].textContent.trim().slice(0, 20); } return ''; });
    trail.push({ i, act: 'NEXT', head: st.head, moved });
    if (!moved) break;
    await sleep(1000);
  }
  console.log(JSON.stringify({ stamp, name, trail, acts }, null, 1));
  await b.close();
})();
