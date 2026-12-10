// Walks the real teacher page for a lesson whose simulation could not be built.
// Boots the app against a copy of the dyn3 db, loads /e/dyn3b as the teacher,
// and asserts the page renders (no crash on a sim with zero versions), offers a
// Regenerate button, and that clicking it posts the retry for the sims stage.
import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';

const SRC = process.env.IA_SRC_DB || '/tmp/ia-dyn3/dyn2.sqlite';
const AID = process.env.IA_AID || 'dyn3b';
const KEY = process.env.IA_KEY || 'local-only';
const PORT = 32187;
const dir = mkdtempSync(join(tmpdir(), 'ia-teach-'));
const dbf = join(dir, 'db.sqlite');
copyFileSync(SRC, dbf);

const srv = spawn('node', ['server.js'], { cwd: new URL('..', import.meta.url).pathname, env: { ...process.env, IA_DB: dbf, PORT: String(PORT), IA_NO_BUILD: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
srv.stdout.on('data', d => { log += d; });
srv.stderr.on('data', d => { log += d; });
const stop = () => { try { srv.kill('SIGKILL'); } catch {} };
process.on('exit', stop);

const up = async () => {
  for (let i = 0; i < 80; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/healthz`); if (r.ok) return; } catch {}
    await new Promise(r => setTimeout(r, 250));
  }
  throw new Error('server did not come up:\n' + log.slice(-1500));
};

let browser;
try {
  await up();
  browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1200, height: 900, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  const posted = [];
  await page.setRequestInterception(true);
  page.on('request', req => {
    if (req.method() === 'POST' && /\/api\/assignments\/[^/]+\/retry/.test(req.url())) {
      posted.push({ url: req.url(), body: req.postData() });
      req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
      return;
    }
    req.continue();
  });

  await page.goto(`http://127.0.0.1:${PORT}/e/${AID}?key=${encodeURIComponent(KEY)}`, { waitUntil: 'networkidle2', timeout: 30000 });
  await page.waitForFunction("!document.getElementById('m').textContent.includes('Loading...')", { timeout: 15000 });

  const seen = await page.evaluate(() => ({
    text: document.getElementById('m').innerText,
    hasRegen: !!document.getElementById('regen'),
    hasCodeBox: !!document.getElementById('code'),
    hasApply: !!document.getElementById('ap'),
    h1: document.querySelector('h1')?.innerText || '',
    versionRows: [...document.querySelectorAll('.card.sans')].filter(c => c.textContent.includes('Versions')).reduce((n, c) => n + c.querySelectorAll('.v').length, 0),
    gridKids: document.querySelector('.grid')?.children.length ?? -1,
    gridStrayBreaks: document.querySelector('.grid')?.querySelectorAll(':scope > br').length ?? -1,
    cols: getComputedStyle(document.querySelector('.grid')).gridTemplateColumns,
  }));
  assert.ok(seen.h1.startsWith('Edit:'), 'teacher page rendered, got h1: ' + JSON.stringify(seen.h1));
  assert.match(seen.text, /Not fully tested/, 'the teacher is told the check did not pass');
  assert.match(seen.text, /could not be built/i, 'the reason the builder gave is shown: ' + seen.text.slice(0, 300));
  assert.equal(seen.hasRegen, true, 'Regenerate simulation button is on the page');
  assert.match(seen.text, /No version to edit yet/, 'no dead editor for a sim with no versions');
  assert.equal(seen.hasCodeBox, false, 'no code box when there is nothing to edit');
  assert.equal(seen.hasApply, false, 'no Apply change box when there is nothing to edit');
  assert.equal(seen.versionRows, 0, 'no version rows');
  assert.equal(seen.gridKids, 2, 'the page is still two columns, got ' + seen.gridKids + ' children');
  assert.equal(seen.gridStrayBreaks, 0, 'no stray <br> between the columns');
  assert.equal(seen.cols.trim().split(/\s+/).length, 2, 'two grid columns, got: ' + seen.cols);
  assert.deepEqual(errors, [], 'no page errors: ' + errors.join(' | '));

  await page.screenshot({ path: process.env.IA_SHOT || '/downloads/assignloop-sim-regenerate-teacher.png', fullPage: true });
  await page.click('#regen');
  await new Promise(r => setTimeout(r, 800));
  const after = await page.evaluate(() => ({ st: document.getElementById('rgs')?.textContent || '', disabled: document.getElementById('regen')?.disabled }));
  assert.equal(posted.length, 1, 'clicking Regenerate posts once, got ' + JSON.stringify(posted));
  assert.match(posted[0].url, new RegExp(`/api/assignments/${AID}/retry$`), 'posted to the retry route: ' + posted[0].url);
  const body = JSON.parse(posted[0].body);
  assert.equal(body.stage, 'sims', 'retry asks for the sims stage, got ' + posted[0].body);
  assert.ok(body.key, 'retry carries the teacher key');
  assert.equal(after.disabled, true, 'the button is disabled after the click');
  assert.match(after.st, /Rebuilding/, 'the teacher sees it is rebuilding, got: ' + after.st);

  await page.screenshot({ path: '/downloads/assignloop-sim-regenerate-clicked.png', fullPage: false });

  // The same page must still be a working editor once a version exists: preview, versions, code box.
  const { DatabaseSync } = await import('node:sqlite');
  const w = new DatabaseSync(dbf);
  w.prepare('UPDATE sims SET html=?, verified=1, rounds=2, vnote=? WHERE aid=? AND sim_id=?').run('<canvas id=c width=300 height=150></canvas>', 'passed', AID, 'sim1');
  w.prepare('INSERT OR REPLACE INTO sim_versions(aid,sim_id,v,html,note,ts) VALUES(?,?,1,?,?,?)').run(AID, 'sim1', '<canvas id=c width=300 height=150></canvas>', 'Generated', Date.now());
  w.close();
  await page.reload({ waitUntil: 'networkidle2' });
  await page.waitForFunction("!document.getElementById('m').textContent.includes('Loading...')");
  const built = await page.evaluate(() => ({
    hasPreview: !!document.getElementById('pv'),
    hasCode: !!document.getElementById('code'),
    hasApply: !!document.getElementById('ap'),
    versions: [...document.querySelectorAll('.card.sans')].filter(c => c.textContent.includes('Versions')).reduce((n, c) => n + c.querySelectorAll('.v').length, 0),
    text: document.getElementById('m').innerText,
  }));
  assert.equal(built.hasPreview, true, 'a sim with a version gets its preview back');
  assert.equal(built.hasCode, true, 'and the code box');
  assert.equal(built.hasApply, true, 'and the describe-a-change box');
  assert.equal(built.versions, 1, 'the version is listed, got ' + built.versions);
  assert.match(built.text, /Passed the automatic check/, 'the teacher sees the check passed');
  assert.deepEqual(errors, [], 'still no page errors: ' + errors.join(' | '));
  console.log('Teacher page on an unbuilt sim: renders, explains, Regenerate posts {stage:sims} for this lesson, no page errors');
  console.log('Same page with a version: preview, code box, change box and the version list all come back');
} finally {
  if (browser) await browser.close();
  stop();
}
