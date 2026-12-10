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
  await pg.$eval('#nm', (e) => (e.value = 'Skipwalk' + Math.floor(Math.random() * 900 + 100)));
  await pg.click('#st');
  await sleep(4000);
  const st = () => pg.evaluate(() => {
    const card = [...document.querySelectorAll('#flow .card')].pop();
    return {
      build: document.documentElement.dataset.build || '',
      qbn: (document.getElementById('qbn') || {}).innerText || '',
      btn: (document.getElementById('qbc') || {}).innerText || '',
      canCheck: !(document.getElementById('qbc') || {}).disabled,
      canSkip: !!(document.getElementById('qbs') && document.getElementById('qbs').offsetParent),
      opts: card ? [...card.querySelectorAll('.opt')].filter((x) => x.offsetParent && !x.disabled).length : 0,
      cont: [...document.querySelectorAll('button')].filter((x) => x.offsetParent && !x.disabled && /Continue/.test(x.innerText)).length,
      fin: (document.querySelector('#fin') || {}).innerText ? document.querySelector('#fin').innerText.replace(/\s+/g, ' ').slice(0, 300) : '',
      stem: card ? card.innerText.replace(/\s+/g, ' ').slice(0, 60) : '',
    };
  });
  const skip = () => pg.evaluate(() => { const s = document.getElementById('qbs'); if (s && s.offsetParent) { s.click(); return true; } return false; });
  const pick = (i) => pg.evaluate((k) => { const c = [...document.querySelectorAll('#flow .card')].pop(); const o = [...c.querySelectorAll('.opt')].filter((x) => x.offsetParent && !x.disabled); if (o[k]) { o[k].click(); return true; } return false; }, i);
  const press = (id) => pg.evaluate((x) => { const e = document.getElementById(x); if (e && !e.disabled) { e.click(); return true; } return false; }, id);
  const cont = () => pg.evaluate(() => { const b = [...document.querySelectorAll('button')].filter((x) => x.offsetParent && !x.disabled && /Continue/.test(x.innerText)); if (b.length) { b[b.length - 1].click(); return true; } return false; });

  let skippedOnce = false, skip2Done = false, sawReturn = false, optIdx = 0;
  for (let i = 0; i < 30; i++) {
    const s = await st();
    console.log('i' + i + ' [' + s.qbn + '] ' + s.stem + ' | opts=' + s.opts + ' btn=' + s.btn + ' cont=' + s.cont + ' skip=' + s.canSkip);
    if (s.fin) { console.log('FINISH ' + JSON.stringify(s.fin)); break; }
    if (!skippedOnce && s.qbn && s.canSkip) {
      skippedOnce = true;
      console.log('SKIP1 at ' + s.qbn + ' -> ' + (await skip()));
      await sleep(1800);
      continue;
    }
    if (skippedOnce && !skip2Done && s.qbn && /Question 1 of/.test(s.qbn)) {
      sawReturn = true; skip2Done = true;
      console.log('Q1 RETURNED at ' + s.qbn + ', skip2 -> ' + (await skip()));
      await sleep(1800);
      console.log('after skip2 ' + JSON.stringify(await st()));
      continue;
    }
    if (s.opts > 0) {
      await pick(optIdx % Math.max(1, s.opts));
      await sleep(250);
      const s2 = await st();
      if (s2.canCheck) { await press('qbc'); await sleep(1400); }
      else optIdx++;
      continue;
    }
    if (s.cont) { await cont(); await sleep(1400); continue; }
    if (s.btn === 'Next') { await press('qbc'); await sleep(1400); continue; }
    await sleep(900);
  }
  console.log('END ' + JSON.stringify(await st()));
  console.log('sawReturn ' + sawReturn);
  await pg.screenshot({ path: '/tmp/shots/live-skip-finish.png', fullPage: true });
  await b.close();
  console.log('ERRS ' + JSON.stringify(errs.slice(0, 4)));
})();
