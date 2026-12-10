const p = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await p.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const pg = await b.newPage();
  const errs = [];
  pg.on('pageerror', (e) => errs.push(e.message.slice(0, 90)));
  await pg.evaluateOnNewDocument(() => {
    window.__ev = [];
    const OE = window.EventSource;
    window.EventSource = function (u) {
      const es = new OE(u);
      const add = es.addEventListener.bind(es);
      es.addEventListener = (t, f, o) => add(t, (e) => { try { window.__ev.push(e.data); } catch {} f(e); }, o);
      return es;
    };
    window.EventSource.prototype = OE.prototype;
  });
  await pg.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true });
  await pg.goto('https://ia-demo-host.onrender.com/a/3a539319', { waitUntil: 'domcontentloaded' });
  await sleep(2500);
  await pg.$eval('#nm', (e) => (e.value = 'Skip' + Math.floor(Math.random() * 900 + 100)));
  await pg.click('#st');
  await sleep(4000);
  const st = () => pg.evaluate(() => {
    const card = [...document.querySelectorAll('#flow .card')].pop();
    const t = card ? card.innerText.replace(/\s+/g, ' ').trim() : '';
    return {
      build: document.documentElement.dataset.build || '',
      qbn: (document.getElementById('qbn') || {}).innerText || '',
      btn: (document.getElementById('qbc') || {}).innerText || '',
      canCheck: !(document.getElementById('qbc') || {}).disabled,
      canSkip: !!(document.getElementById('qbs') && document.getElementById('qbs').offsetParent),
      opts: card ? [...card.querySelectorAll('.opt')].filter((x) => x.offsetParent && !x.disabled).length : 0,
      cont: [...document.querySelectorAll('button')].filter((x) => x.offsetParent && !x.disabled && /Continue/.test(x.innerText)).length,
      fin: (document.querySelector('#fin') || {}).innerText ? document.querySelector('#fin').innerText.replace(/\s+/g, ' ').slice(0, 400) : '',
      text: t.slice(0, 80),
    };
  });
  const skip = () => pg.evaluate(() => { const s = document.getElementById('qbs'); if (s && s.offsetParent) { s.click(); return true; } return false; });
  const pick = (i) => pg.evaluate((k) => { const c = [...document.querySelectorAll('#flow .card')].pop(); const o = [...c.querySelectorAll('.opt')].filter((x) => x.offsetParent && !x.disabled); if (o[k]) { o[k].click(); return true; } return false; }, i);
  const press = () => pg.evaluate(() => { const e = document.getElementById('qbc'); if (e && !e.disabled) { e.click(); return true; } return false; });
  const cont = () => pg.evaluate(() => { const b = [...document.querySelectorAll('button')].filter((x) => x.offsetParent && !x.disabled && /Continue/.test(x.innerText)); if (b.length) { b[b.length - 1].click(); return true; } return false; });

  let skippedStem = null, skip2 = false, optIdx = 0;
  for (let i = 0; i < 40; i++) {
    const s = await st();
    if (s.fin) { console.log('FINISH ' + JSON.stringify(s.fin)); break; }
    if (!skippedStem && s.canSkip && s.opts > 0) {
      skippedStem = s.text.slice(0, 40);
      console.log('SKIP1 [' + s.qbn + '] ' + skippedStem + ' -> ' + (await skip()));
      await sleep(1800);
      continue;
    }
    if (skippedStem && !skip2 && s.opts > 0 && s.text.slice(0, 40) === skippedStem) {
      skip2 = true;
      console.log('Q1 BACK [' + s.qbn + '] -> skip2 ' + (await skip()));
      await sleep(1800);
      console.log('after skip2 [' + (await st()).qbn + ']');
      continue;
    }
    if (s.opts > 0) {
      await pick(optIdx % Math.max(1, s.opts));
      await sleep(250);
      if ((await st()).canCheck) { await press(); await sleep(1400); } else optIdx++;
      continue;
    }
    if (s.cont) { await cont(); await sleep(1400); continue; }
    if (s.btn === 'Next') { await press(); await sleep(1400); continue; }
    await sleep(900);
  }
  const dump = await pg.evaluate(() => {
    const ev = window.__ev || [];
    let last = null;
    for (let i = ev.length - 1; i >= 0; i--) { try { const d = JSON.parse(ev[i]); if (d && d.qbase) { last = d; break; } } catch {} }
    if (!last) return { none: true };
    const ans = Object.fromEntries(Object.entries(last.answers || {}).map(([k, v]) => [k, (v.tries || []).length + 'tries/' + (v.correct ? 'ok' : 'no')]));
    return { room: last.id, skipped: last.skipped, qbase: last.qbase, qbasec: last.qbasec, swaps: last.swaps, answers: ans, idx: last.idx, seq_len: (last.blocks || []).length };
  });
  console.log('STATE ' + JSON.stringify(dump));
  const end = await st();
  console.log('END ' + JSON.stringify({ qbn: end.qbn, fin: end.fin }));
  await pg.screenshot({ path: '/tmp/shots/live-skip-finish.png', fullPage: true });
  await b.close();
  console.log('ERRS ' + JSON.stringify(errs.slice(0, 4)));
})();
