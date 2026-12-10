const p = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = '/tmp/shots';

(async () => {
  const b = await p.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const errs = [];
  const report = [];
  for (const vp of [{ w: 390, h: 844, tag: '390' }, { w: 1000, h: 950, tag: 'desk' }]) {
    const pg = await b.newPage();
    pg.on('pageerror', (e) => errs.push(vp.tag + ' pageerror: ' + e.message));
    await pg.setViewport({ width: vp.w, height: vp.h, deviceScaleFactor: 2, isMobile: vp.w < 500 });
    await pg.goto('https://ia-demo-host.onrender.com/a/stackhi?fresh=1', { waitUntil: 'domcontentloaded' });
    await pg.waitForSelector('#st');
    await pg.$eval('#nm', (e) => (e.value = 'हिंदी जाँच'));
    await pg.click('#st');
    await sleep(2500);
    const shot = {};
    for (let step = 0; step < 20; step++) {
      const st = await pg.evaluate(() => {
        const cards = [...document.querySelectorAll('#flow .card')];
        const card = cards[cards.length - 1];
        if (!card) return { none: true };
        const viz = card.querySelector('.vz');
        const sim = card.querySelector('iframe.sim');
        const wrap = viz ? (viz.closest('.nt') || viz) : null;
        let m = null;
        if (wrap) {
          const r = wrap.getBoundingClientRect();
          const kids = [...wrap.querySelectorAll('*')].map((x) => x.getBoundingClientRect()).filter((q) => q.width || q.height);
          m = {
            w: Math.round(r.width), h: Math.round(r.height),
            scrollW: wrap.scrollWidth, clientW: wrap.clientWidth,
            scrollH: wrap.scrollHeight, clientH: wrap.clientHeight,
            outRight: kids.filter((q) => q.right > r.right + 1).length,
            outBottom: kids.filter((q) => q.bottom > r.bottom + 1).length,
            vw: window.innerWidth,
            docX: document.documentElement.scrollWidth - window.innerWidth,
            inner: viz ? viz.innerText.replace(/\s+/g, ' ').trim().slice(0, 220) : '',
            wide: viz ? [...viz.querySelectorAll('*')].map((x) => x.getBoundingClientRect().width).reduce((a, c) => Math.max(a, c), 0) : 0,
          };
        }
        let simM = null;
        if (sim) { const r = sim.getBoundingClientRect(); simM = { w: Math.round(r.width), h: Math.round(r.height), src: sim.getAttribute('src') }; }
        return {
          hasViz: !!viz, hasSim: !!sim, m, simM,
          text: card.innerText.replace(/\s+/g, ' ').trim().slice(0, 90),
          title: (card.querySelector('h2,h3') || {}).innerText || '',
          latin: (card.innerText.match(/[A-Za-z][A-Za-z ()]{2,}/g) || []).map((s) => s.trim()).filter((s) => s.length > 2).slice(0, 14),
        };
      });
      if (st.none) break;
      const kind = st.hasSim ? 'sim' : st.hasViz ? 'viz' : 'q';
      const k = vp.tag + kind + (st.title || '').slice(0, 10);
      if ((st.hasViz || st.hasSim) && !shot[k]) {
        const f = `${OUT}/livestack-${kind}-${vp.tag}.png`;
        await pg.evaluate(() => { const c = [...document.querySelectorAll('#flow .card')]; if (c.length) c[c.length - 1].scrollIntoView({ block: 'center' }); });
        await sleep(500);
        await pg.screenshot({ path: f });
        shot[k] = f;
        report.push({ tag: vp.tag, kind, shot: f, title: st.title, text: st.text, latin: st.latin, m: st.m, sim: st.simM });
      }
      const moved = await pg.evaluate(() => {
        const cards = [...document.querySelectorAll('#flow .card')];
        const card = cards[cards.length - 1];
        const pick = (sel) => [...card.querySelectorAll(sel)].filter((x) => x.offsetParent && !x.disabled);
        const sk = pick('button.skip'); if (sk.length) { sk[0].click(); return 'skip'; }
        const cont = [...document.querySelectorAll('button')].filter((x) => x.offsetParent && !x.disabled && /Continue|आगे/.test(x.innerText));
        if (cont.length) { cont[cont.length - 1].click(); return 'cont'; }
        const nxt = [...document.querySelectorAll('.nxt button')].filter((x) => x.offsetParent && !x.disabled);
        if (nxt.length) { nxt[nxt.length - 1].click(); return 'nxt'; }
        return '';
      });
      if (!moved) break;
      await sleep(1600);
    }
    await pg.close();
  }
  await b.close();
  for (const r of report) console.log(JSON.stringify(r));
  console.log('ERRS ' + JSON.stringify(errs.slice(0, 8)));
})();
