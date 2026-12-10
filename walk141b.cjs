const puppeteer = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  const stamp = await (await fetch('https://ia-demo-host.onrender.com/api/build')).json();
  await p.goto('https://ia-demo-host.onrender.com/a/3a539319?build=1', { waitUntil: 'networkidle2' });
  await sleep(1000);
  await p.$eval('#nm', (e) => (e.value = 'Walk141b'));
  await p.click('#st');
  await sleep(2200);
  const log = [];
  let skipped = 0;
  for (let i = 0; i < 40; i++) {
    const st = await p.evaluate(() => {
      const fin = document.querySelector('#fin');
      const c = [...document.querySelectorAll('#flow .card')].pop();
      const opts = [...document.querySelectorAll('#flow .card:last-child button.opt')].filter((x) => x.offsetParent && !x.disabled);
      const sk = document.querySelector('#qbs');
      return {
        fin: fin ? fin.innerText.replace(/\s+/g, ' ') : null,
        qb: (document.querySelector('#qbn') || {}).textContent || '',
        hasQ: opts.length > 0,
        skipOn: !!(sk && !sk.hidden && !sk.disabled),
        tag: c ? ((c.querySelector('.tag') || {}).textContent || '') : '',
        head: c ? (c.innerText || '').replace(/\s+/g, ' ').slice(0, 60) : '',
        fb: (document.querySelector('#flow .card:last-child .fb') || {}).textContent || '',
      };
    });
    if (st.fin) { log.push({ finish: st.fin }); await p.screenshot({ path: '/tmp/shots/walk141-finish.png', fullPage: false }); break; }
    if (st.hasQ && st.skipOn && skipped === 0) {
      await p.evaluate(() => document.querySelector('#qbs').click());
      skipped++;
      log.push({ i, act: 'skip', at: st.qb, head: st.head });
      await sleep(1400);
      continue;
    }
    if (st.hasQ) {
      const tried = await p.evaluate(async () => {
        const opts = [...document.querySelectorAll('#flow .card:last-child button.opt')].filter((x) => x.offsetParent && !x.disabled);
        for (const o of opts) {
          o.click();
          await new Promise((r) => setTimeout(r, 600));
          const fb = (document.querySelector('#flow .card:last-child .fb') || {}).textContent || '';
          if (/correct|सही|Right|Well done/i.test(fb) && !/not quite|सही नहीं|not right/i.test(fb)) return { ok: true, text: o.textContent, fb: fb.slice(0, 60) };
        }
        return { ok: false };
      });
      log.push({ i, act: 'answer', at: st.qb, head: st.head, tried });
      await sleep(600);
      await p.evaluate(() => { const bt = [...document.querySelectorAll('button')].filter((x) => x.offsetParent && !x.disabled && /Continue/.test(x.innerText)); if (bt.length) bt[bt.length - 1].click(); });
      await sleep(1300);
      continue;
    }
    const moved = await p.evaluate(() => { const c = [...document.querySelectorAll('#flow .card')].pop(); const bt = [...c.querySelectorAll('button')].filter((x) => x.offsetParent && !x.disabled); if (bt.length) { bt[bt.length - 1].click(); return bt[bt.length - 1].textContent; } return ''; });
    log.push({ i, act: 'next', head: st.head, moved });
    if (!moved) break;
    await sleep(1200);
  }
  console.log(JSON.stringify({ stamp, log }, null, 1));
  await b.close();
})();
