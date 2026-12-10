const p = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await p.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const pg = await b.newPage();
  const errs = [];
  pg.on('pageerror', (e) => errs.push(e.message.slice(0, 90)));
  await pg.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true });
  await pg.goto('https://ia-demo-host.onrender.com/a/3a539319', { waitUntil: 'domcontentloaded' });
  await sleep(2200);
  await pg.$eval('#nm', (e) => (e.value = 'Skipwalk1'));
  await pg.click('#st');
  await sleep(4000);
  const st = () => pg.evaluate(() => ({
    build: document.documentElement.dataset.build || '',
    qbn: (document.getElementById('qbn') || {}).innerText || '',
    btn: (document.getElementById('qbc') || {}).innerText || '',
    stem: ((document.querySelector('#flow .card') || {}).innerText || '').replace(/\s+/g, ' ').slice(0, 46),
    fin: (document.querySelector('#fin') || {}).innerText ? document.querySelector('#fin').innerText.replace(/\s+/g, ' ').slice(0, 260) : '',
  }));
  const skip = () => pg.evaluate(() => { const s = document.getElementById('qbs'); if (s && s.offsetParent) { s.click(); return true; } return false; });
  const answerRight = async () => {
    for (let i = 0; i < 4; i++) {
      await pg.evaluate((k) => { const c = [...document.querySelectorAll('#flow .card')].pop(); const o = [...c.querySelectorAll('.opt')].filter((x) => x.offsetParent && !x.disabled); if (o[k]) o[k].click(); }, i);
      await sleep(220);
      const can = await pg.evaluate(() => !document.getElementById('qbc').disabled);
      if (!can) continue;
      await pg.evaluate(() => document.getElementById('qbc').click());
      await sleep(1300);
      const s = await st();
      if (s.btn === 'Next') { await pg.evaluate(() => document.getElementById('qbc').click()); await sleep(1300); return true; }
    }
    return false;
  };
  const first = await st();
  console.log('A ' + JSON.stringify(first));
  console.log('skip1 ' + (await skip()));
  await sleep(1800);
  console.log('B ' + JSON.stringify(await st()));
  let sawReturn = false;
  for (let i = 0; i < 9; i++) {
    const s = await st();
    if (s.fin) break;
    if (i > 0 && /Question 1 of /.test(s.qbn) && !sawReturn) {
      sawReturn = true;
      console.log('RETURNED ' + JSON.stringify(s));
      console.log('skip2 ' + (await skip()));
      await sleep(1800);
      console.log('C ' + JSON.stringify(await st()));
      continue;
    }
    if (!/Question/.test(s.qbn)) {
      const moved = await pg.evaluate(() => { const b = [...document.querySelectorAll('button')].filter((x) => x.offsetParent && !x.disabled && /Continue/.test(x.innerText)); if (b.length) { b[b.length - 1].click(); return true; } return false; });
      if (!moved) break;
      await sleep(1300);
      continue;
    }
    await answerRight();
  }
  for (let i = 0; i < 6; i++) {
    const s = await st();
    if (s.fin) { console.log('FINISH ' + JSON.stringify(s.fin)); break; }
    const moved = await pg.evaluate(() => { const b = [...document.querySelectorAll('button')].filter((x) => x.offsetParent && !x.disabled && /Continue/.test(x.innerText)); if (b.length) { b[b.length - 1].click(); return true; } return false; });
    if (!moved) { console.log('STUCK ' + JSON.stringify(s)); break; }
    await sleep(1400);
  }
  console.log('END ' + JSON.stringify(await st()));
  await pg.screenshot({ path: '/tmp/shots/live-skip-finish.png', fullPage: true });
  await b.close();
  console.log('ERRS ' + JSON.stringify(errs.slice(0, 4)));
})();
