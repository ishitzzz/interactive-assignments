const puppeteer = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844 });
  p.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 120)); });
  await p.goto('https://ia-demo-host.onrender.com/a/3a539319?build=1', { waitUntil: 'networkidle2' });
  await sleep(1200);
  console.log('GATE', await p.evaluate(() => (document.querySelector('#gate') || {}).innerText || 'none'));
  await p.$eval('#nm', (e) => { e.value = 'Dbg' + Math.floor(Math.random() * 900 + 100); e.dispatchEvent(new Event('input', { bubbles: true })); });
  await p.click('#st');
  await sleep(3000);
  const after = await p.evaluate(() => ({ gate: (document.querySelector('#gate') || {}).innerText || '', cards: document.querySelectorAll('#flow .card').length, body: document.body.innerText.replace(/\s+/g, ' ').slice(0, 220) }));
  console.log('AFTER', JSON.stringify(after));
  await b.close();
})();
