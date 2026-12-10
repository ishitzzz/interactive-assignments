const p = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await p.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const pg = await b.newPage();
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
  await pg.goto('https://ia-demo-host.onrender.com/a/ecd21855', { waitUntil: 'domcontentloaded' });
  await sleep(2000);
  if (await pg.evaluate(() => !!document.querySelector('#st'))) {
    await pg.$eval('#nm', (e) => (e.value = 'LeadinCheck'));
    await pg.click('#st');
    await sleep(5000);
  }
  const out = await pg.evaluate(() => {
    const ev = window.__ev || [];
    let last = null;
    for (let i = ev.length - 1; i >= 0; i--) { try { const d = JSON.parse(ev[i]); last = d; break; } catch {} }
    return {
      build: document.documentElement.dataset.build || '',
      summary: last ? String(last.summary || '').slice(0, 90) : 'none',
      lead: last && last.strings ? String(last.strings.summary_lead || '') : '',
      head: ((document.querySelector('#head') || {}).innerText || '').replace(/\s+/g, ' ').slice(0, 90),
    };
  });
  console.log(JSON.stringify(out));
  await b.close();
})();
