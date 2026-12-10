const p = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await p.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const pg = await b.newPage();
  await pg.evaluateOnNewDocument(() => {
    try {
      localStorage.setItem('ia-room-3a539319', 'deadbeefdeadbeef');
      localStorage.setItem('ia-tok-deadbeefdeadbeef-Stale1', 'x');
      localStorage.setItem('ia-name', 'Stale1');
    } catch (e) {}
  });
  await pg.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true });
  await pg.goto('https://ia-demo-host.onrender.com/a/3a539319', { waitUntil: 'domcontentloaded' });
  await sleep(3000);
  const s1 = await pg.evaluate(() => ({
    build: document.documentElement.dataset.build || '',
    head: ((document.querySelector('#head') || {}).innerText || '').replace(/\s+/g, ' ').slice(0, 60),
    flow: ((document.querySelector('#flow') || {}).innerText || '').replace(/\s+/g, ' ').slice(0, 90),
    room: localStorage.getItem('ia-room-3a539319'),
    tok: localStorage.getItem('ia-tok-deadbeefdeadbeef-Stale1'),
    stForm: !!document.querySelector('#st'),
  }));
  console.log('after-load ' + JSON.stringify(s1));
  if (s1.stForm) {
    await pg.$eval('#nm', (e) => (e.value = 'Stale1'));
    await pg.click('#st');
    await sleep(4000);
  }
  const s2 = await pg.evaluate(() => ({
    head: ((document.querySelector('#head') || {}).innerText || '').replace(/\s+/g, ' ').slice(0, 60),
    flow: ((document.querySelector('#flow') || {}).innerText || '').replace(/\s+/g, ' ').slice(0, 90),
    room: localStorage.getItem('ia-room-3a539319'),
  }));
  console.log('after-join ' + JSON.stringify(s2));
  await pg.screenshot({ path: '/tmp/shots/stale-token.png' });
  await b.close();
})();
