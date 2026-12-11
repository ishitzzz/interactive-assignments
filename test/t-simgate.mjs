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

    // The bar floats over the page, so the controls the line tells the student to move must be able
    // to come out from under it. Measure the real sliders inside the simulation frame, scroll to the
    // end of the block, and fail if any of them is still behind the bar or off the screen.
    let fr = null;
    for (let k = 0; k < 30 && !fr; k++) {
      fr = pg.frames().find((f) => /\/api\/sim\//.test(f.url()) && f !== pg.mainFrame()) || null;
      if (!fr) await wait(500);
    }
    const boxes = async () => {
      if (!fr) return { sliders: [], iframe: null, bar: null };
      const sl = await fr.evaluate(() => {
        const out = [];
        for (const el of document.querySelectorAll('input[type=range],input[type=number],button')) {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) out.push({ tag: el.tagName.toLowerCase(), top: r.top, bottom: r.bottom, h: r.height });
        }
        return out;
      });
      const pgm = await pg.evaluate(() => {
        const f = document.querySelector('iframe.sim'), b = document.querySelector('.nxt.simnxt');
        const rf = f ? f.getBoundingClientRect() : null, rb = b ? b.getBoundingClientRect() : null;
        const k = f ? parseFloat(f.style.zoom) || 1 : 1;
        return { iframe: rf && { top: rf.top, bottom: rf.bottom, left: rf.left, height: rf.height, k }, bar: rb && { top: rb.top, bottom: rb.bottom, height: rb.height }, vh: window.innerHeight, scrollY: window.scrollY };
      });
      const k = pgm.iframe ? pgm.iframe.k : 1;
      return { sliders: sl.map((x) => ({ ...x, absTop: pgm.iframe ? pgm.iframe.top + x.top * k : null, absBottom: pgm.iframe ? pgm.iframe.top + x.bottom * k : null })), ...pgm };
    };
    // The first view of the block is the page position a student lands on when the simulation
    // becomes the current step: the block's top under the header, nothing scrolled by them.
    await pg.evaluate(() => {
      const sec = document.querySelector('section.simsec'), hd = document.querySelector('header');
      const y = sec.getBoundingClientRect().top + window.scrollY - (hd ? hd.getBoundingClientRect().height : 0);
      window.scrollTo(0, y);
    });
    await wait(600);
    const first = await boxes();
    ok(first.sliders.length > 0, 'the simulation frame exposes real controls to measure', JSON.stringify(first.sliders.slice(0, 3)));
    // Walk the block through every scroll position and record, per control, whether some position
    // leaves it fully on screen and clear of the floating bar. A control the student can never reach
    // is the dead end this test exists to catch.
    // The parent complaint: on arrival the bar covered the sliders and the student had to scroll to
    // see a control the line was telling them to move. First view, no scrolling, must be clean.
    const barTop0 = first.bar ? first.bar.top : 0;
    const covered0 = first.sliders.filter((x) => x.absTop < 0 || x.absBottom > barTop0 - 2);
    ok(first.sliders.length > 0 && covered0.length === 0, 'first view with no scrolling: every slider is visible and clear of the bar', JSON.stringify({ scrollY: first.scrollY, barTop: barTop0, k: first.iframe && first.iframe.k, covered: covered0 }));
    await pg.screenshot({ path: process.env.SG_SHOT || '/downloads/simgate-phone.png' });
    const n = first.sliders.length;
    const reachable = new Array(n).fill(false);
    let shotAt = null;
    const maxScroll = await pg.evaluate(() => Math.max(0, document.documentElement.scrollHeight - window.innerHeight));
    for (let y = 0; y <= maxScroll; y += 60) {
      await pg.evaluate((yy) => window.scrollTo(0, yy), y);
      await wait(120);
      const b = await boxes();
      if (!b.bar) continue;
      let allClear = b.sliders.length === n;
      b.sliders.forEach((x, i) => {
        const clear = x.absTop >= 0 && x.absBottom <= b.bar.top - 2 && x.absBottom <= b.vh;
        if (clear) reachable[i] = true; else allClear = false;
      });
      if (allClear && shotAt === null) shotAt = y;
    }
    const missed = reachable.map((r, i) => (r ? null : first.sliders[i])).filter(Boolean);
    ok(missed.length === 0, 'every control in the simulation can be scrolled clear of the bar', JSON.stringify({ n, missed }));
    // Slack under the bar, so a simulation whose last control sits at the very bottom of the card can
    // still be scrolled clear of it rather than ending up permanently behind it.
    const slack = await pg.evaluate(() => {
      const sec = document.querySelector('section.simsec'), b = document.querySelector('.nxt.simnxt');
      return { pad: sec ? parseFloat(getComputedStyle(sec).paddingBottom) : -1, barH: b ? b.getBoundingClientRect().height : 0 };
    });
    ok(slack.pad >= slack.barH, 'the block reserves at least the bar height below the bar', JSON.stringify(slack));
    await pg.evaluate((yy) => window.scrollTo(0, yy), shotAt == null ? maxScroll : shotAt);
    await wait(400);
    await pg.screenshot({ path: process.env.SG_SHOT2 || '/downloads/simgate-phone-scrolled.png' });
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
