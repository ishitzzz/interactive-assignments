const puppeteer = require('puppeteer-core');
const fs = require('fs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const IDS = process.argv.slice(2);
const OUT = '/tmp/sweep143.jsonl';
const one = async (b, id) => {
  const p = await b.newPage();
  const rec = { id, build: null, status: null, errs: [], firstCard: '', cards: 0, question: '', fb: '', ok: false };
  p.on('pageerror', (e) => rec.errs.push(String(e).slice(0, 160)));
  p.on('response', (r) => { if (r.url().includes('/a/' + id)) rec.status = r.status(); });
  try {
    await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await p.goto('https://ia-demo-host.onrender.com/a/' + id, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await sleep(2500);
    rec.build = await p.evaluate(() => document.querySelector('meta[name=ia-build]')?.content || null);
    const hasName = await p.evaluate(() => !!document.querySelector('#nm'));
    if (hasName) {
      await p.evaluate(() => { const n = document.querySelector('#nm'); n.value = 'RegSweep143'; n.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#st').click(); });
      await sleep(4000);
    } else {
      rec.firstCard = await p.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 120));
      fs.appendFileSync(OUT, JSON.stringify(rec) + '\n');
      await p.close(); return;
    }
    for (let i = 0; i < 14; i++) {
      const st = await p.evaluate(() => {
        const q = document.querySelector('#qbs');
        const opt = document.querySelector('button.opt');
        const nxt = document.querySelector('.nxt button');
        const cards = [...document.querySelectorAll('#flow .card')];
        const qc = cards.find((c) => c.querySelector('#qbs')) || cards[cards.length - 1];
        return { q: !!q, opt: !!opt, nxt: !!nxt, text: qc ? qc.innerText.replace(/\s+/g, ' ').slice(0, 110) : '' };
      });
      if (!rec.firstCard && st.text) rec.firstCard = st.text;
      if (st.opt) {
        rec.question = st.text;
        await p.evaluate(() => document.querySelector('button.opt').click());
        await sleep(2000);
        await sleep(800);
        rec.fb = await p.evaluate(() => { const c = [...document.querySelectorAll('#flow .card')].pop(); const t = c ? c.innerText.replace(/\s+/g, ' ') : ''; const hit = document.querySelector('.fb, .fbok, .fbad, [class*=fb]'); return (hit ? hit.innerText.replace(/\s+/g, ' ') : t).slice(0, 120); });
        rec.ok = !!rec.fb;
        break;
      }
      if (st.nxt) { rec.cards++; await p.evaluate(() => document.querySelector('.nxt button').click()); await sleep(1800); continue; }
      break;
    }
    if (!rec.ok) rec.ok = rec.cards > 0;
  } catch (e) { rec.errs.push('THROW ' + String(e.message).slice(0, 120)); }
  fs.appendFileSync(OUT, JSON.stringify(rec) + '\n');
  await p.close();
};
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  for (let i = 0; i < IDS.length; i += 3) {
    await Promise.all(IDS.slice(i, i + 3).map((id) => one(b, id)));
  }
  await b.close();
})();
