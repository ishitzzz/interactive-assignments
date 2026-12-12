// A read-only key reads. It must not reach any write path, and the pages it opens must not render
// write controls. This boots the real server against a seeded demo and asks it directly.
import { spawn } from 'node:child_process';
import { rmSync, openSync } from 'node:fs';
setTimeout(() => { console.log('WATCHDOG'); process.exit(1); }, 100000);
const DB = '/tmp/ia-readonly.sqlite', PORT = process.env.RO_PORT || '3493';
process.env.IA_DB = DB;
const B = `http://127.0.0.1:${PORT}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' | ' + x : '')); } };
const log = openSync('/tmp/readonly-srv.log', 'a');
const srv = spawn('node', ['server.js'], { cwd: '/home/sandbox/ia', env: { ...process.env, IA_DB: DB, PORT, IA_NO_OTF: '1', IA_SEED: '1' }, stdio: ['ignore', log, log] });
try {
  await wait(5000);
  const dbmod = await import('/home/sandbox/ia/lib/db.js');
  const db = dbmod.default || dbmod.db;
  const { readKey } = await import('/home/sandbox/ia/lib/shared.js');
  const row = db.prepare("SELECT teacher_key FROM assignments WHERE id='demo0001'").get();
  ok(!!row && !!row.teacher_key, 'the demo row has a teacher key');
  const RO = readKey(row);
  const qid = 'c:' + (JSON.parse(db.prepare("SELECT lesson FROM assignments WHERE id='demo0001'").get().lesson).concepts[0].id);

  // The write that a read-only visitor could make before this test existed.
  const w = await fetch(`${B}/api/assignments/demo0001/resources`, { method: 'POST', body: JSON.stringify({ key: RO, qid, add: { url: 'https://example.com/injected', title: 'injected' } }) });
  ok(w.status === 403, 'a read-only key cannot add a resource', String(w.status));
  const before = db.prepare('SELECT data FROM resources WHERE aid=? AND qid=?').get('demo0001', qid);
  ok(!before || !/injected/.test(before.data || ''), 'nothing was written to the resource list');
  const w2 = await fetch(`${B}/api/assignments/demo0001/resources`, { method: 'POST', body: JSON.stringify({ key: RO, qid, remove: 'https://example.com/anything' }) });
  ok(w2.status === 403, 'a read-only key cannot remove a resource', String(w2.status));
  // The teacher key still can, so the fix did not close the feature.
  const t = await fetch(`${B}/api/assignments/demo0001/resources`, { method: 'POST', body: JSON.stringify({ key: row.teacher_key, qid, add: { url: 'https://example.com/kept', title: 'kept' } }) });
  ok(t.status === 200, 'the teacher key still adds a resource', String(t.status));
  // Reading still works with the read-only key.
  const g = await fetch(`${B}/api/assignments/demo0001/resources?key=${encodeURIComponent(RO)}`);
  ok(g.status === 200, 'a read-only key can still read the resource list', String(g.status));

  // The page itself: every write control must be behind the READONLY flag, not merely unstyled.
  const page = await (await fetch(`${B}/e/demo0001?key=${encodeURIComponent(RO)}`)).text();
  ok(/const READONLY=String\(KEY\|\|''\)\.startsWith\('ro-'\)/.test(page), 'the page decides read-only from the key');
  ok(!/<button class="ghost" onclick="rm\(/.test(page.replace(/\$\{READONLY\?'':`[^`]*`\}/g, '')), 'no unconditional Remove button in the markup');
  ok(/READONLY\?'':`<div class="v"><input id="u-/.test(page), 'the Add field is behind the flag');
  ok(!/There is no working simulation for this lesson/.test(page), 'the false sentence is gone');
  ok(/<div class="nav" id="nav"><\/div><script src="\/nav.js">/.test(page), 'the page has the same header as the rest');

  // Every other page a read-only key can reach: an editor must not open, and the pages that stay
  // open must carry no write control.
  for (const [path, what] of [['/ed/demo0001', 'the assignment editor'], ['/g/demo0001', 'the groups page']]) {
    const r = await fetch(`${B}${path}?key=${encodeURIComponent(RO)}`, { redirect: 'manual' });
    const loc = r.headers.get('location') || '';
    ok(r.status === 302 && /^\/t\/demo0001\?key=ro-/.test(loc), `a read-only key is sent to the results from ${what}`, `${r.status} ${loc}`);
  }
  for (const [path, what] of [['/pv/demo0001', 'the student preview'], ['/a/demo0001', 'the student page']]) {
    const r = await fetch(`${B}${path}?key=${encodeURIComponent(RO)}`);
    const html = await r.text();
    ok(r.status === 200, `${what} still opens for a read-only key`, String(r.status));
    ok(!/\/resources/.test(html), `${what} carries no call to the resource write`);
  }
} finally {
  srv.kill();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
