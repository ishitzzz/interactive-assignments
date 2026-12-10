const puppeteer = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  for (const [aid, bid] of [['demo0001', 'sim1']]) {
    const p = await b.newPage();
    await p.setViewport({ width: 316, height: 700, isMobile: true, hasTouch: true });
    await p.goto('http://localhost:3450/api/sim/' + aid + '/' + bid, { waitUntil: 'networkidle2' });
    await sleep(2500);
    const m = await p.evaluate(() => ({
      ranges: document.querySelectorAll('input[type=range]').length,
      labels: [...document.querySelectorAll('label,.lbl,.ctl')].map((e) => e.innerText.replace(/\s+/g, ' ').slice(0, 30)).slice(0, 8),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      docW: document.documentElement.scrollWidth,
      body: document.body.innerText.replace(/\s+/g, ' ').slice(0, 200),
    }));
    console.log(JSON.stringify({ aid, bid, ...m }));
    await p.screenshot({ path: '/tmp/shots/sim390-' + aid + '.png', fullPage: true });
    await p.close();
  }
  await b.close();
})();
