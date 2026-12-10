const puppeteer = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  await p.goto('https://ia-demo-host.onrender.com/a/stackhi?build=1', { waitUntil: 'networkidle2' });
  await sleep(700);
  await p.$eval('#nm', (e) => (e.value = 'Layout' + Math.floor(Math.random() * 900 + 100)));
  await p.click('#st');
  await sleep(1800);
  const out = [];
  for (let i = 0; i < 10; i++) {
    const st = await p.evaluate(() => {
      const cards = [...document.querySelectorAll('#flow .card')];
      const c = cards[cards.length - 1];
      if (!c) return { none: true };
      const viz = c.querySelector('.vz');
      if (!viz) return { viz: false };
      const bars = [...viz.querySelectorAll('.vz-bar')];
      const geo = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
      return {
        viz: true,
        title: (viz.querySelector('.vz-title') || {}).textContent || '',
        note: geo(viz.querySelector('.vz-note') || viz),
        bars: bars.map((bar) => ({ box: geo(bar), kids: [...bar.children].map((k) => ({ t: (k.textContent || k.tagName).trim().slice(0, 12), box: geo(k) })) })),
        vals: [...viz.querySelectorAll('.vz-val')].map((v) => v.textContent),
        cardH: Math.round(c.getBoundingClientRect().height),
      };
    });
    if (st.none) break;
    out.push(st);
    if (st.bars && st.bars.length > 1) {
      await p.evaluate(() => { const c = [...document.querySelectorAll('#flow .card')]; if (c.length) c[c.length - 1].scrollIntoView({ block: 'center' }); });
      await sleep(300);
      await p.screenshot({ path: '/tmp/shots/live141-algo-390.png' });
      break;
    }
    const moved = await p.evaluate(() => {
      const cards = [...document.querySelectorAll('#flow .card')];
      const c = cards[cards.length - 1];
      const sk = [...c.querySelectorAll('button.skip')].filter((x) => x.offsetParent && !x.disabled);
      if (sk.length) { sk[0].click(); return 'skip'; }
      const cont = [...document.querySelectorAll('button')].filter((x) => x.offsetParent && !x.disabled && /Continue|आगे/.test(x.innerText));
      if (cont.length) { cont[cont.length - 1].click(); return 'cont'; }
      return '';
    });
    if (!moved) break;
    await sleep(1200);
  }
  console.log(JSON.stringify(out, null, 1));
  await b.close();
})();
