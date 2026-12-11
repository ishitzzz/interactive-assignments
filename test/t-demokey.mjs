import { spawn } from 'node:child_process';
import { rmSync, openSync } from 'node:fs';
// A running install restores its database from a snapshot, so the demo row can still carry a key
// generated before DEMO_TEACHER_KEY existed, and the front page's teacher link then lands on
// "This teacher link is not valid". The repair has to happen at boot, not only at first seed.
setTimeout(() => { console.log('WATCHDOG'); process.exit(1); }, 100000);
const DB = '/tmp/ia-demokey.sqlite', PORT = process.env.DK_PORT || '3491';
// An install may set its own demo key. The front page's teacher link must carry the key this
// server actually accepts, not the literal in the html file.
process.env.DEMO_TEACHER_KEY = 'custom-demo-key-for-test';
process.env.IA_DB = DB;
const B = `http://127.0.0.1:${PORT}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' | ' + x : '')); } };
const boot = (seed) => {
  const env = { ...process.env, IA_DB: DB, PORT, IA_NO_OTF: '1' };
  if (seed) env.IA_SEED = '1'; else delete env.IA_SEED;
  const log = openSync('/tmp/demokey-srv.log', 'a');
  return spawn('node', ['server.js'], { cwd: '/home/sandbox/ia', env, stdio: ['ignore', log, log] });
};

try {
  rmSync(DB, { force: true });
  let srv = boot(true);
  await wait(4500);
  const first = await fetch(`${B}/t/demo0001?key=custom-demo-key-for-test`);
  ok(first.status === 200, 'a fresh seed answers the configured demo key', String(first.status));
  srv.kill();
  await wait(1200);

  // Make the row look like a restored snapshot from before the key had a default.
  const dbmod = await import('/home/sandbox/ia/lib/db.js');
  const db = dbmod.default || dbmod.db;
  db.prepare("UPDATE assignments SET teacher_key=? WHERE id='demo0001'").run('stale-random-key');
  const stale = db.prepare("SELECT teacher_key FROM assignments WHERE id='demo0001'").get();
  ok(stale && stale.teacher_key === 'stale-random-key', 'the stored row now carries an old random key', JSON.stringify(stale));

  srv = boot(false);
  await wait(4500);
  const after = db.prepare("SELECT teacher_key FROM assignments WHERE id='demo0001'").get();
  ok(after && after.teacher_key === 'custom-demo-key-for-test', 'boot repairs the demo key on a running install', JSON.stringify(after));
  // The page's own script contains the words "not valid", so the honest check is the API the page
  // calls: if that answers, the teacher view renders.
  const api = await fetch(`${B}/api/assignments/demo0001/results?key=custom-demo-key-for-test`);
  ok(api.status === 200, 'the demo teacher link gets results after the repair', String(api.status));
  const page = await fetch(`${B}/t/demo0001?key=demo-teacher-key`);
  ok(page.status === 200, 'the results page itself loads', String(page.status));
  const landing = await (await fetch(`${B}/`)).text();
  const link = (landing.match(/\/t\/demo0001\?key=[^"'&]+/) || [''])[0];
  const published = decodeURIComponent((link.split('key=')[1] || ''));
  ok(published.startsWith('ro-'), 'the front page link carries a read-only key, not the write key', published);
  ok(published !== 'custom-demo-key-for-test', 'the write key never appears in page html', published);
  const roResults = await fetch(`${B}/api/assignments/demo0001/results?key=${encodeURIComponent(published)}`);
  ok(roResults.status === 200, 'the published read-only key opens results', String(roResults.status));
  const roLesson = await fetch(`${B}/api/assignments/demo0001/lesson?key=${encodeURIComponent(published)}`);
  ok(roLesson.status === 200, 'the published read-only key reads the lesson', String(roLesson.status));
  const roWrite = await fetch(`${B}/api/assignments/demo0001/block/b4/improve?key=${encodeURIComponent(published)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: published, instruction: 'x' }) });
  ok(roWrite.status === 403, 'the published read-only key is refused on a write', String(roWrite.status));
  const custom = await fetch(`${B}/api/assignments/demo0001/results?key=custom-demo-key-for-test`);
  ok(custom.status === 200, 'the configured demo key opens results', String(custom.status));
  const old = await fetch(`${B}/api/assignments/demo0001/results?key=stale-random-key`);
  ok(old.status !== 200, 'the old key no longer opens the teacher view', String(old.status));
  srv.kill();
} catch (e) {
  ok(false, 'the run completed without an error', e.message);
}
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
