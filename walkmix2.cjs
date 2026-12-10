const p = require('puppeteer-core');
const B = 'http://localhost:3450';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await p.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const A = await b.newPage();
  await A.setViewport({ width: 1000, height: 900, deviceScaleFactor: 2 });
  const errs = [];
  A.on('pageerror', (e) => errs.push(e.message));
  await A.goto(B + '/a/twotopic?fresh=1', { waitUntil: 'domcontentloaded' });
  await A.waitForSelector('#st');
  await A.$eval('#nm', (e) => (e.value = 'Answer One'));
  await A.click('#st');
  await sleep(2500);
  let answered = 0;
  let skipped = 0;
  for (let i = 0; i < 40; i++) {
    const s = await A.evaluate(() => ({
      qbarHidden: document.getElementById('qbar').hidden,
      fin: !!document.getElementById('fin'),
      open: [...document.querySelectorAll('.opt')].filter((x) => x.offsetParent && !x.disabled).length,
      check: !!document.getElementById('qbc') && !document.getElementById('qbc').disabled,
      skip: [...document.querySelectorAll('button')].filter((x) => x.offsetParent && /^Skip$/i.test(x.textContent.trim())).length,
      next: [...document.querySelectorAll('.nxt button')].filter((x) => x.offsetParent && !x.disabled).length,
    }));
    if (s.fin) break;
    if (!s.qbarHidden) {
      if (s.open > 0 && answered === 0) {
        await A.evaluate(() => {
          const o = [...document.querySelectorAll('.opt')].filter((x) => x.offsetParent && !x.disabled);
          if (o[0]) o[0].click();
        });
        await sleep(200);
        await A.evaluate(() => {
          const c = document.getElementById('qbc');
          if (c && !c.disabled) c.click();
        });
        await sleep(800);
        answered++;
        continue;
      }
      if (s.open > 0 && answered > 0 && s.skip) {
        await A.evaluate(() => {
          const btns = [...document.querySelectorAll('button')].filter((x) => x.offsetParent && /^Skip$/i.test(x.textContent.trim()));
          if (btns[0]) btns[0].click();
        });
        await sleep(900);
        skipped++;
        continue;
      }
      const c = await A.evaluate(() => {
        const bt = document.getElementById('qbc');
        if (bt && !bt.disabled) {
          bt.click();
          return 1;
        }
        const n = [...document.querySelectorAll('.nxt button')].filter((x) => x.offsetParent && !x.disabled);
        if (n.length) {
          n[n.length - 1].click();
          return 1;
        }
        return 0;
      });
      await sleep(800);
      if (!c) break;
      continue;
    }
    const c = await A.evaluate(() => {
      const n = [...document.querySelectorAll('.nxt button')].filter((x) => x.offsetParent && !x.disabled);
      if (!n.length) return 0;
      n[n.length - 1].click();
      return 1;
    });
    await sleep(700);
    if (!c) break;
  }
  console.log('answered', answered, 'skipped', skipped);
  const card = await A.evaluate(() => (document.getElementById('fin') ? document.getElementById('fin').innerText : 'no card'));
  console.log('CARD', JSON.stringify(card.split('\n').filter((l) => l.trim()).slice(0, 10)));
  await A.screenshot({ path: '/tmp/shots/card-mixed.png' });
  const g = await b.newPage();
  await g.setViewport({ width: 1000, height: 900, deviceScaleFactor: 2 });
  await g.goto(B + '/t/twotopic?key=tk1', { waitUntil: 'domcontentloaded' });
  await sleep(3000);
  const t = await g.evaluate(() => document.body.innerText.split('\n').map((l) => l.trim()).filter((l) => /not started|skipped all|answered by/.test(l)));
  console.log('TEACHER', JSON.stringify(t.slice(0, 6)));
  await g.screenshot({ path: '/tmp/shots/teacher-mixed.png' });
  console.log('errors', JSON.stringify(errs));
  await b.close();
})();
