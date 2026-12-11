import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { rmSync, openSync } from 'node:fs';
// Two panel findings. A generation that fails must leave its row on the dashboard with the
// provider's own words, not vanish behind one friendly sentence. And in the editor, "Make it
// better" must not be clickable when there is nothing to act on.
setTimeout(() => { console.log('WATCHDOG'); process.exit(1); }, 115000);
const DB = '/tmp/ia-panel2.sqlite', PORT = process.env.P2_PORT || '3494';
process.env.IA_DB = DB;
const env = { ...process.env, IA_DB: DB, PORT, IA_SEED: '1', IA_NO_OTF: '1' };
rmSync(DB, { force: true });
const log = openSync('/tmp/panel2-srv.log', 'w');
const srv = spawn('node', ['server.js'], { cwd: '/home/sandbox/ia', env, stdio: ['ignore', log, log] });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' | ' + x : '')); } };
const B = `http://127.0.0.1:${PORT}`;

try {
  await wait(4500);
  const sd = await (await fetch(`${B}/api/dev/seed`, { method: 'POST' })).json();
  const dbmod = await import('/home/sandbox/ia/lib/db.js');
  const db = dbmod.default || dbmod.db;

  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], protocolTimeout: 40000 });
  const pg = await b.newPage();
  await pg.setViewport({ width: 1100, height: 900 });

  // A teacher account, then a failed row written the way the product writes one.
  const email = 'panel' + Date.now() + '@test.local';
  const sr = await fetch(`${B}/api/signup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, name: 'Panel Teacher', password: 'testing12345' }) });
  const cookie = (sr.headers.getSetCookie ? sr.headers.getSetCookie() : [sr.headers.get('set-cookie')]).filter(Boolean).map((c) => c.split(';')[0]);
  ok(sr.ok && cookie.length > 0, 'a teacher account signs up and gets a session cookie', sr.status + ' ' + JSON.stringify(cookie));
  await pg.setCookie(...cookie.map((c) => { const i = c.indexOf('='); return { name: c.slice(0, i), value: c.slice(i + 1), url: B }; }));
  const me = db.prepare('SELECT id FROM users WHERE email=?').get(email);
  ok(!!me, 'the teacher account exists in the database', email);

  if (me) {
    const id = 'fail' + Date.now().toString(36);
    db.prepare("INSERT INTO assignments(id,teacher_key,topic,level,board,language,status,error,error_detail,created_at,owner_id,title) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)")
      .run(id, 'k', 'Ohm law', 'B.tech 2nd Year', 'CBSE', 'English', 'failed',
        'We could not build this one right now. Please try again in a minute.',
        'provider 503: model overloaded, no route available', Date.now(), me.id, 'Ohm law');
    await pg.goto(`${B}/dashboard`, { waitUntil: 'domcontentloaded' });
    await wait(2500);
    const row = await pg.evaluate(() => {
      const rows = [...document.querySelectorAll('.arow')];
      const r = rows.find((x) => /Ohm law/.test(x.innerText));
      return r ? { text: r.innerText.replace(/\n+/g, ' | '), hasRetry: !!r.querySelector('.rg') } : null;
    });
    ok(!!row, 'the failed generation still has a row on the dashboard', JSON.stringify(row));
    ok(!!row && /Failed/.test(row.text), 'the row says Failed', row && row.text);
    ok(!!row && /model overloaded|503/.test(row.text), 'the row carries the provider reason, not just the friendly line', row && row.text.slice(0, 200));
    ok(!!row && row.hasRetry, 'the row still offers Retry', JSON.stringify(row && row.hasRetry));
  }

  // Editor: Make it better is inert until there is something to act on.
  await pg.goto(`${B}/ed/${sd.id}?key=demo-teacher-key`, { waitUntil: 'domcontentloaded' });
  await wait(3000);
  const before = await pg.evaluate(() => {
    const ta = document.querySelector('.ask textarea');
    const go = document.querySelector('[data-a=go]');
    return { hasTa: !!ta, hasGo: !!go, disabled: go ? go.disabled : null };
  });
  ok(before.hasTa && before.hasGo && before.disabled === true, 'Make it better starts disabled with an empty box', JSON.stringify(before));
  await pg.evaluate(() => { const ta = document.querySelector('.ask textarea'); ta.value = 'make it easier'; ta.dispatchEvent(new Event('input', { bubbles: true })); });
  await wait(300);
  const after = await pg.evaluate(() => { const go = document.querySelector('[data-a=go]'); return { disabled: go.disabled }; });
  ok(after.disabled === false, 'it enables once the box has text', JSON.stringify(after));
  await b.close();
} catch (e) {
  ok(false, 'the run completed without an error', e.message);
} finally {
  srv.kill();
}
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
