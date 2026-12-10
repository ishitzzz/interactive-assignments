const p = require('puppeteer-core');
const B = 'http://localhost:3450';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await p.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const A = await b.newPage();
  await A.setViewport({ width: 1000, height: 900 });
  const errs = [];
  A.on('pageerror', (e) => errs.push(e.message));
  await A.goto(B + '/a/twotopic?fresh=1', { waitUntil: 'domcontentloaded' });
  await A.waitForSelector('#st');
  await A.$eval('#nm', (e) => (e.value = 'Skip One'));
  await A.click('#st');
  await sleep(2500);
  const snap = () => A.evaluate(() => {
    const nxt = [...document.querySelectorAll('.nxt button')].filter((x) => x.offsetParent);
    return {
      qbarHidden: document.getElementById('qbar').hidden,
      fin: !!document.getElementById('fin'),
      nextCount: nxt.length,
      nextDisabled: nxt.length ? nxt[nxt.length - 1].disabled : null,
      nextText: nxt.length ? nxt[nxt.length - 1].textContent.trim() : '',
      skipBtn: [...document.querySelectorAll('button')].filter((x) => x.offsetParent && /^Skip$/i.test(x.textContent.trim())).length,
      head: document.body.innerText.slice(0, 60).replace(/\n/g, ' | '),
    };
  });
  for (let i = 0; i < 14; i++) {
    const s = await snap();
    console.log(i, JSON.stringify(s));
    if (s.fin) break;
    if (!s.qbarHidden) {
      const skipped = await A.evaluate(() => {
        const btns = [...document.querySelectorAll('button')].filter((x) => x.offsetParent && /^Skip$/i.test(x.textContent.trim()));
        if (!btns.length) return false;
        btns[0].click();
        return true;
      });
      await sleep(900);
      if (!skipped) {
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
      }
      continue;
    }
    const c = await A.evaluate(() => {
      const n = [...document.querySelectorAll('.nxt button')].filter((x) => x.offsetParent);
      if (!n.length) return 0;
      const bt = n[n.length - 1];
      if (bt.disabled) return 'off';
      bt.click();
      return 1;
    });
    await sleep(800);
    if (!c || c === 'off') break;
  }
  const card = await A.evaluate(() => (document.getElementById('fin') ? document.getElementById('fin').innerText : 'no card'));
  console.log('CARD', JSON.stringify(card.split('\n').filter((l) => l.trim()).slice(0, 12)));
  await A.screenshot({ path: '/tmp/shots/card-three-state.png' });
  console.log('errors', JSON.stringify(errs));
  await b.close();
})();
