// A retry on an old assignment used to be failed on its first status poll, because the eight-minute
// clock ran from when the row was created rather than from when the build started. A teacher was
// told their build had failed while it was still working.
const assert = (await import('node:assert')).default;
const { spawn } = await import('node:child_process');
const { mkdtempSync } = await import('node:fs');
const { tmpdir } = await import('node:os');
const { join } = await import('node:path');
let pass = 0, fail = 0;
const ok = (c, name, extra = '') => { if (c) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name, '-', extra); } };

const dir = mkdtempSync(join(tmpdir(), 'ia-retry-'));
const dbFile = join(dir, 'ia.sqlite');
const port = 3100 + Math.floor(Math.random() * 800);
process.env.IA_DB = dbFile;
const srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: String(port), IA_DB: dbFile, IA_SEED: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
let boot = '';
srv.stdout.on('data', (d) => { boot += d; }); srv.stderr.on('data', (d) => { boot += d; });
const B = 'http://127.0.0.1:' + port;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  let up = false;
  for (let i = 0; i < 80 && !up; i++) { try { const r = await fetch(B + '/api/build'); up = r.ok; } catch { await sleep(250); } }
  ok(up, 'the server booted', boot.slice(-300));

  const { db } = await import('../lib/db.js');
  const now = Date.now();
  db.prepare("INSERT INTO assignments(id,teacher_key,topic,level,board,language,status,created_at,progress,gen_started_at) VALUES(?,?,?,?,?,?,'generating',?,?,?)")
    .run('oldretry', 'k1', 'Fractions', 'Class 6', '', 'English', now - 2 * 3600e3, 'Building the lesson', now - 5000);
  const j1 = await (await fetch(B + '/api/assignments/oldretry/status')).json();
  ok(j1.status === 'generating', 'a retry on an old assignment is not failed while it is running', JSON.stringify(j1));

  // A build genuinely past eight minutes with nothing running behind it must still fail.
  db.prepare('UPDATE assignments SET gen_started_at=? WHERE id=?').run(now - 9 * 60e3, 'oldretry');
  const j2 = await (await fetch(B + '/api/assignments/oldretry/status')).json();
  ok(j2.status === 'failed', 'a build past eight minutes with nothing running still fails', JSON.stringify(j2));

  // And one past eight minutes whose stage is still reporting stays alive.
  db.prepare("UPDATE assignments SET status='generating', error=NULL WHERE id=?").run('oldretry');
  db.prepare("INSERT INTO jobs(aid,stage,status,attempts,error,updated) VALUES(?,?,?,?,?,?)").run('oldretry', 'sims', 'running', 1, null, Date.now());
  const j3 = await (await fetch(B + '/api/assignments/oldretry/status')).json();
  ok(j3.status === 'generating', 'a stage still running keeps the row alive past eight minutes', JSON.stringify(j3));
} catch (e) {
  ok(false, 'the run completed without an error', e.message);
}
srv.kill();
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
