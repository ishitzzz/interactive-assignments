import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { rmSync, openSync } from 'node:fs';
// Teacher-panel pass: the demo teacher link must open the results screen, /alt must be its own page
// again, /gallery must not be titled "ready", and a phone must be able to reach the section links.
setTimeout(() => { console.log('WATCHDOG'); process.exit(1); }, 115000);
const DB = '/tmp/ia-panel.sqlite', PORT = process.env.PN_PORT || '3495';
process.env.IA_DB = DB;
const env = { ...process.env, IA_DB: DB, PORT, IA_SEED: '1', IA_NO_OTF: '1' };
delete env.DEMO_TEACHER_KEY;
rmSync(DB, { force: true });
const log = openSync('/tmp/panel-srv.log', 'w');
const srv = spawn('node', ['server.js'], { cwd: '/home/sandbox/ia', env, stdio: ['ignore', log, log] });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' | ' + x : '')); } };
const B = `http://127.0.0.1:${PORT}`;

try {
  await wait(4500);
  await fetch(`${B}/api/dev/seed`, { method: 'POST' });

  const kr = await fetch(`${B}/api/assignments/demo0001/key-review?key=demo-teacher-key`);
  ok(kr.status === 200, 'the demo teacher key is accepted by the results API', String(kr.status));

  const homeHtml = await (await fetch(`${B}/`)).text();
  ok(/href="\/t\/demo0001\?key=demo-teacher-key"/.test(homeHtml), 'the landing links a reviewer to the demo teacher view, not only the student one');

  const alt = await fetch(`${B}/alt`, { redirect: 'manual' });
  const ah = alt.status === 200 ? await alt.text() : '';
  ok(alt.status === 200 && /great assignments teach back/i.test(ah), '/alt is its own page again, not a redirect to /', String(alt.status));
  const home = await (await fetch(`${B}/`)).text();
  ok(home !== ah, '/alt is not byte-identical to /', 'both ' + home.length + '/' + ah.length);

  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], protocolTimeout: 40000 });
  const pg = await b.newPage();
  await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  // The results page renders its own verdict, so read it in a browser rather than in the shell HTML.
  for (const [path, label] of [['/t/demo0001?key=demo-teacher-key', 'results'], ['/ed/demo0001?key=demo-teacher-key', 'editor']]) {
    await pg.goto(`${B}${path}`, { waitUntil: 'domcontentloaded' });
    await wait(2500);
    const seen = await pg.evaluate(() => ({ text: document.body.innerText.slice(0, 400), invalid: /not valid/i.test(document.body.innerText) }));
    ok(!seen.invalid && seen.text.trim().length > 20, 'the documented demo teacher link opens the ' + label + ' screen', JSON.stringify(seen).slice(0, 200));
    if (label === 'results') await pg.screenshot({ path: process.env.PN_SHOT_RESULTS || '/downloads/panel-demo-results.png' });
  }

  await pg.goto(`${B}/gallery`, { waitUntil: 'domcontentloaded' });
  await wait(1500);
  ok((await pg.title()) === 'Visualization gallery', '/gallery is not titled "ready"', await pg.title());

  await pg.goto(`${B}/`, { waitUntil: 'domcontentloaded' });
  await wait(800);
  const before = await pg.evaluate(() => {
    const vis = (a) => a.filter((x) => x.offsetParent !== null).length;
    return { links: vis([...document.querySelectorAll('.hd nav a')]), menu: vis([...document.querySelectorAll('.hd .menu')]) };
  });
  ok(before.menu === 1, 'a phone shows a menu button in the header', JSON.stringify(before));
  ok(before.links === 0, 'the section links start hidden on a phone (that is what the menu is for)', JSON.stringify(before));
  await pg.click('.hd .menu');
  await wait(400);
  const after = await pg.evaluate(() => {
    const links = [...document.querySelectorAll('.hd nav a')].filter((x) => x.offsetParent !== null);
    return { n: links.length, texts: links.map((x) => x.textContent.trim()), inView: links.every((x) => { const r = x.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; }), expanded: document.querySelector('.hd .menu').getAttribute('aria-expanded') };
  });
  ok(after.n === 3 && after.inView && after.expanded === 'true', 'tapping the menu reveals How it works, Together and For teachers on screen', JSON.stringify(after));
  await pg.screenshot({ path: process.env.PN_SHOT || '/downloads/panel-phone-menu.png' });
  const nav = await pg.evaluate(async () => { const a = [...document.querySelectorAll('.hd nav a')].find((x) => /How it works/.test(x.textContent)); a.click(); await new Promise((r) => setTimeout(r, 600)); return { hash: location.hash, y: window.scrollY }; });
  ok(nav.hash === '#how' && nav.y > 100, 'the revealed link actually goes to its section', JSON.stringify(nav));
  await b.close();
} catch (e) {
  ok(false, 'the run completed without an error', e.message);
} finally {
  srv.kill();
}
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
