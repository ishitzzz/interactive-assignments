const puppeteer = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844 });
  await p.goto('https://ia-demo-host.onrender.com/a/3a539319?build=1', { waitUntil: 'networkidle2' });
  await sleep(900);
  await p.$eval('#nm', (e) => (e.value = 'Probe1'));
  await p.click('#st');
  await sleep(2200);
  for (let i = 0; i < 8; i++) {
    const d = await p.evaluate(() => {
      const c = [...document.querySelectorAll('#flow .card')].pop();
      return c ? c.outerHTML.replace(/\s+/g, ' ').slice(0, 900) : 'no card';
    });
    if (/Which planet|option|opt/i.test(d)) { console.log('CARD:', d); break; }
    const moved = await p.evaluate(() => { const c = [...document.querySelectorAll('#flow .card')].pop(); const bt = [...c.querySelectorAll('button')].filter((x) => x.offsetParent && !x.disabled); if (bt.length) { bt[bt.length - 1].click(); return bt[bt.length - 1].textContent; } return ''; });
    if (!moved) break;
    await sleep(1200);
  }
  await b.close();
})();
