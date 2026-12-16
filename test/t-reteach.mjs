import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { rmSync, openSync } from 'node:fs';
// A reteach card is what a student gets after two wrong tries on one question. On a phone the card
// is taller than the screen and the Skip/Check bar is hidden on a non-question block, so the only
// way forward is the card's own Continue. This test walks that path at 390x844 and fails unless
// that button is on screen when the card is: the difference between a student continuing and the
// lesson ending.
setTimeout(() => { console.log('WATCHDOG'); process.exit(1); }, 115000);
const DB = '/tmp/ia-reteach-test.sqlite', PORT = process.env.RT_PORT || '3496';
process.env.IA_DB = DB;
const env = { ...process.env, IA_DB: DB, PORT, IA_SEED: '1', IA_NO_OTF: '1' };
rmSync(DB, { force: true });
const log = openSync('/tmp/reteach-srv.log', 'w');
const srv = spawn('node', ['server.js'], { cwd: process.cwd() + '', env, stdio: ['ignore', log, log] });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' | ' + x : '')); } };

try {
  await wait(4000);
  const sd = await (await fetch(`http://127.0.0.1:${PORT}/api/dev/seed`, { method: 'POST' })).json();
  const dbmod = await import(process.cwd() + '/lib/db.js');
  const db = dbmod.default || dbmod.db;
  const lesson = JSON.parse(db.prepare('SELECT lesson FROM assignments WHERE id=?').get(sd.id).lesson);
  const wrong = new Set();
  for (const q of (lesson.blocks || [])) if (q.type === 'question') for (const o of (q.options || [])) if (!o.correct) wrong.add(String(o.text).trim());

  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], protocolTimeout: 40000 });
  const pg = await b.newPage();
  await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await pg.goto(`http://127.0.0.1:${PORT}/a/${sd.id}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await wait(1200);
  await pg.type('#nm', 'Researcher');
  await pg.click('#st');
  await pg.waitForFunction(() => document.querySelector('#flow .card'), { timeout: 25000 });
  await wait(1500);

  // The walk must get past the simulation block, whose Continue stays disabled until a slider has
  // been moved. Driving a slider inside a sandboxed iframe is not what this test is about, so the
  // page's own "I have tried it" marker is set the way a slider move would set it.
  const simIds = (lesson.blocks || []).filter((x) => x.type === 'sim').map((x) => x.id).filter(Boolean);
  await pg.evaluate((ids, aid) => { for (const id of ids) { try { sessionStorage.setItem('mv:' + aid + id, '1'); } catch (e) {} } }, simIds, sd.id);
  await pg.reload({ waitUntil: 'domcontentloaded' });
  await wait(3000);

  const snapshot = () => pg.evaluate(() => {
    const opts = [...document.querySelectorAll('.opt')].filter((o) => !o.disabled && o.offsetParent !== null).map((o) => o.innerText.trim());
    const nx = [...document.querySelectorAll('.nxt button')].filter((x) => x.offsetParent !== null).pop();
    const chk = document.getElementById('qbc');
    return { opts, next: nx ? { disabled: nx.disabled, text: nx.textContent } : null, check: chk ? { disabled: chk.disabled, hidden: chk.offsetParent === null } : null };
  });

  const readCard = () => pg.evaluate(() => {
    const c = document.querySelector('#flow section.reteach');
    if (!c) return null;
    const btn = c.querySelector('.nxt button');
    const r = btn ? btn.getBoundingClientRect() : null;
    const inView = !!r && r.top >= 0 && r.bottom <= (window.innerHeight + 1) && r.width > 0;
    return {
      found: true, disabled: btn ? btn.disabled : null, inView,
      btnTop: r ? Math.round(r.top) : null, btnBottom: r ? Math.round(r.bottom) : null,
      viewport: window.innerHeight,
      bodyLen: ((c.querySelector('.rbody') || {}).innerText || '').length,
      bodyTail: (((c.querySelector('.rbody') || {}).innerText || '').slice(-90)).replace(/\n/g, ' '),
    };
  });

  let card = null, log = [];
  for (let step = 0; step < 24 && !card; step++) {
    const st = await snapshot();
    if (st.opts.length) {
      const pick = st.opts.find((t) => [...wrong].includes(t)) || st.opts[0];
      await pg.evaluate((t) => { const o = [...document.querySelectorAll('.opt')].find((x) => x.innerText.trim() === t && !x.disabled); if (o) o.click(); }, pick);
      await wait(250);
      await pg.evaluate(() => { const c = document.getElementById('qbc'); if (c && !c.disabled) c.click(); });
      log.push('answered ' + pick.slice(0, 18));
      await wait(1600);
    } else if (st.next && !st.next.disabled) {
      await pg.evaluate(() => { const n = [...document.querySelectorAll('.nxt button')].filter((x) => x.offsetParent !== null).pop(); if (n && !n.disabled) n.click(); });
      log.push('continue');
      await wait(1400);
    } else {
      log.push('wait ' + JSON.stringify(st.next));
      await wait(1200);
    }
    card = await readCard();
  }
  console.log('  walk: ' + log.slice(-8).join(' | '));

  ok(!!card, 'a reteach card is reachable by answering wrong twice', JSON.stringify(card));
  if (card) {
    console.log('  card: ' + JSON.stringify(card));
    ok(card.disabled === false, 'the Continue button is enabled on the card', String(card.disabled));
    ok(card.inView === true, 'the Continue button is on screen when the card is (390x844)', 'button ' + card.btnTop + '-' + card.btnBottom + ' of ' + card.viewport);
    ok(card.bodyLen > 120, 'the card carries a real explanation', String(card.bodyLen));
    await pg.screenshot({ path: process.env.RT_SHOT || '/downloads/reteach-phone.png' });
  }
  await b.close();
} catch (e) {
  ok(false, 'the walk completed without an error', e.message);
} finally {
  srv.kill();
}
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
