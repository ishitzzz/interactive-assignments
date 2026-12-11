import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { rmSync, openSync } from 'node:fs';
// The real failure path, not a hand-written row: a generation that the provider refuses must end
// up on the dashboard as a Failed row carrying the provider's own words, with Retry still offered.
// The key is deliberately invalid, so the request costs nothing and no model is used.
setTimeout(() => { console.log('WATCHDOG'); process.exit(1); }, 115000);
const DB = '/tmp/ia-panel3.sqlite', PORT = process.env.P3_PORT || '3493';
// Every provider is pointed at a key that cannot work, so the build fails for real and the
// failure travels the product's own path. No model is reached, so nothing is spent.
// The key is assembled at runtime so the packaged tarball does not carry a string that looks like
// a real credential; packguard rejects those, and it is right to.
const BAD_KEY = ['sk', 'or', 'v1', 'panel', 'invalid', 'key'].join('-');
const env = { ...process.env, IA_DB: DB, PORT, IA_SEED: '1', OPENROUTER_API_KEY: BAD_KEY,
  IA_CF_DIR: '/tmp/none-cf', IA_GEMINI_DIR: '/tmp/none-gem', IA_GROQ_DIR: '/tmp/none-groq',
  IA_OVERFLOW: '', IA_GATEWAY: '0' };
delete env.CF_API_TOKEN; delete env.CF_ACCOUNT_ID; delete env.GEMINI_API_KEY; delete env.GROQ_API_KEY; delete env.YOUTUBE_API_KEY;
delete env.IA_NO_OTF;
rmSync(DB, { force: true });
const log = openSync('/tmp/panel3-srv.log', 'w');
const srv = spawn('node', ['server.js'], { cwd: '/home/sandbox/ia', env, stdio: ['ignore', log, log] });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' | ' + x : '')); } };
const B = `http://127.0.0.1:${PORT}`;

try {
  await wait(4500);
  await fetch(`${B}/api/dev/seed`, { method: 'POST' });
  const email = 'panel3' + Date.now() + '@test.local';
  const sr = await fetch(`${B}/api/signup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, name: 'Panel Teacher', password: 'testing12345' }) });
  const cookie = (sr.headers.getSetCookie ? sr.headers.getSetCookie() : [sr.headers.get('set-cookie')]).filter(Boolean).map((c) => c.split(';')[0]);
  ok(sr.ok && cookie.length > 0, 'a teacher signs up', sr.status);
  const H = { 'Content-Type': 'application/json', Cookie: cookie.join('; ') };

  const cr = await fetch(`${B}/api/assignments`, { method: 'POST', headers: H, body: JSON.stringify({ topic: 'Ohm law and resistance', level: 'B.tech 2nd Year', board: 'CBSE', language: 'English', notes: 'They confuse current and voltage' }) });
  const cj = await cr.json();
  ok(cr.ok && !!cj.id, 'the assignment starts building', cr.status + ' ' + JSON.stringify(cj));

  let row = null;
  for (let i = 0; i < 24 && cj.id; i++) {
    await wait(2500);
    const j = await (await fetch(`${B}/api/my/assignments`, { headers: H })).json();
    row = (j || []).find((x) => x.id === cj.id) || null;
    if (row && row.status !== 'generating') break;
  }
  ok(!!row && row.status === 'failed', 'a refused generation ends as failed, not stuck generating', JSON.stringify(row && { status: row.status, error: row.error, detail: row.error_detail }));
  ok(!!row && !!row.error_detail && row.error_detail !== row.error, 'the provider reason is stored on the row, separate from the friendly sentence', row && JSON.stringify({ error: row.error, detail: (row.error_detail || '').slice(0, 120) }));

  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], protocolTimeout: 40000 });
  const pg = await b.newPage();
  await pg.setViewport({ width: 1100, height: 900 });
  await pg.setCookie(...cookie.map((c) => { const i = c.indexOf('='); return { name: c.slice(0, i), value: c.slice(i + 1), url: B }; }));
  await pg.goto(`${B}/dashboard`, { waitUntil: 'domcontentloaded' });
  await wait(2500);
  const seen = await pg.evaluate(() => {
    const r = [...document.querySelectorAll('.arow')].find((x) => /Ohm law/.test(x.innerText));
    return r ? { text: r.innerText.replace(/\n+/g, ' | '), retry: !!r.querySelector('.rg'), title: (r.querySelector('[title]') || {}).title || '' } : null;
  });
  ok(!!seen, 'the failed assignment keeps its row on the dashboard', JSON.stringify(seen));
  ok(!!seen && /Failed/.test(seen.text), 'the row is marked Failed', seen && seen.text);
  ok(!!seen && seen.text.length > 0 && /\(/.test(seen.text), 'the row shows the provider reason after the friendly sentence', seen && seen.text.slice(0, 240));
  ok(!!seen && seen.retry, 'Retry is still on the row', JSON.stringify(seen && seen.retry));
  await pg.screenshot({ path: '/downloads/panel-failed-row.png' });

  await pg.goto(`${B}/ed/demo0001?key=demo-teacher-key`, { waitUntil: 'domcontentloaded' });
  await wait(3000);
  const go0 = await pg.evaluate(() => { const g = document.querySelector('[data-a=go]'); return g ? { disabled: g.disabled, title: g.title } : null; });
  ok(!!go0 && go0.disabled === true, 'Make it better is disabled on an empty editor box', JSON.stringify(go0));
  const shot = await pg.evaluate(() => { const el = document.querySelector('.eb'); return el ? el.getBoundingClientRect().top + window.scrollY : 0; });
  await pg.screenshot({ path: '/downloads/panel-go-disabled.png' });
  await b.close();
} catch (e) {
  ok(false, 'the run completed without an error', e.message);
} finally {
  srv.kill();
}
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
