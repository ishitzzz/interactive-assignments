const puppeteer = require('puppeteer-core');
const fs = require('fs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const p = await b.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
  await p.setViewport({ width: 1280, height: 900 });
  await p.goto('https://ia-demo-host.onrender.com/new', { waitUntil: 'domcontentloaded' });
  await sleep(2000);
  await p.evaluate(() => {
    const set = (id, v) => { const e = document.querySelector(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); };
    set('#topic', 'The water cycle');
    set('#level', 'Class 6');
    try { set('#board', 'CBSE'); } catch (e) {}
  });
  await sleep(500);
  await p.click('#go');
  const out = { aid: null, key: null, progress: '', note: '', errs };
  for (let i = 0; i < 40; i++) {
    await sleep(2500);
    const s = await p.evaluate(() => {
      const t = document.body.innerText.replace(/\s+/g, ' ');
      const a = (t.match(/\/a\/([a-z0-9]{6,10})/) || [])[1] || null;
      const k = (t.match(/[?&]key=([A-Za-z0-9_-]{6,30})/) || [])[1] || null;
      return { a, k, t: t.slice(0, 220) };
    });
    out.aid = s.a || out.aid; out.key = s.k || out.key; out.progress = s.t;
    if (s.a) break;
  }
  await p.screenshot({ path: '/tmp/shots/new143.png' });
  fs.writeFileSync('/tmp/newgen.json', JSON.stringify(out));
  console.log(JSON.stringify(out));
  await b.close();
})();
