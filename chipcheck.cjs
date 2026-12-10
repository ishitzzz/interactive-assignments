const puppeteer = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const p = await b.newPage();
  await p.setViewport({ width: 1265, height: 950 });
  await p.goto('http://localhost:3450/t/denom001?key=gk1', { waitUntil: 'networkidle2' });
  await sleep(2500);
  const out = await p.evaluate(() => [...document.querySelectorAll('.card')].map((c) => c.innerText.replace(/\s+/g, ' ')).filter((t) => /^Q\d/.test(t)).slice(0, 2));
  const rows = await p.evaluate(() => [...document.querySelectorAll('table.at tr')].map((r) => r.innerText.replace(/\s+/g, ' ')));
  console.log(JSON.stringify({ out, rows }, null, 1));
  await p.screenshot({ path: '/tmp/shots/teacher-qchip.png', fullPage: true });
  await b.close();
})();
