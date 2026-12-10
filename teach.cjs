const puppeteer = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const p = await b.newPage();
  await p.setViewport({ width: 1265, height: 900, deviceScaleFactor: 1 });
  await p.goto('https://ia-demo-host.onrender.com/t/3a539319', { waitUntil: 'networkidle2' });
  await sleep(3500);
  const txt = await p.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 2600));
  const rows = await p.evaluate(() => [...document.querySelectorAll('tr')].map((tr) => tr.innerText.replace(/\s+/g, ' ')).filter((t) => /S8459/.test(t)));
  const cells = await p.evaluate(() => [...document.querySelectorAll('tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => ({ t: td.innerText.trim().slice(0, 22), title: td.querySelector('span') ? td.querySelector('span').getAttribute('title') : null }))).filter((r) => r.some((c) => /S8459/.test(c.t))));
  await p.screenshot({ path: '/tmp/shots/teacher-142.png' });
  console.log(JSON.stringify({ head: txt.slice(0, 1400), rows, cells }, null, 1));
  await b.close();
})();
