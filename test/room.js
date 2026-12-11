import puppeteer from 'puppeteer-core';
import { readFileSync, existsSync } from 'node:fs';
// Run directly (not through test/all.js) without its prerequisites: say so and exit clean
// rather than throwing a stack trace that looks like a product failure.
{
  const chrome = process.env.CHROME_PATH || '/usr/bin/google-chrome';
  const why = !existsSync(chrome) ? 'no Chrome at ' + chrome + ' (set CHROME_PATH)'
    : !existsSync('/tmp/lesson2b.json') ? 'no fixture at /tmp/lesson2b.json'
    : !process.env.AID ? 'no AID env var'
    : '';
  if (why) { console.log('SKIP test/room.js: ' + why); process.exit(0); }
}
const BASE = process.env.BASE || 'http://localhost:3400', AID = process.env.AID;
const lesson = JSON.parse(readFileSync('/tmp/lesson2b.json'));
const qInfo = (stem) => [...lesson.blocks, ...lesson.bank].find((b) => b.type === 'question' && b.stem === stem);
const T0 = Date.now(); const ok = []; const bad = [];
const check = (n, c, extra = '') => { (c ? ok : bad).push(n); console.log((c ? 'PASS ' : 'FAIL ') + n + (extra ? ' | ' + extra : '')); };
const br = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'], headless: 'new' });
const mk = async (w, h) => { const c = await br.createBrowserContext(); const p = await c.newPage(); await p.setViewport({ width: w, height: h }); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text())); p.errs = errs; return p; };
const A = await mk(1200, 900), B = await mk(390, 800);
await A.goto(`${BASE}/a/${AID}`); await A.type('#nm', 'Asha'); await A.click('#st');
await A.waitForFunction(() => location.search.includes('r=') && document.querySelector('#flow .card'));
const RID = new URL(A.url()).searchParams.get('r'); check('room created', !!RID, RID);
await B.goto(`${BASE}/a/${AID}?r=${RID}`); await B.type('#nm', 'Ben'); await B.click('#st'); await B.waitForFunction(() => document.querySelector('#flow .card'));
await new Promise((r) => setTimeout(r, 800));
check('presence: A sees Ben', (await A.$eval('#mem', (e) => e.textContent)).includes('Ben'));
check('presence: B sees Asha', (await B.$eval('#mem', (e) => e.textContent)).includes('Asha'));
const cur = async (p) => p.evaluate(() => [...document.querySelectorAll('#flow > section')].length);
const clickNext = async (p) => { await p.waitForSelector('.nxt button:not(:disabled)'); await p.$eval('.nxt button', (b) => b.click()); await new Promise((r) => setTimeout(r, 500)); };
let sawGraph = false, wrongDone = false, step = 0;
while (step++ < 14) {
  const info = await A.evaluate(() => { const s = [...document.querySelectorAll('#flow > section')].pop(); return { q: s.querySelector('.ob') ? s.querySelector('p b')?.textContent : null, g: !!s.querySelector('canvas.gcv'), id: s.id }; });
  if (info.g && !sawGraph) {
    sawGraph = true;
    await A.screenshot({ path: '/tmp/shots/a-graph.png' });
    const before = await B.$eval('.gcv', (c) => c.toDataURL().length);
    await A.evaluate(() => { const i = document.querySelector('.gctl input'); i.value = i.max; i.dispatchEvent(new Event('input', { bubbles: true })); });
    await new Promise((r) => setTimeout(r, 900));
    const bv = await B.$eval('.gctl input', (i) => i.value), av = await A.$eval('.gctl input', (i) => i.value);
    check('graph slider synced A to B', bv === av, `A=${av} B=${bv}`);
    await B.screenshot({ path: '/tmp/shots/b-graph.png' });
  }
  if (info.q) {
    const q = qInfo(info.q); if (!q) { check('question found in fixture', false, info.q); break; }
    const wrongIdx = q.options.findIndex((o) => !o.correct), rightIdx = q.options.findIndex((o) => o.correct);
    const nBefore = await cur(A);
    const sect = await A.$$('#flow > section'); const last = sect[sect.length - 1];
    if (!wrongDone && !q.id.startsWith('b')) {
      const wt = q.options[wrongIdx].text;
      const btns = await last.$$('.opt'); const texts = await Promise.all(btns.map((b) => b.evaluate((e) => e.textContent)));
      await btns[texts.indexOf(wt)].click(); await A.click('#qbc'); wrongDone = true;
      await new Promise((r) => setTimeout(r, 1000));
      check('wrong answer shows red banner on A', await A.$eval('#qbw', (e) => !e.hidden && /Not quite/.test(e.textContent)));
      const bRem = await B.$eval('#qbw', (e) => (!e.hidden && /Not quite/.test(e.textContent) ? 1 : 0));
      check('B sees the same banner', bRem >= 1, 'B remedials ' + bRem);
      const st = await (await fetch(`${BASE}/api/room/${RID}/state`)).json();
      const rt = st.blocks.filter((b) => b.type === 'reteach').length, bank = st.blocks.filter((b) => b.extra && b.type === 'question').length;
      check('adaptive: reteach block inserted', rt === 1, 'reteach ' + rt);
      // A miss goes to the worked example of the item that was missed, never to an easier
      // question: the reasoning has to be shown, and a simpler item hides the step that was missed.
      check('adaptive: no easier question is inserted after a miss', bank === 0, 'bank q ' + bank);
      const rtBody = (st.blocks.find((b) => b.type === 'reteach') || {}).body || '';
      check('adaptive: the reteach card carries the worked example', /Worked example/.test(rtBody), rtBody.slice(0, 60).replace(/\n/g, ' '));
      check('mastery dropped', st.concepts.some((c) => c.mastery < 0.45), st.concepts.map((c) => c.name.slice(0, 14) + ' ' + c.mastery.toFixed(2)).join('; '));
      await A.screenshot({ path: '/tmp/shots/a-remedial.png', fullPage: true });
      await B.screenshot({ path: '/tmp/shots/b-remedial.png', fullPage: true });
    }
    const btns = await last.$$('.opt'); const texts = await Promise.all(btns.map((b) => b.evaluate((e) => e.textContent)));
    const who = step % 2 ? B : A; // alternate who answers
    const target = who === A ? btns[texts.indexOf(q.options[rightIdx].text)] : (await (await who.$$('#flow > section')).pop().$$('.opt'))[texts.indexOf(q.options[rightIdx].text)];
    await target.click(); await who.click('#qbc'); await new Promise((r) => setTimeout(r, 900));
    await clickNext(step % 2 ? A : B);
  } else {
    const fin = await A.$('#fin'); if (fin) break;
    await clickNext(step % 2 ? B : A);
  }
  if (await A.$('#fin')) break;
}
await new Promise((r) => setTimeout(r, 800));
check('both reached the end together', !!(await A.$('#fin')) && !!(await B.$('#fin')));
await A.screenshot({ path: '/tmp/shots/a-final.png', fullPage: true });
// board
await A.click('#tb').catch(() => {});
await A.click('#rail [data-p=board]'); await new Promise((r) => setTimeout(r, 400));
const cv = await A.$('.bwrap canvas'); const bb = await cv.boundingBox();
await A.mouse.move(bb.x + 100, bb.y + 100); await A.mouse.down(); for (let i = 0; i < 12; i++) await A.mouse.move(bb.x + 100 + i * 15, bb.y + 100 + i * 8); await A.mouse.up();
await new Promise((r) => setTimeout(r, 800));
const st = await (await fetch(`${BASE}/api/room/${RID}/state`)).json();
check('board stroke stored and shared', st.board.strokes.length === 1 && st.board.strokes[0].by === 'Asha', 'strokes ' + st.board.strokes.length);
await A.click('.btools button[data-t=note]'); await new Promise((r) => setTimeout(r, 600));
check('sticky note visible on B', (await B.$$eval('.stk', (e) => e.length)) === 1);
await A.screenshot({ path: '/tmp/shots/a-board.png' });
check('no JS errors', A.errs.length + B.errs.length === 0, [...A.errs, ...B.errs].join(' | ').slice(0, 300));
console.log(`\n${ok.length} passed, ${bad.length} failed, ${Math.round((Date.now() - T0) / 1000)}s`);
await br.close(); process.exit(bad.length ? 1 : 0);
