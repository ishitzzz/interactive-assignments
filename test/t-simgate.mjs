// The gate: a sim is served only when a check came back as a pass for exactly those bytes.
const { spawn } = await import('node:child_process');
const { mkdtempSync } = await import('node:fs');
const { tmpdir } = await import('node:os');
const { join } = await import('node:path');
let pass = 0, fail = 0;
const ok = (c, name, extra = '') => { if (c) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name, '-', extra); } };

const dir = mkdtempSync(join(tmpdir(), 'ia-gate-'));
const dbFile = join(dir, 'ia.sqlite');
process.env.IA_DB = dbFile;
const port = 3400 + Math.floor(Math.random() * 500);
const srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: String(port), IA_DB: dbFile, IA_SEED: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
let boot = ''; srv.stdout.on('data', (d) => { boot += d; }); srv.stderr.on('data', (d) => { boot += d; });
const B = 'http://127.0.0.1:' + port;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  let up = false;
  for (let i = 0; i < 80 && !up; i++) { try { up = (await fetch(B + '/api/build')).ok; } catch { await sleep(250); } }
  ok(up, 'the server booted', boot.slice(-300));

  const { db } = await import('../lib/db.js');
  const { simHash } = await import('../lib/simverdict.js');
  const html = '<!doctype html><html><body><canvas></canvas><script>axes({xlabel:"t"})</script></body></html>';
  db.prepare("INSERT INTO assignments(id,teacher_key,topic,level,board,language,status,created_at,progress) VALUES(?,?,?,?,?,?,'ready',?,?)").run('g1', 'gk1', 'T', 'L', '', 'English', Date.now(), 'Ready');
  db.prepare('INSERT INTO sims(aid,sim_id,html) VALUES(?,?,?)').run('g1', 's1', html);

  const body = async () => (await fetch(B + '/api/sim/g1/s1')).text();

  const none = await body();
  ok(/Interactive part unavailable/.test(none), 'a sim with no verdict is not served', none.slice(0, 80));
  ok(!none.includes('axes({xlabel'), 'the unverified sim html never reaches the student');

  db.prepare("UPDATE sims SET verdict='pass', verdict_hash=? WHERE aid=? AND sim_id=?").run(simHash(html), 'g1', 's1');
  const good = await body();
  ok(good.includes('axes({xlabel'), 'a sim with a passing verdict for its own bytes is served', good.slice(0, 80));

  db.prepare("UPDATE sims SET verdict='pass', verdict_hash=? WHERE aid=? AND sim_id=?").run(simHash(html + ' '), 'g1', 's1');
  const wrongHash = await body();
  ok(/Interactive part unavailable/.test(wrongHash), 'a pass recorded for different bytes is not trusted');

  db.prepare("UPDATE sims SET verdict='fail', verdict_hash=? WHERE aid=? AND sim_id=?").run(simHash(html), 'g1', 's1');
  const failed = await body();
  ok(/Interactive part unavailable/.test(failed), 'a failing verdict is not served');

  // The verdict is what decides a rebuild: a sim that passed must not count as needing one.
  const { simsNeedingBuild } = await import('../lib/shared.js');
  const lesson = { blocks: [{ type: 'sim', id: 's1' }] };
  db.prepare("UPDATE sims SET verdict='pass', verdict_hash=? WHERE aid=? AND sim_id=?").run(simHash(html), 'g1', 's1');
  ok(simsNeedingBuild('g1', lesson).length === 0, 'a sim that passed does not count as needing a build');
  db.prepare("UPDATE sims SET verdict='fail' WHERE aid=? AND sim_id=?").run('g1', 's1');
  ok(simsNeedingBuild('g1', lesson).length === 1, 'a sim that failed does count as needing one');

  // A check that could not run in the teacher's browser is not a pass and not a served sim.
  db.prepare("UPDATE sims SET verdict='unknown', verdict_hash=? WHERE aid=? AND sim_id=?").run(simHash(html), 'g1', 's1');
  ok(/Interactive part unavailable/.test(await body()), 'an unknown verdict is not served');
} catch (e) {
  ok(false, 'the run completed without an error', e.message);
}
srv.kill();
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
