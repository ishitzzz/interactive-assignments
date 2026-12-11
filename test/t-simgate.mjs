import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { rmSync, openSync } from 'node:fs';
// A simulation block is optional practice, and its Continue used to open only after a slider move,
// with nothing on screen saying so: a student who ignored the sim was stuck. This walks to the sim
// on a phone viewport without touching it and fails unless a way forward is visible and works.
setTimeout(() => { console.log('WATCHDOG'); process.exit(1); }, 115000);
const DB = '/tmp/ia-simgate.sqlite', PORT = process.env.SG_PORT || '3498';
process.env.IA_DB = DB;
const env = { ...process.env, IA_DB: DB, PORT, IA_SEED: '1', IA_NO_OTF: '1' };
rmSync(DB, { force: true });
const log = openSync('/tmp/simgate-srv.log', 'w');
const srv = spawn('node', ['server.js'], { cwd: '/home/sandbox/ia', env, stdio: ['ignore', log, log] });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' | ' + x : '')); } };

try {
  await wait(4000);
  const sd = await (await fetch(`http://127.0.0.1:${PORT}/api/dev/seed`, { method: 'POST' })).json();
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], protocolTimeout: 40000 });
  const pg = await b.newPage();
  await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await pg.goto(`http://127.0.0.1:${PORT}/a/${sd.id}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await wait(1200);
  await pg.type('#nm', 'Researcher');
  await pg.click('#st');
  await pg.waitForFunction(() => document.querySelector('#flow .card'), { timeout: 25000 });
  await wait(1500);

  // Walk forward with Continue only. The sim iframe is never touched, which is the whole point.
  let sim = null;
  for (let step = 0; step < 10 && !sim; step++) {
    sim = await pg.evaluate(() => {
      const row = document.querySelector('.nxt.simnxt');
      if (!row) return null;
      const inView = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight + 1 && r.width > 0; };
      const cont = row.querySelector('button[data-sim]');
      const skip = row.querySelector('.simskip');
      const note = row.querySelector('.nh');
      return {
        hasContinue: !!cont, continueDisabled: cont ? cont.disabled : null,
        hasSkip: !!skip, skipEnabled: skip ? !skip.disabled : null, skipInView: inView(skip),
        noteText: note ? note.innerText.trim() : '', noteInView: inView(note),
        rowInView: inView(row),
      };
    });
    if (sim) break;
    const moved = await pg.evaluate(() => {
      // Only ever press Continue. Pressing the skip here would hide the very block under test.
      if (document.querySelector('.nxt.simnxt')) return false;
      const n = document.querySelector('.nxt > button:first-child');
      if (!n || n.disabled || n.offsetParent === null) return false;
      n.click(); return true;
    });
    await wait(moved ? 1300 : 1000);
  }

  ok(!!sim, 'the sim block is reachable without touching the simulation', JSON.stringify(sim));
  if (sim) {
    console.log('  sim row: ' + JSON.stringify(sim));
    ok(sim.continueDisabled === true, 'Continue stays closed until the student uses the sim', String(sim.continueDisabled));
    ok(sim.noteText.length > 20 && sim.noteInView === true, 'a line on screen says what opens Continue', JSON.stringify(sim.noteText));
    ok(sim.hasSkip === true && sim.skipEnabled === true, 'a skip is offered and enabled', String(sim.hasSkip) + '/' + String(sim.skipEnabled));
    ok(sim.skipInView === true, 'the skip is on screen at 390x844', String(sim.skipInView));
    await pg.screenshot({ path: process.env.SG_SHOT || '/downloads/simgate-phone.png' });
    const clicked = await pg.evaluate(() => {
      const s = document.querySelector('.nxt.simnxt .simskip');
      if (!s || s.disabled) return 'no skip';
      s.click(); return 'clicked';
    });
    ok(clicked === 'clicked', 'the skip can be pressed', clicked);
    await wait(2200);
    const movedOn = await pg.evaluate(() => ({ simRowGone: !document.querySelector('.nxt.simnxt'), lastText: (() => { const s = [...document.querySelectorAll('#flow > section')].pop(); return s ? s.innerText.slice(0, 60).replace(/\n/g, ' ') : ''; })() }));
    ok(movedOn.simRowGone === true, 'pressing skip moves the student past the sim', JSON.stringify(movedOn).slice(0, 160));
  }
  await b.close();
} catch (e) {
  ok(false, 'the walk completed without an error', e.message);
} finally {
  srv.kill();
}
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
