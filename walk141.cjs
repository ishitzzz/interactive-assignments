const puppeteer = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  const stamp = await (await fetch('https://ia-demo-host.onrender.com/api/build')).json();
  await p.goto('https://ia-demo-host.onrender.com/a/3a539319?build=1', { waitUntil: 'networkidle2' });
  await sleep(1000);
  const name = 'Walk' + Math.floor(Math.random() * 9000 + 1000);
  await p.$eval('#nm', (e) => (e.value = 'Walk141'));
  await p.click('#st');
  await sleep(2200);
  // wrap whatever act() the page exposes so every action it sends is recorded in order
  const wrapped = await p.evaluate(() => {
    const cands = Object.keys(window).filter((k) => typeof window[k] === 'function' && /^act$/i.test(k));
    if (!cands.length) return 'no-global-act';
    const f = window[cands[0]];
    window.__acts = [];
    window[cands[0]] = function (a) { try { window.__acts.push({ a: JSON.parse(JSON.stringify(a || {})), idx: (window.S && window.S.idx), cur: (window.S && window.S.blocks && window.S.blocks[window.S.idx] || {}).bid }); } catch {} return f.apply(this, arguments); };
    return 'wrapped:' + cands[0];
  });
  const steps = [];
  for (let i = 0; i < 24; i++) {
    const st = await p.evaluate(() => {
      const fin = document.querySelector('#fin');
      const c = [...document.querySelectorAll('#flow .card')].pop();
      const bars = [...document.querySelectorAll('.vz-bar')].map((x) => { const r = x.getBoundingClientRect(); return { y: Math.round(r.y), b: Math.round(r.bottom), h: Math.round(r.height) }; });
      const cb = [...document.querySelectorAll('#flow .card:last-child button')].find((x) => /Continue/.test(x.innerText));
      const cr = cb ? cb.getBoundingClientRect() : null;
      const geo = { bars, cont: cr ? { y: Math.round(cr.y), b: Math.round(cr.bottom) } : null, gapBars: bars.length > 1 ? bars[1].y - bars[0].b : null, gapCont: bars.length && cr ? Math.round(cr.y - bars[bars.length - 1].b) : null };
      return {
        fin: fin ? fin.innerText.replace(/\s+/g, ' ').slice(0, 600) : null,
        qb: (document.querySelector('#qbn') || {}).textContent || '',
        skipShown: !!(document.querySelector('#qbs') && !document.querySelector('#qbs').hidden),
        stem: c ? (c.innerText || '').replace(/\s+/g, ' ').slice(0, 80) : '',
        geo,
      };
    });
    steps.push({ i, qb: st.qb, skipShown: st.skipShown, stem: st.stem.slice(0, 50), fin: st.fin ? 'FINISH' : '' });
    if (st.fin) { steps.push({ finishText: st.fin }); await p.screenshot({ path: '/tmp/shots/walk141-finish.png' }); break; }
    const did = await p.evaluate(() => {
      const sk = document.querySelector('#qbs');
      if (sk && !sk.hidden && !sk.disabled && !window.__skippedOnce) { window.__skippedOnce = 1; sk.click(); return 'skip'; }
      const opts = [...document.querySelectorAll('#flow .card:last-child .opt, #flow .card:last-child button.opt, #flow .card:last-child .opts button')].filter((x) => x.offsetParent && !x.disabled);
      if (opts.length) { opts[0].click(); return 'opt'; }
      const cont = [...document.querySelectorAll('button')].filter((x) => x.offsetParent && !x.disabled && /Continue|आगे|Check/.test(x.innerText));
      if (cont.length) { cont[cont.length - 1].click(); return 'cont'; }
      return '';
    });
    if (!did) break;
    await sleep(1300);
  }
  const acts = await p.evaluate(() => window.__acts || null);
  const state = await p.evaluate(() => (window.S ? { idx: window.S.idx, seq: (window.S.blocks || []).map((x) => x.bid), skipped: window.S.skipped, qskip: window.S.qskip, answers: Object.keys(window.S.answers || {}) } : null));
  console.log(JSON.stringify({ stamp, wrapped, name, steps, acts, state }, null, 1));
  await b.close();
})();
