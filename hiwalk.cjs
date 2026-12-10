const p = require('puppeteer-core');
const B = 'http://localhost:3450';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await p.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const A = await b.newPage();
  await A.setViewport({ width: 1000, height: 950, deviceScaleFactor: 2 });
  const errs = [];
  A.on('pageerror', (e) => errs.push(e.message));
  await A.goto(B + '/a/genhi001?fresh=1', { waitUntil: 'domcontentloaded' });
  await A.waitForSelector('#st');
  await A.$eval('#nm', (e) => (e.value = 'हिंदी जाँच'));
  await A.click('#st');
  await sleep(3000);
  const head = await A.evaluate(() => document.querySelector('#head') ? document.querySelector('#head').innerText : 'no head');
  console.log('HEAD', JSON.stringify(head.slice(0, 200)));
  const chips = await A.evaluate(() => [...document.querySelectorAll('#mast .chip, #mast span')].map((x) => x.innerText.trim()).filter(Boolean).slice(0, 8));
  console.log('MAST', JSON.stringify(chips));

  // answer the first question wrong on purpose
  let answeredWrong = false;
  for (let i = 0; i < 12 && !answeredWrong; i++) {
    const s = await A.evaluate(() => ({
      hidden: document.getElementById('qbar').hidden,
      open: [...document.querySelectorAll('.opt')].filter((x) => x.offsetParent && !x.disabled).length,
    }));
    if (s.open > 0) {
      await A.evaluate(() => {
        const o = [...document.querySelectorAll('.opt')].filter((x) => x.offsetParent && !x.disabled);
        const pick = o[o.length - 1];
        if (pick) pick.click();
      });
      await sleep(200);
      await A.evaluate(() => { const c = document.getElementById('qbc'); if (c && !c.disabled) c.click(); });
      await sleep(1200);
      answeredWrong = true;
    } else {
      await A.evaluate(() => { const n = [...document.querySelectorAll('.nxt button')].filter((x) => x.offsetParent && !x.disabled); if (n.length) n[n.length - 1].click(); });
      await sleep(700);
    }
  }
  const fb = await A.evaluate(() => { const f = document.querySelector('.fb'); return f ? f.innerText.replace(/\n+/g, ' | ').slice(0, 220) : 'no fb'; });
  console.log('FEEDBACK', JSON.stringify(fb));
  await A.screenshot({ path: '/tmp/shots/hi-wrong.png' });

  // help panel
  await A.evaluate(() => document.getElementById('cdb').click());
  await sleep(1500);
  const panel = await A.evaluate(() => { const p = document.getElementById('cdp'); return p ? p.innerText.replace(/\n+/g, ' | ').slice(0, 300) : 'no panel'; });
  const btns = await A.evaluate(() => [...document.querySelectorAll('#cch button')].map((x) => x.textContent));
  const send = await A.evaluate(() => { const f = document.getElementById('cdf'); return f ? f.innerText.replace(/\n+/g, ' ').trim() : ''; });
  console.log('PANEL', JSON.stringify(panel));
  console.log('CHIPBTNS', JSON.stringify(btns));
  console.log('FORM', JSON.stringify(send));
  await A.screenshot({ path: '/tmp/shots/hi-help.png' });
  await A.evaluate(() => document.getElementById('cdx').click());
  await sleep(400);

  // finish the lesson
  for (let i = 0; i < 40; i++) {
    const st = await A.evaluate(() => ({ fin: !!document.getElementById('fin'), open: [...document.querySelectorAll('.opt')].filter((x) => x.offsetParent && !x.disabled).length, next: [...document.querySelectorAll('.nxt button')].filter((x) => x.offsetParent && !x.disabled).length }));
    if (st.fin) break;
    if (st.open > 0) {
      await A.evaluate(() => { const o = [...document.querySelectorAll('.opt')].filter((x) => x.offsetParent && !x.disabled); if (o[0]) o[0].click(); });
      await sleep(150);
      await A.evaluate(() => { const c = document.getElementById('qbc'); if (c && !c.disabled) c.click(); });
      await sleep(900);
    } else if (st.next) {
      await A.evaluate(() => { const n = [...document.querySelectorAll('.nxt button')].filter((x) => x.offsetParent && !x.disabled); n[n.length - 1].click(); });
      await sleep(700);
    } else {
      const sk = await A.evaluate(() => { const btns = [...document.querySelectorAll('button')].filter((x) => x.offsetParent && /^Skip$/i.test(x.textContent.trim())); if (!btns.length) return 0; btns[0].click(); return 1; });
      await sleep(800);
      if (!sk) break;
    }
  }
  const card = await A.evaluate(() => document.getElementById('fin') ? document.getElementById('fin').innerText.replace(/\n+/g, ' | ').slice(0, 400) : 'no card');
  console.log('CARD', JSON.stringify(card));
  await A.screenshot({ path: '/tmp/shots/hi-card.png' });
  const g = await b.newPage();
  await g.setViewport({ width: 1000, height: 900, deviceScaleFactor: 2 });
  await g.goto(B + '/t/genhi001?key=gk1', { waitUntil: 'domcontentloaded' });
  await sleep(3000);
  const t = await g.evaluate(() => document.body.innerText.split('\n').map((l) => l.trim()).filter((l) => /not started|skipped all|answered by|no question|no answers|no one has/.test(l)));
  console.log('TEACHER', JSON.stringify(t.slice(0, 8)));
  await g.screenshot({ path: '/tmp/shots/hi-teacher.png' });
  console.log('errors', JSON.stringify(errs));
  await b.close();
})();
