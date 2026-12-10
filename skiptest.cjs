const p = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await p.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const pg = await b.newPage();
  const errs = [];
  pg.on('pageerror', (e) => errs.push(e.message.slice(0, 90)));
  await pg.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true });
  await pg.goto('http://localhost:3450/a/denom001?fresh=1', { waitUntil: 'domcontentloaded' });
  await pg.waitForSelector('#st');
  await pg.$eval('#nm', (e) => (e.value = 'जाँच'));
  await pg.click('#st');
  await sleep(2500);
  const st = () => pg.evaluate(() => ({
    qbn: (document.getElementById('qbn') || {}).innerText || '',
    stem: ((document.querySelector('#flow .card') || {}).innerText || '').replace(/\s+/g, ' ').slice(0, 34),
    btn: (document.getElementById('qbc') || {}).innerText || '',
    fin: (document.querySelector('#fin') || {}).innerText ? document.querySelector('#fin').innerText.replace(/\s+/g, ' ').slice(0, 220) : '',
  }));
  const skip = () => pg.evaluate(() => { const s = document.getElementById('qbs'); if (s && s.offsetParent) { s.click(); return true; } return false; });
  const answerRight = async () => {
    for (let i = 0; i < 4; i++) {
      await pg.evaluate((k) => { const c = [...document.querySelectorAll('#flow .card')].pop(); const o = [...c.querySelectorAll('.opt')].filter((x) => x.offsetParent && !x.disabled); if (o[k]) o[k].click(); }, i);
      await sleep(200);
      const can = await pg.evaluate(() => !document.getElementById('qbc').disabled);
      if (!can) continue;
      await pg.evaluate(() => document.getElementById('qbc').click());
      await sleep(1200);
      const s = await st();
      if (s.btn === 'Next') { await pg.evaluate(() => document.getElementById('qbc').click()); await sleep(1300); return true; }
    }
    return false;
  };
  console.log('A', JSON.stringify(await st()));
  console.log('skip1', await skip());
  await sleep(1500);
  console.log('B', JSON.stringify(await st()));
  await answerRight();
  console.log('C', JSON.stringify(await st()));
  await answerRight();
  console.log('D', JSON.stringify(await st()));
  console.log('skip2', await skip());
  await sleep(1600);
  console.log('E', JSON.stringify(await st()));
  for (let i = 0; i < 4; i++) {
    const s = await st();
    if (s.fin) { console.log('FINISH ' + JSON.stringify(s.fin)); break; }
    const moved = await pg.evaluate(() => { const b = [...document.querySelectorAll('button')].filter((x) => x.offsetParent && !x.disabled && /Continue/.test(x.innerText)); if (b.length) { b[b.length - 1].click(); return true; } return false; });
    if (!moved) break;
    await sleep(1300);
  }
  const fin = await st();
  console.log('F', JSON.stringify(fin));
  await pg.screenshot({ path: '/tmp/shots/skip-finish.png', fullPage: true });
  await b.close();
  console.log('ERRS ' + JSON.stringify(errs.slice(0, 4)));
})();
