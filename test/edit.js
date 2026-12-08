import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import puppeteer from 'puppeteer-core';
import { DatabaseSync } from 'node:sqlite';
const PORT = 3800 + Math.floor(Math.random() * 100), BASE = `http://localhost:${PORT}`;
const OUT = new URL('./out/', import.meta.url).pathname; mkdirSync(OUT, { recursive: true });
const { ID, KEY, DB } = process.env;
const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT, IA_DB: DB }, stdio: ['ignore', 'pipe', 'pipe'] });
let slog = ''; srv.stdout.on('data', (d) => (slog += d)); srv.stderr.on('data', (d) => (slog += d));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(1200);
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
const page = await browser.newPage(); await page.setViewport({ width: 1200, height: 1000 });
page.on('dialog', async (d) => { console.log('dialog:', d.message().slice(0, 200)); await d.dismiss(); });
await page.goto(`${BASE}/e/${ID}?key=${KEY}`); await page.waitForSelector('#ap');
await sleep(1000);
await page.screenshot({ path: OUT + 'editor-before.png' });
const res0 = await (await fetch(`${BASE}/api/assignments/${ID}/resources?key=${KEY}`)).json();
console.log('resources per question:', res0.map((q) => q.items.map((i) => i.kind[0]).join('')).join(' | '));
console.log('first video:', JSON.stringify(res0.flatMap((q) => q.items).find((i) => i.kind === 'video')));
await page.type('#ins', "Add a visible text label reading 'Teacher edit test' at the top of the simulation");
const t0 = Date.now(); await page.click('#ap');
await page.waitForFunction(() => document.querySelectorAll('.v button.ghost').length > 0 && document.body.innerText.includes('v2'), { timeout: 100000 });
console.log('edit took', Math.round((Date.now() - t0) / 1000), 's');
await sleep(1500);
const frame = await (await page.$('#pv')).contentFrame();
const has = await frame.evaluate(() => document.body.innerText.includes('Teacher edit test') || [...document.querySelectorAll('canvas')].length > 0);
console.log('v2 preview shows label or canvas:', has, '| text has label:', await frame.evaluate(() => document.documentElement.innerHTML.includes('Teacher edit test')));
await page.screenshot({ path: OUT + 'editor-after.png' });
// publish v2 and confirm students get it
await page.evaluate(() => [...document.querySelectorAll('.v')].find((r) => r.innerText.startsWith('v2')).querySelector('button').click());
await sleep(800);
const sim = await (await fetch(`${BASE}/api/sim/${ID}/sim1`)).text();
console.log('students now get edited sim:', sim.includes('Teacher edit test'));
// wrong answer shows resources
const lesson = JSON.parse(new DatabaseSync(DB).prepare('SELECT lesson FROM assignments WHERE id=?').get(ID).lesson);
const q = lesson.blocks.find((b) => b.type === 'question'); const w = q.options.findIndex((o) => !o.correct);
const a = await (await fetch(`${BASE}/api/answer`, { method: 'POST', body: JSON.stringify({ aid: ID, student: 'T', qid: q.id, option: w, ms: 1000 }) })).json();
console.log('wrong answer returns', a.resources?.length, 'resources');
const sp = await browser.newPage(); await sp.setViewport({ width: 420, height: 900 });
await sp.goto(`${BASE}/a/${ID}`); await sp.waitForSelector('#nm'); await sp.type('#nm', 'Riya'); await sp.click('#st');
for (let i = 0; i < lesson.blocks.length; i++) {
  const b = lesson.blocks[i];
  await sp.waitForFunction((n) => document.querySelectorAll('section.card').length >= n, { timeout: 8000 }, i + 1);
  if (b.type === 'question') {
    const sec = [...await sp.$$('section.card')].at(-1); const opts = await sec.$$('button.opt');
    await opts[b.options.findIndex((o) => !o.correct)].click(); await sp.click('#qbc'); await sleep(900);
    await sp.screenshot({ path: OUT + 'student-resources.png' }); break;
  }
  await sp.evaluate(() => [...document.querySelectorAll('button')].filter((x) => /Continue|tried it/.test(x.textContent)).at(-1).click());
}
await browser.close(); srv.kill(); console.log(slog.split('\n').filter((l) => /resources|edit\]|sim\]/.test(l)).slice(0, 8).join('\n'));
