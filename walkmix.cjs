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
  const snap = () => A.evaluate(() => ({
    qbarHidden: document.getElementById('qbar').hidden,
    fin: !!document.getElementById('fin'),
  }));
  let first = true;
  for (let i = 0; i < 20; i++) {
    const s = await snap();
    if (s.fin) break;
    if (!s.qbarHidden) {
      if (first) {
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
        first = false;
      } else {
        await A.evaluate(() => {
          const btns = [...document.querySelectorAll('button')].filter((x) => x.offsetParent && /^Skip$/i.test(x.textContent.trim()));
          if (btns[0]) btns[0].click();
        });
        await sleep(900);
      }
      continue;
    }
    const c = await A.evaluate(() => {
      const n = [...document.querySelectorAll('.nxt button')].filter((x) => x.offsetParent);
      if (!n.length) return 0;
      n[n.length - 1].click();
      return 1;
    });
    await sleep(700);
    if (!c) break;
  }
  const card = await A.evaluate(() => (document.getElementById('fin') ? document.getElementById('fin').innerText : 'no card'));
  console.log('CARD', JSON.stringify(card.split('\n').filter((l) => l.trim()).slice(0, 10)));
  await A.screenshot({ path: '/tmp/shots/card-mixed.png' });
  const g = await b.newPage();
  await g.setViewport({ width: 1000, height: 900, deviceScaleFactor: 2 });
  await g.goto(B + '/t/twotopic?key=tk1', { waitUntil: 'domcontentloaded' });
  await sleep(3000);
  const t = await g.evaluate(() => document.body.innerText.split('\n').map((l) => l.trim()).filter((l) => /not started|skipped all|questions? answered|answered by/.test(l)));
  console.log('TEACHER', JSON.stringify(t.slice(0, 6)));
  await g.screenshot({ path: '/tmp/shots/teacher-mixed.png' });
  console.log('errors', JSON.stringify(errs));
  await b.close();
})();
