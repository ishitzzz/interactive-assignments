const puppeteer = require('puppeteer-core');
const BASE = 'http://localhost:3450';
(async () => {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const fails = [];
  const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); if (!cond) fails.push(name); };

  // A5: fresh gate
  let p = await browser.newPage();
  await p.setViewport({ width: 390, height: 844 });
  await p.evaluateOnNewDocument(() => {
    localStorage.setItem('ia-name', 'TestKid');
    const _st = window.setTimeout;
    window.setTimeout = (f, ms, ...a) => _st(f, ms > 5000 ? 120 : ms, ...a);
  });
  await p.goto(BASE + '/a/demo0001?fresh=1', { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#st', { timeout: 8000 });
  await new Promise(r => setTimeout(r, 300));
  ok('A5 fresh: name box empty', await p.$eval('#nm', e => e.value) === '');
  ok('A5 fresh: Continue-as button shown', await p.$eval('#contas', e => e.textContent).catch(() => '') === 'Continue as TestKid');
  await p.click('#contas');
  ok('A5 fresh: Continue-as starts the lesson', await p.waitForFunction(() => typeof window.openPanel === 'function' && document.getElementById('nm') && document.getElementById('nm').offsetParent === null || !!document.querySelector('#flow .card'), { timeout: 8000 }).then(() => true).catch(() => false));

  await p.click('#st').catch(() => {});
  let hasOpt = false;
  for (let i = 0; i < 20 && !hasOpt; i++) {
    await new Promise(r => setTimeout(r, 700));
    hasOpt = await p.evaluate(() => {
      if (document.querySelector('.opt')) return true;
      const nb = document.querySelector('.nxt button');
      if (nb && !nb.disabled) { nb.click(); }
      return false;
    });
  }
  ok('reach q1 options', hasOpt);
  await new Promise(r => setTimeout(r, 500));
  await p.evaluate(() => document.querySelectorAll('.opt')[1].click()); // option 1 wrong (correct is 0)
  await new Promise(r => setTimeout(r, 300));
  await p.click('#qbc'); // Check
  await new Promise(r => setTimeout(r, 1200));
  const pickVisible = await p.evaluate(() => { const w = document.getElementById('qbw'); return w && !w.hidden && !!w.querySelector('.pick'); });
  ok('A2: Pick another answer appears after wrong', pickVisible);
  await p.evaluate(() => document.querySelector('#qbw .pick').click());
  await new Promise(r => setTimeout(r, 400));
  const selState = await p.evaluate(() => ({ sel: document.querySelectorAll('.opt.sel').length, checkDisabled: document.getElementById('qbc').disabled }));
  ok('A2: clicking it selects an option (sel=' + selState.sel + ')', selState.sel === 1);
  ok('A2: Check enabled after select', selState.checkDisabled === false);

  // A1: hint appears, then correct answer removes it
  await p.evaluate(() => document.querySelectorAll('.opt')[0].click()); // correct option 0 (replaces sel)
  await new Promise(r => setTimeout(r, 2000)); // let compressed hint timer fire
  const hintBefore = await p.evaluate(() => !!document.querySelector('.fb .hint'));
  ok('A1: Stuck hint shows while unsolved', hintBefore);
  await p.click('#qbc'); // submit correct
  await new Promise(r => setTimeout(r, 1500));
  const after = await p.evaluate(() => ({ correct: !!document.querySelector('.fb .good'), hint: !!document.querySelector('.fb .hint') }));
  ok('A1: Correct box shows', after.correct);
  ok('A1: hint hidden after correct', after.correct && !after.hint);
  await p.screenshot({ path: '/tmp/shots/r10-correct-nohint-390.png' });

  // A3 mobile board sheet
  await p.evaluate(() => window.openPanel('board'));
  await new Promise(r => setTimeout(r, 500));
  const mob = await p.evaluate(() => { const s = document.getElementById('side'); const cs = getComputedStyle(s); const x = document.getElementById('wbx'); const r = x.getBoundingClientRect(); return { ox: cs.overflowX, h: r.height, disp: cs.display }; });
  ok('A3 mobile sheet overflow-x hidden (got ' + mob.ox + ')', mob.ox === 'hidden');
  ok('A3 mobile close >=44px (got ' + mob.h + ')', mob.h >= 44);
  await p.screenshot({ path: '/tmp/shots/r10-board-390.png' });
  await p.close();

  // A3 desktop drawer
  p = await browser.newPage();
  await p.setViewport({ width: 1280, height: 800 });
  await p.goto(BASE + '/a/demo0001', { waitUntil: 'domcontentloaded' });
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem('ia-name', 'DeskKid'); });
  await p.goto(BASE + '/a/demo0001', { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#st', { timeout: 8000 });
  if (await p.$('#contas')) await p.click('#contas'); else await p.click('#st');
  await new Promise(r => setTimeout(r, 500));
  for (let i = 0; i < 20; i++) {
    await new Promise(r => setTimeout(r, 700));
    const done2 = await p.evaluate(() => {
      if (document.querySelector('.opt')) return true;
      const nb = document.querySelector('.nxt button');
      if (nb && !nb.disabled) { nb.click(); }
      return false;
    });
    if (done2) break;
  }
  await p.evaluate(() => window.openPanel('board'));
  await new Promise(r => setTimeout(r, 500));
  const desk = await p.evaluate(() => { const s = document.getElementById('side'); const cs = getComputedStyle(s); const x = document.getElementById('wbx'); const r = x.getBoundingClientRect(); const cx = getComputedStyle(x); return { ox: cs.overflowX, mh: cx.minHeight, mw: cx.minWidth, h: r.height }; });
  ok('A3 desktop drawer overflow-x hidden (got ' + desk.ox + ')', desk.ox === 'hidden');
  ok('A3 desktop close >=44px (min ' + desk.mh + ')', parseInt(desk.mh) >= 44 && desk.h >= 44);
  await p.screenshot({ path: '/tmp/shots/r10-board-desk.png' });
  await p.close();

  await browser.close();
  console.log(fails.length ? 'FAILURES: ' + fails.join(', ') : 'ALL PASS');
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
