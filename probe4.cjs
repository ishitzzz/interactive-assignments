const puppeteer = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844 });
  await p.goto('https://ia-demo-host.onrender.com/a/3a539319?build=1', { waitUntil: 'networkidle2' });
  await sleep(1000);
  await p.$eval('#nm', (e, n) => { e.value = n; e.dispatchEvent(new Event('input', { bubbles: true })); }, 'Dbg' + Math.floor(Math.random() * 900 + 100));
  await p.click('#st');
  await sleep(2500);
  for (let i = 0; i < 6; i++) {
    const q = await p.evaluate(() => !!document.querySelector('#flow .card:last-child button.opt'));
    if (q) break;
    await p.evaluate(() => { const g = [...document.querySelectorAll('button')].filter((x) => x.offsetParent && !x.disabled && /Continue/.test(x.innerText)); if (g.length) g[g.length - 1].click(); });
    await sleep(900);
  }
  await p.evaluate(() => document.querySelector('#qbs').click());
  await sleep(1500);
  await p.evaluate(() => document.querySelector('#flow .card:last-child button.opt').click());
  await sleep(300);
  await p.evaluate(() => { const c = document.querySelector('#qbc'); if (c && !c.hidden) c.click(); });
  await sleep(2000);
  const after = await p.evaluate(() => ({ card: document.querySelector('#flow .card:last-child').outerHTML.replace(/\s+/g, ' ').slice(0, 700), btns: [...document.querySelectorAll('button')].filter((x) => x.offsetParent && !x.disabled).map((x) => (x.id || '') + ':' + x.className + ':' + x.innerText.trim().slice(0, 14)) }));
  console.log(JSON.stringify(after, null, 1));
  await b.close();
})();
