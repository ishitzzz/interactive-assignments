// Translation coverage: open every panel of a Hindi lesson at 390 and list the visible
// text and accessible names that are still English. The list is the work; zero is done.
//   node tools/i18n-coverage.mjs <baseUrl> <assignmentId> [allowlistFile]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';

const BASE = process.argv[2] || 'http://localhost:3450';
const AID = process.argv[3] || 'genhi001';
const allowFile = process.argv[4] || '/tmp/i18n-allow.json';
const allow = new Set(['Sana', 'AssignLoop', ...(fs.existsSync(allowFile) ? JSON.parse(fs.readFileSync(allowFile, 'utf8')) : [])]);

const stripNames = (s) => {
  let t = String(s || '');
  for (const a of allow) t = t.split(a).join(' ');
  return t.replace(/@[a-z0-9_]+/gi, ' ').replace(/\{[a-z0-9_]+\}/gi, ' ');
};
const english = (s) => {
  const t = stripNames(s).trim();
  if (!t || t.length < 2) return false;
  if (allow.has(t)) return false;
  // A name, a unit or a formula is not an untranslated string.
  if (!/[A-Za-z]{3,}/.test(t)) return false;
  if (/^[\d\s.,:;+\-×÷=/()%<>±°^√∫∑π·\[\]{}|]+$/.test(t)) return false;
  return true;
};

setTimeout(() => { console.log('HARD TIMEOUT 75s - no result'); process.exit(2); }, 75000);
const browser = await puppeteer.launch({ executablePath: '/opt/google/chrome/chrome', args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
page.on('pageerror', (e) => errs.push(String(e.message || e)));
await page.goto(`${BASE}/a/${AID}`, { waitUntil: 'domcontentloaded', timeout: 20000 });
await new Promise((r) => setTimeout(r, 1200));

// Join as a student so the rail and every panel exist.
console.log('stage: joined?', await page.evaluate(() => {
  const nm = document.getElementById('nm'); const st = document.getElementById('st');
  if (!nm || !st) return 'no gate';
  nm.value = 'Sana'; st.click(); return 'clicked';
}));
await new Promise((r) => setTimeout(r, 3000));
console.log('stage: rail visible', await page.evaluate(() => !document.getElementById('rail').hidden));

const scan = () => page.evaluate(() => {
  const out = [];
  const skip = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'svg', 'SVG']);
  const isHidden = (el) => { const r = el.getBoundingClientRect(); return !r.width || !r.height; };
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = w.nextNode())) {
    const el = n.parentElement;
    if (!el || skip.has(el.tagName)) continue;
    if (el.closest('.katex, .mjx, [data-noi18n], svg')) continue;
    if (isHidden(el)) continue;
    const t = n.nodeValue.trim();
    if (t) out.push({ kind: 'text', where: el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.split(/\s+/)[0] : ''), text: t });
  }
  document.querySelectorAll('[aria-label],[title],[placeholder]').forEach((el) => {
    if (isHidden(el) && !el.closest('#rail')) return;
    for (const at of ['aria-label', 'title', 'placeholder']) {
      const v = el.getAttribute(at);
      if (v) out.push({ kind: at, where: el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.dataset && el.dataset.p ? '[data-p=' + el.dataset.p + ']' : ''), text: v.trim() });
    }
  });
  return out;
});

const seen = new Map();
const record = (panel, rows) => {
  for (const r of rows) {
    if (!english(r.text)) continue;
    const k = r.kind + '|' + r.text;
    if (!seen.has(k)) seen.set(k, { ...r, panels: new Set() });
    seen.get(k).panels.add(panel);
  }
};

console.log('stage: scanning lesson');
record('lesson', await scan());
console.log('stage: lesson scanned');
const panels = [['board', 'whiteboard'], ['chat', 'chat'], ['people', 'people'], ['chal', 'challenge']];
for (const [key, label] of panels) {
  const btn = await page.$(`#rail button[data-p="${key}"]`);
  if (!btn) { console.log(`MISSING panel button ${key}`); continue; }
  await page.evaluate((k) => document.querySelector(`#rail button[data-p="${k}"]`).click(), key);
  await new Promise((r) => setTimeout(r, 700));
  console.log('stage: opened', label);
  record(label, await scan());
  if (key === 'board') {
    const big = await page.$('#wbz');
    if (big) { await page.evaluate(() => document.getElementById('wbz').click()); await new Promise((r) => setTimeout(r, 600)); record('whiteboard bigger', await scan()); }
  }
  const close = await page.$('section.tp:not([hidden]) [data-x]');
  if (close) { await page.evaluate(() => { const x = document.querySelector('section.tp:not([hidden]) [data-x]'); if (x) x.click(); }); await new Promise((r) => setTimeout(r, 400)); }
}

const rows = [...seen.values()].map((v) => ({ ...v, panels: [...v.panels].join(', ') }));
const byPanel = {};
for (const r of rows) for (const p of r.panels.split(', ')) (byPanel[p] = byPanel[p] || []).push(r.text);
console.log(`\nEnglish strings still visible: ${rows.length}`);
for (const [p, list] of Object.entries(byPanel)) {
  console.log(`\n## ${p} (${list.length})`);
  for (const t of [...new Set(list)]) console.log('  - ' + t);
}
await page.screenshot({ path: '/tmp/shots/coverage-390.png', fullPage: true }); // coverage shot: last panel opened
console.log(`\nconsole errors: ${errs.length}${errs.length ? ' :: ' + errs.slice(0, 3).join(' | ') : ''}`);
await browser.close();
process.exit(rows.length ? 1 : 0);
