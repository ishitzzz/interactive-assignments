const p = require('puppeteer-core');
const B = 'http://localhost:3450';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await p.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const A = await b.newPage();
  await A.setViewport({ width: 1100, height: 900, deviceScaleFactor: 2 });
  const errs = [];
  A.on('pageerror', (e) => errs.push(e.message));
  await A.goto(B + '/a/hindiwal?fresh=1', { waitUntil: 'domcontentloaded' });
  await A.waitForSelector('#st');
  await A.$eval('#nm', (e) => (e.value = 'हिंदी छात्र'));
  await A.click('#st');
  await sleep(2500);
  const st = () => A.evaluate(() => ({ hid: document.getElementById('qbar').hidden, fin: !!document.getElementById('fin') }));
  let first = true;
  for (let i = 0; i < 40; i++) {
    const s = await st();
    if (s.fin) break;
    if (!s.hid) {
      await A.evaluate((k) => {
        const o = [...document.querySelectorAll('.opt')].filter((x) => x.offsetParent && !x.disabled);
        if (o[k]) o[k].click();
      }, first ? 1 : 0);
      await sleep(200);
      await A.evaluate(() => {
        const c = document.getElementById('qbc');
        if (c && !c.disabled) c.click();
      });
      await sleep(900);
      if (first) {
        const t1 = await A.evaluate(() => document.body.innerText);
        console.log('wrong_answer_hindi', /यह सही नहीं है/.test(t1), 'retry_hindi', /दूसरा विकल्प चुनिए/.test(t1), 'english_leak', /Not quite|Pick another answer/.test(t1));
        await A.screenshot({ path: '/tmp/shots/hindi-wrong.png' });
        first = false;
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
  const txt = await A.evaluate(() => document.body.innerText);
  console.log('reteach_hindi_tag', /आपके लिए जोड़ा गया/.test(txt), 'reteach_title_hindi', /को दूसरे तरीके से देखें/.test(txt), 'english_leak_reteach', /Added for you|Let us look at|You missed/.test(txt));
  await A.screenshot({ path: '/tmp/shots/hindi-reteach.png' });
  console.log('errors', JSON.stringify(errs));
  await b.close();
})();
