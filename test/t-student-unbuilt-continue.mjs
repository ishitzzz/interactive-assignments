// A student whose lesson has an unbuilt sim must still get through the lesson. The sim stage used to
// hold the student at "Move a slider or button above first" with nothing to move. The notice now tells
// the page it is unavailable, so the continue button opens and the student reaches the questions.
import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';

const SRC = process.env.IA_SRC_DB || '/tmp/ia-dyn3/dyn2.sqlite';
const AID = process.env.IA_AID || 'dyn3b';
const PORT = 32194;
const dir = mkdtempSync(join(tmpdir(), 'ia-stud-'));
const dbf = join(dir, 'db.sqlite');
copyFileSync(SRC, dbf);
const srv = spawn('node', ['server.js'], { cwd: new URL('..', import.meta.url).pathname, env: { ...process.env, IA_DB: dbf, PORT: String(PORT) }, stdio: ['ignore', 'ignore', 'ignore'] });
const stop = () => { try { srv.kill('SIGKILL'); } catch {} };
process.on('exit', stop);
for (let i = 0; i < 80; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/healthz`); if (r.ok) break; } catch {} await new Promise(r => setTimeout(r, 250)); }

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
try {
  const p = await b.newPage();
  await p.setViewport({ width: 1200, height: 900 });
  const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  await p.goto(`http://127.0.0.1:${PORT}/a/${AID}`, { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1200));
  const name = await p.$('input[type=text], input:not([type])');
  if (name) await name.type('Test Student');
  // Walk to the sim stage.
  let atSim = false;
  for (let i = 0; i < 25; i++) {
    atSim = await p.evaluate(() => !!document.querySelector('iframe'));
    if (atSim) break;
    const clicked = await p.evaluate(() => {
      const btns = [...document.querySelectorAll('button, a.btn')].filter(x => x.offsetParent !== null && !x.disabled);
      const want = btns.find(x => /^(start|begin|continue|next|got it|let.?s go|show me|try it|ok)\b/i.test(x.innerText.trim()));
      const pick = want || btns[0];
      if (pick) { pick.click(); return true; }
      return false;
    });
    await new Promise(r => setTimeout(r, 900));
    if (!clicked) break;
  }
  assert.equal(atSim, true, 'reached the sim stage');
  await new Promise(r => setTimeout(r, 2500));
  const frames = p.frames().filter(f => f !== p.mainFrame());
  const texts = [];
  for (const f of frames) { try { texts.push((await f.evaluate(() => document.body ? document.body.innerText.trim() : '')).slice(0, 80)); } catch {} }
  assert.ok(texts.some(t => /Interactive part unavailable for this lesson/.test(t)), 'the sim frame shows the notice, got ' + JSON.stringify(texts));
  const gate = await p.evaluate(() => {
    const bt = document.querySelector('.nxt button[data-sim]');
    return bt ? { text: bt.innerText.trim(), disabled: bt.disabled, note: bt.parentNode.innerText.trim() } : null;
  });
  assert.ok(gate, 'the continue button is on the page');
  assert.equal(gate.disabled, false, 'the student can continue past an unavailable sim, button said: ' + JSON.stringify(gate));
  assert.match(gate.text, /Continue/i, 'the button reads Continue, got ' + gate.text);
  assert.ok(!/Move a slider/i.test(gate.note), 'the slider hint is gone, got: ' + gate.note);
  await p.screenshot({ path: '/downloads/assignloop-sim-unavailable-student.png' });
  await p.click('.nxt button[data-sim]');
  await new Promise(r => setTimeout(r, 1500));
  const after = await p.evaluate(() => document.body.innerText.slice(0, 300));
  assert.ok(!/Interactive part unavailable/.test(after.split('\n')[0] || ''), 'the student moved off the sim stage');
  assert.deepEqual(errs, [], 'no page errors: ' + errs.join(' | '));
  console.log('Student with an unbuilt sim: sees the notice, the continue button opens, the lesson goes on');
} finally { await b.close(); stop(); }
