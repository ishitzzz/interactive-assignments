const puppeteer = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844 });
  const posts = [];
  p.on('request', (r) => { if (r.method() === 'POST' && /act/.test(r.url())) posts.push({ u: r.url().replace('https://ia-demo-host.onrender.com', ''), b: (r.postData() || '').slice(0, 160) }); });
  await p.goto('https://ia-demo-host.onrender.com/a/3a539319?build=1', { waitUntil: 'networkidle2' });
  await sleep(900);
  await p.$eval('#nm', (e) => (e.value = 'Probe2'));
  await p.click('#st');
  await sleep(2500);
  const keys = await p.evaluate(() => Object.keys(window).filter((k) => /^(act|S|st|state|room)/i.test(k)).slice(0, 20));
  // advance to the first question
  for (let i = 0; i < 6; i++) {
    const q = await p.evaluate(() => !!document.querySelector('#flow .card:last-child button.opt'));
    if (q) break;
    await p.evaluate(() => { const c = [...document.querySelectorAll('#flow .card')].pop(); const bt = [...c.querySelectorAll('button')].filter((x) => x.offsetParent && !x.disabled); if (bt.length) bt[bt.length - 1].click(); });
    await sleep(900);
  }
  const card = await p.evaluate(() => { const c = document.querySelector('#flow .card:last-child'); return { html: c.outerHTML.replace(/\s+/g, ' ').slice(0, 300), attrs: [...c.attributes].map((a) => a.name + '=' + a.value) }; });
  await p.evaluate(() => document.querySelector('#flow .card:last-child button.opt').click());
  await sleep(1500);
  const fb = await p.evaluate(() => { const c = document.querySelector('#flow .card:last-child'); const f = c.querySelector('.fb'); return { fb: f ? f.outerHTML.replace(/\s+/g, ' ').slice(0, 400) : null, text: c.innerText.replace(/\s+/g, ' ').slice(0, 200) }; });
  console.log(JSON.stringify({ keys, card, fb, posts }, null, 1));
  await b.close();
})();
