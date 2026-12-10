const puppeteer = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844 });
  await p.goto('https://ia-demo-host.onrender.com/a/3a539319?build=1', { waitUntil: 'networkidle2' });
  await sleep(900);
  await p.$eval('#nm', (e, n) => { e.value = n; e.dispatchEvent(new Event('input', { bubbles: true })); }, 'Dbg' + Math.floor(Math.random() * 900 + 100));
  await p.click('#st');
  await sleep(2400);
  for (let i = 0; i < 6; i++) {
    const q = await p.evaluate(() => !!document.querySelector('#flow .card:last-child button.opt'));
    if (q) break;
    await p.evaluate(() => { const g = [...document.querySelectorAll('button')].filter((x) => x.offsetParent && !x.disabled && /Continue/.test(x.innerText)); if (g.length) g[g.length - 1].click(); });
    await sleep(900);
  }
  await p.evaluate(() => document.querySelector('#qbs').click());
  await sleep(1400);
  for (let k = 0; k < 4; k++) {
    await p.evaluate(async () => {
      const c = document.querySelector('#flow .card:last-child');
      const o = [...c.querySelectorAll('button.opt')].filter((x) => x.offsetParent && !x.disabled)[0];
      if (o) { o.click(); await new Promise((r) => setTimeout(r, 200)); }
      const chk = document.querySelector('#qbc'); if (chk && !chk.hidden && !chk.disabled) chk.click();
      await new Promise((r) => setTimeout(r, 900));
    });
    const wrong = await p.evaluate(() => !![...document.querySelectorAll('button')].find((x) => /Pick another/.test(x.innerText) && x.offsetParent));
    if (!wrong) break;
    await p.evaluate(() => { const g = [...document.querySelectorAll('button')].find((x) => /Pick another/.test(x.innerText) && x.offsetParent); if (g) g.click(); });
    await sleep(600);
  }
  const info = await p.evaluate(() => ({
    btns: [...document.querySelectorAll('button')].filter((x) => x.offsetParent && !x.disabled).map((x) => ({ id: x.id || '', cls: x.className, t: x.innerText.trim().slice(0, 18) })),
    tail: document.querySelector('#flow .card:last-child').outerHTML.replace(/\s+/g, ' ').slice(-380),
    qbn: (document.querySelector('#qbn') || {}).textContent || '',
  }));
  console.log(JSON.stringify(info, null, 1));
  await b.close();
})();
