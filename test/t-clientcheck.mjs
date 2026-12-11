// The check has to run in a real browser on the teacher's machine and come back as a stored verdict.
// This drives the real page in real Chrome and reads the verdict out of the database.
const assert = (await import('node:assert')).default;
const { spawn } = await import('node:child_process');
const { mkdtempSync } = await import('node:fs');
const { tmpdir } = await import('node:os');
const { join } = await import('node:path');
let pass = 0, fail = 0;
const ok = (c, name, extra = '') => { if (c) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name, '-', extra); } };

const good = `<!doctype html><html><head><style>body{margin:0;font:16px system-ui;color:#21242c}</style></head><body>
<canvas id="c" width="380" height="300"></canvas>
<label>speed</label><input id="s" type="range" min="1" max="10" value="5">
<div id="out">5</div>
<script>
const cv=document.getElementById('c'),x=cv.getContext('2d');let v=5;
document.getElementById('s').oninput=(e)=>{v=Number(e.target.value);document.getElementById('out').textContent='path length '+(v*12)+'px';report('speed',v)};
axes({xlabel:'time',ylabel:'height',xticks:[0,1,2],yticks:[0,5,10]});
function draw(){x.clearRect(0,0,380,300);x.strokeStyle='#21242c';x.beginPath();x.moveTo(40,260);x.lineTo(340,260);x.moveTo(40,260);x.lineTo(40,40);x.stroke();
x.strokeStyle='#1865f2';x.beginPath();for(let t=0;t<=1;t+=0.02){x.lineTo(40+t*300,260-(v*12)*Math.sin(Math.PI*t)/3)}x.stroke();requestAnimationFrame(draw)}
draw();report('speed',5);
</script></body></html>`;

// A sim the driver must reject: the page is taller than the 620px student frame, which is one of
// the rules it checks. (Dropping axes() alone is not enough: the rule only applies when the sim
// draws a canvas or an svg the driver can find, so the test would pass for the wrong reason.)
const bad = good.replace('</head>', '<style>html,body{height:900px}</style></head>');

const dir = mkdtempSync(join(tmpdir(), 'ia-cc-'));
const dbFile = join(dir, 'ia.sqlite');
process.env.IA_DB = dbFile;
const port = 3200 + Math.floor(Math.random() * 700);
const srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: String(port), IA_DB: dbFile, IA_SEED: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
let boot = ''; srv.stdout.on('data', (d) => { boot += d; }); srv.stderr.on('data', (d) => { boot += d; });
const B = 'http://127.0.0.1:' + port;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  let up = false;
  for (let i = 0; i < 80 && !up; i++) { try { up = (await fetch(B + '/api/build')).ok; } catch { await sleep(250); } }
  ok(up, 'the server booted', boot.slice(-300));

  const { db } = await import('../lib/db.js');
  db.prepare("INSERT INTO assignments(id,teacher_key,topic,level,board,language,status,created_at,progress) VALUES(?,?,?,?,?,?,'ready',?,?)").run('cc1', 'ck1', 'Projectiles', 'Class 11', '', 'English', Date.now(), 'Ready');
  db.prepare('INSERT INTO sims(aid,sim_id,html) VALUES(?,?,?)').run('cc1', 'sgood', good);
  db.prepare('INSERT INTO sims(aid,sim_id,html) VALUES(?,?,?)').run('cc1', 'sbad', bad);

  const puppeteer = (await import('puppeteer-core')).default;
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const check = async (sid) => {
    const page = await browser.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(B + '/api/assignments/cc1/sim/' + sid + '/checkpage?key=ck1', { waitUntil: 'domcontentloaded' });
    let row = null;
    for (let i = 0; i < 80; i++) {
      const r = db.prepare('SELECT verdict, verdict_hash, verdict_at FROM sims WHERE aid=? AND sim_id=?').get('cc1', sid);
      if (r && r.verdict) { row = r; break; }
      await sleep(250);
    }
    await page.close();
    return { row, errs };
  };

  const a = await check('sgood');
  ok(!!a.row, 'a verdict came back for the good sim', JSON.stringify(a.errs).slice(0, 300));
  ok(a.row && a.row.verdict === 'pass', 'the good sim is recorded as a pass', a.row && a.row.verdict);

  const { simHash } = await import('../lib/simverdict.js');
  ok(a.row && a.row.verdict_hash === simHash(good), 'the first verdict is bound to the hash of its sim', a.row && a.row.verdict_hash);

  // The negative direction, in the browser, which is the only place it counts: a sim that never
  // calls axes() must be rejected by the same driver the server check runs.
  const noAxes = good.replace("axes({xlabel:'time',ylabel:'height',xticks:[0,1,2],yticks:[0,5,10]});", '');
  const tall = good.replace('</head>', '<style>html,body{height:900px}</style></head>');
  db.prepare('INSERT INTO sims(aid,sim_id,html) VALUES(?,?,?)').run('cc1', 'snoaxes', noAxes);
  db.prepare('INSERT INTO sims(aid,sim_id,html) VALUES(?,?,?)').run('cc1', 'stall', tall);
  const b = await check('snoaxes');
  ok(!!b.row, 'a verdict came back for the sim with no axes() call', JSON.stringify(b.errs).slice(0, 300));
  ok(b.row && b.row.verdict === 'fail', 'a sim with no axes() call fails in the browser', b.row && b.row.verdict);
  const c = await check('stall');
  ok(!!c.row, 'a verdict came back for the too-tall sim', JSON.stringify(c.errs).slice(0, 300));
  ok(c.row && c.row.verdict === 'fail', 'a sim taller than the frame fails in the browser', c.row && c.row.verdict);

  const throwsOnLoad = good.replace('<script>', '<script>throw new Error("boom on load");');
  const lateOnly = good.replace("draw();report('speed',5);", "document.addEventListener('DOMContentLoaded', () => { draw(); report('speed',5); });");
  db.prepare('INSERT INTO sims(aid,sim_id,html) VALUES(?,?,?)').run('cc1', 'sthrow', throwsOnLoad);
  db.prepare('INSERT INTO sims(aid,sim_id,html) VALUES(?,?,?)').run('cc1', 'slate', lateOnly);
  const d = await check('sthrow');
  ok(d.row && d.row.verdict === 'fail', 'a sim that throws on load fails in the browser', d.row && d.row.verdict);
  const e2 = await check('slate');
  ok(e2.row && e2.row.verdict === 'fail', 'a sim that only works from DOMContentLoaded fails the late-mount phase', e2.row && e2.row.verdict);

  await browser.close();
  console.log('--- server verdict lines ---');
  for (const l of boot.split('\n')) if (l.includes('simverdict')) console.log(l.slice(0, 400));
} catch (e) {
  ok(false, 'the run completed without an error', e.message);
}
srv.kill();
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
