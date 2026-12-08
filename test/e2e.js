import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import puppeteer from 'puppeteer-core';
import { DatabaseSync } from 'node:sqlite';

const PORT = 3200 + Math.floor(Math.random() * 500);
const BASE = `http://localhost:${PORT}`;
const OUT = new URL('./out/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const topic = process.env.TOPIC || 'Newton\'s second law of motion';
const level = process.env.LEVEL || 'Class 9';
const board = process.env.BOARD || 'CBSE';
const DBP = process.env.DB || `/tmp/ia-e2e-${PORT}.sqlite`;
const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT, IA_DB: DBP }, stdio: ['ignore', 'pipe', 'pipe'] });
let slog = '';
srv.stdout.on('data', (d) => (slog += d)); srv.stderr.on('data', (d) => (slog += d));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (m) => { console.error('FAIL:', m); console.error(slog.slice(-1500)); srv.kill(); process.exit(1); };
await sleep(1200);

const t0 = Date.now();
let id = process.env.ID, teacher_key = process.env.KEY;
if (!id) ({ id, teacher_key } = await (await fetch(BASE + '/api/assignments', { method: 'POST', body: JSON.stringify({ topic, level, board }) })).json());
let st;
for (;;) {
  st = await (await fetch(`${BASE}/api/assignments/${id}/status`)).json();
  if (st.status !== 'generating') break;
  await sleep(2000);
}
if (st.status !== 'ready') fail('generation: ' + st.error);
console.log(`ID=${id} KEY=${teacher_key}`);
if (process.env.GEN_ONLY) { srv.kill(); process.exit(0); }
console.log(`generated in ${Math.round((Date.now() - t0) / 1000)}s`);

const db = new DatabaseSync(DBP);
const lesson = JSON.parse(db.prepare('SELECT lesson FROM assignments WHERE id=?').get(id).lesson);
console.log('title:', lesson.title, '| blocks:', lesson.blocks.map((b) => b.type[0]).join(''), '| lesson model:', lesson.model);
console.log('sim models:', db.prepare('SELECT sim_id, model, length(html) len FROM sims WHERE aid=?').all(id).map((s) => `${s.sim_id}:${s.model}:${s.len}`).join(', '));
const answers = Object.fromEntries(lesson.blocks.filter((b) => b.type === 'question').map((q) => [q.id, { right: q.options.findIndex((o) => o.correct), wrong: q.options.map((o, i) => (o.correct ? -1 : i)).filter((i) => i >= 0) }]));

const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
const errors = [];

async function play(name, strugglesOn, shotPrefix) {
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
  await page.setViewport({ width: 420, height: 900, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => errors.push(`${name} page: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name} console: ${m.text()}`); });
  await page.goto(`${BASE}/a/${id}`);
  await page.waitForSelector('#nm'); await page.type('#nm', name); await page.click('#st');
  let shot = 0, qn = 0;
  for (let i = 0; i < lesson.blocks.length; i++) {
    const b = lesson.blocks[i];
    await page.waitForFunction((n) => document.querySelectorAll('section.card').length >= n, { timeout: 8000 }, i + 1);
    if (b.type === 'sim') {
      const fh = await page.waitForSelector('iframe.sim'); const fr = await fh.contentFrame();
      await sleep(800);
      const n = await fr.evaluate(() => {
        const r = [...document.querySelectorAll('input[type=range]')];
        r.forEach((x, k) => { x.value = String(Number(x.min || 0) + (Number(x.max || 100) - Number(x.min || 0)) * (0.3 + 0.2 * k)); x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true })); });
        return r.length;
      });
      console.log(name, 'sim sliders moved:', n);
      await sleep(900);
      if (shotPrefix) { await page.screenshot({ path: `${OUT}${shotPrefix}-sim.png` }); }
      await page.evaluate(() => { const bs = [...document.querySelectorAll('button')].filter((b) => /tried it/.test(b.textContent)); bs.at(-1).click(); });
    } else if (b.type === 'text') {
      if (shotPrefix && shot++ === 0) await page.screenshot({ path: `${OUT}${shotPrefix}-text.png` });
      await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.textContent === 'Continue').at(-1).click());
    } else {
      qn++;
      const a = answers[b.id];
      const sec = [...await page.$$('section.card')].at(-1);
      const opts = await sec.$$('button.opt');
      if (strugglesOn.includes(qn)) {
        await opts[a.wrong[0]].click(); await page.click('#qbc'); await sleep(500);
        if (shotPrefix && qn === strugglesOn[0]) await page.screenshot({ path: `${OUT}${shotPrefix}-wrong.png` });
        if (strugglesOn.includes(qn) && a.wrong[1] !== undefined && qn === strugglesOn[0]) { await opts[a.wrong[1]].click(); await page.click('#qbc'); await sleep(500); }
      }
      await opts[a.right].click(); await page.click('#qbc'); await sleep(500);
      if (shotPrefix && qn === 1) await page.screenshot({ path: `${OUT}${shotPrefix}-correct.png` });
      await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.textContent === 'Continue').at(-1).click());
    }
  }
  await page.waitForFunction(() => document.body.innerText.includes('Finished'), { timeout: 8000 });
  await ctx.close();
}
try {
  await play('Aarav', [1, 3], 'student');
  await play('Meera', [], null);
  await play('Kabir', [2], null);
} catch (e) { await browser.close(); fail('student flow: ' + e.message); }

const tp = await browser.newPage(); await tp.setViewport({ width: 1100, height: 900 });
await tp.goto(`${BASE}/t/${id}?key=${teacher_key}`); await tp.waitForSelector('table'); await sleep(500);
await tp.screenshot({ path: `${OUT}teacher.png`, fullPage: true });
const res = await (await fetch(`${BASE}/api/assignments/${id}/results?key=${teacher_key}`)).json();
const bad = await fetch(`${BASE}/api/assignments/${id}/results?key=nope`);
console.log('students:', res.total_students, 'completed:', res.completed, '| wrong key status:', bad.status);
console.log('top misconceptions:', JSON.stringify(res.top_misconceptions));
console.log('Aarav:', JSON.stringify(res.students.find((s) => s.name === 'Aarav').questions.map((q) => q.status)), 'sims:', JSON.stringify(res.students.find((s) => s.name === 'Aarav').sims));
const pub = JSON.stringify(await (await fetch(`${BASE}/api/assignments/${id}`)).json());
console.log('student payload leaks answers:', /"correct"|remedial|misconception/.test(pub));
console.log('js errors:', errors.length, errors.slice(0, 5));
console.log('id', id);
await browser.close(); srv.kill();
console.log('llm fallbacks in server log:', (slog.match(/\[llm\] fallback/g) || []).length);
