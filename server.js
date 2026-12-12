import http from 'node:http';
import { jsonLogs } from './lib/log.js';
jsonLogs();
import { readFileSync, existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { db, newId } from './lib/db.js';
import { generateLesson, generateBank, buildSim, wrapSim, editSim, improveBlock } from './lib/generate.js';
import { findResources } from './lib/resources.js';
import { verifyKeys, review, questionsOf } from './lib/keycheck.js';
import { canCheck, checkSim } from './lib/simcheck.js';
import { llmLog, gateway } from './lib/llm.js';
import { seedDemo, DEMO } from './lib/seed.js';
import { ensureShowcase } from './lib/showcase.js';
import { buildInfo, buildLine, injectBuild } from './lib/build.js';
import * as persist from './lib/persist.js';
import * as neon from './lib/neon.js';
import { clientIp, overLimit } from './lib/limits.js';
import { summarize } from './lib/results.js';
import * as tokens from './lib/token.js';
import { migrate, auditMovedKeys, applyKeyFixes, SCHEMA_V } from './lib/migrate.js';
import { flushRooms, attachChallenge, makeChallenge, getChallenge, leaderboard, createRoom, createGroupRoom, onlineNames, getRoom, viewOf, subscribe, join as joinRoom, act as roomAct, ephemeral, broadcast, persistRoom, dropMember, pruneGhostMembers, helperAnswer, helperSetOn, helperHuman, helperStep, startHelperWatch, looksStuck } from './lib/room.js';
import { groupView } from './lib/collab.js';
import { inviteName, uninviteName, getCollab, setFlags, setGroups, autoGroups, groupOf, canEnter, findGroupRoom } from './lib/collab.js';
import { signup, loginAsync, hashPwAsync, purgeSessions, startSession, cookieFor, clearCookie, userFrom, endSession } from './lib/auth.js';
import { cleanName, cleanStudent, PORT, PUB, MIME, tries, throttled, json, body, getRes, authA, CEV, iceCache, iceServers, studentNames, getA, readKey, setJob, runStages, statsCache, statsFor, runningJobs, runGeneration, studentView, log } from './lib/shared.js';
import routeAuth from './routes/auth.js';
import routeAssignments from './routes/assignments.js';
import routeCollab from './routes/collab.js';
import routeRoom from './routes/room.js';
import routeStudent from './routes/student.js';
import routeEditor from './routes/editor.js';
import routeAdmin from './routes/admin.js';
const routes = [routeAuth, routeAssignments, routeCollab, routeRoom, routeStudent, routeEditor, routeAdmin];

let warming = true;
const WARM_PAGE = '<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><meta http-equiv=refresh content=3><title>Waking up</title><body style="font-family:system-ui;display:flex;align-items:center;justify-content:center;min-height:90vh;margin:0;color:#21242c"><p>AssignLoop is waking up. This page reloads by itself in a few seconds.</p>';
const server = http.createServer(async (req, res) => {
  const t0 = Date.now();
  res.on('finish', () => { const ms = Date.now() - t0; if (res.statusCode >= 500 || ms > 3000) console.warn(JSON.stringify({ ts: new Date().toISOString(), level: res.statusCode >= 500 ? 'error' : 'warn', msg: 'request', method: req.method, path: (req.url || '').split('?')[0].slice(0, 80), status: res.statusCode, ms })); });
  try {
    const u = new URL(req.url, 'http://x');
    const p = u.pathname;
    res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'no-referrer'); res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    if (req.headers['x-forwarded-proto'] === 'https') res.setHeader('Strict-Transport-Security', 'max-age=15552000');
    if (warming && p !== '/healthz') {
      if (p.startsWith('/api/')) { res.writeHead(503, { 'content-type': 'application/json', 'retry-after': '3' }); return res.end(JSON.stringify({ error: 'The server is waking up. Try again in a few seconds.' })); }
      res.writeHead(503, { 'content-type': 'text/html; charset=utf-8', 'retry-after': '3' }); return res.end(WARM_PAGE);
    }
    for (const h of routes) { if ((await h(req, res, u, p)) !== false) return; }
    if (p === '/healthz') {
      let dbOk = true; try { db.prepare('SELECT 1').get(); } catch { dbOk = false; }
      res.writeHead(dbOk ? 200 : 503, { 'content-type': 'application/json' });
      if (neon.enabled && (u.searchParams.get('db') === '1' || Date.now() - neon.status().pingAt > 3600000)) await neon.ping();
      const ns = neon.status();
      return res.end(JSON.stringify({ ok: dbOk, build: buildInfo(), warming, uptimeSec: Math.round(process.uptime()), persist: persist.status(), neon: neon.enabled ? { ok: ns.pingOk !== false && ns.failures === 0 ? true : ns.pingOk === true && Date.now() - ns.lastErrorAt > 600000, pingOk: ns.pingOk, pingMs: ns.pingMs, pingAgeSec: ns.pingAt ? Math.round((Date.now() - ns.pingAt) / 1000) : null, syncAgeSec: ns.lastOkAt ? Math.round((Date.now() - ns.lastOkAt) / 1000) : null, rows: ns.rows, failures: ns.failures, lastError: ns.lastError } : { enabled: false }, tokens: { ...tokens.stats, enforcing: tokens.enforcing() } }));
    }
    if (p === '/favicon.ico') { res.writeHead(204); return res.end(); }
    const adminOk = () => process.env.IA_ADMIN_TOKEN && req.headers['x-admin'] === process.env.IA_ADMIN_TOKEN;
    if (p === '/api/build') { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); return res.end(JSON.stringify(buildInfo())); }
    if (p === '/api/llm-log') { if (!adminOk()) return json(res, 403, { error: 'no' }); return json(res, 200, llmLog.slice(-50)); }
    if (p === '/api/dedupe-log') { if (!adminOk()) return json(res, 403, { error: 'no' }); try { const lines = readFileSync(join(process.env.IA_DATA_DIR || 'data', 'dedupe.jsonl'), 'utf8').trim().split('\n').filter(Boolean).slice(-200).map((l) => { try { return JSON.parse(l); } catch { return { raw: l }; } }); return json(res, 200, { count: lines.length, rows: lines }); } catch { return json(res, 200, { count: 0, rows: [] }); } }
    if (p === '/api/neon-parity') { if (!adminOk()) return json(res, 403, { error: 'no' }); return json(res, 200, (await neon.parity()) || { enabled: false }); }
    if (p === '/api/llm-stats') { if (!adminOk()) return json(res, 403, { error: 'no' }); return json(res, 200, (await gateway()).stats(Number(new URL(req.url, 'http://x').searchParams.get('s') || 3600) * 1000)); }
    // A read-only key must not open an editing page at all: the write routes already refuse it, but a
    // page that opens and then fails every action reads as broken, and a page full of buttons that
    // cannot work reads as permission. Both the assignment editor and the groups page are editors, so
    // a read-only link is sent to the results, which is the page it is entitled to.
    if ((/^\/ed\/\w+$/.test(p) || /^\/g\/\w+$/.test(p)) && String(u.searchParams.get('key') || '').startsWith('ro-')) {
      const aid = p.split('/').pop();
      res.writeHead(302, { Location: '/t/' + encodeURIComponent(aid) + '?key=' + encodeURIComponent(String(u.searchParams.get('key') || '')), 'Cache-Control': 'no-store' });
      return res.end();
    }
    // pages
    const pages = { '/': 'landing.html', '/alt': 'alt.html', '/login': 'auth.html', '/signup': 'auth.html', '/dashboard': 'dashboard.html', '/new': 'new.html', '/gallery': 'gallery.html' };
    let file = pages[p] || (p.match(/^\/e\/\w+$/) ? 'e.html' : p.match(/^\/ed\/\w+$/) ? 'ed.html' : p.match(/^\/g\/\w+$/) ? 'g.html' : p.match(/^\/a\/\w+$/) ? 'a.html' : p.match(/^\/t\/\w+$/) ? 't.html' : p.match(/^\/pv\/\w+$/) ? 'pv.html' : p.slice(1));
    const fp = normalize(join(PUB, file));
    if (!fp.startsWith(PUB) || !existsSync(fp)) { if (p.length > 1 && p.endsWith('/') && !p.startsWith('/api/')) { res.writeHead(301, { Location: p.replace(/\/+$/, '') + (u.search || '') }); return res.end(); } res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(readFileSync(join(PUB, '404.html'))); }
    res.writeHead(200, { 'Content-Type': MIME[extname(fp)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    const body = readFileSync(fp);
    if (extname(fp) === '.html') {
      // The front page's teacher link carries the demo key in the markup, but an install can set
      // DEMO_TEACHER_KEY to its own value, and then the link in the file is a key that is not the
      // one this server accepts. Serve the link with the key this process actually uses.
      const html = injectBuild(body.toString('utf8')).replaceAll('/t/demo0001?key=demo-teacher-key', '/t/demo0001?key=' + encodeURIComponent(readKey(getA(DEMO.id) || { teacher_key: DEMO.key })));
      return res.end(html);
    }
    res.end(body);
  } catch (e) {
    console.error(e);
    (console.error('[500]', e.message), json(res, 500, { error: 'Something went wrong. Please try again.' }));
  }
});
process.on('unhandledRejection', (e) => console.error(JSON.stringify({ level: 'error', msg: 'unhandledRejection kept alive', error: String((e && e.message) || e).slice(0, 300) })));
process.on('uncaughtException', (e) => console.error(JSON.stringify({ level: 'error', msg: 'uncaughtException kept alive', error: String((e && e.message) || e).slice(0, 300) })));
server.listen(PORT, () => console.log('interactive-assignments on', PORT, '|', buildLine()));
async function boot() {
  let restoreOk = true;
  let fromNeon = false;
  if (process.env.IA_NEON_PRIMARY === '1') { try { fromNeon = await neon.restore(); if (fromNeon) console.log('[neon] restored from Neon'); } catch (e) { console.error(JSON.stringify({ level: 'error', msg: 'neon restore failed, falling back to Redis', error: String(e.message).slice(0, 200) })); } }
  try { if (!fromNeon && await persist.restore()) console.log('[persist] restored snapshot'); } catch (e) { restoreOk = false; persist.block(); console.error(JSON.stringify({ level: 'error', msg: 'persist restore failed, saving disabled so the stored copy is not overwritten', error: e.message })); }
  if (restoreOk) {
    try { const ran = migrate(db); if (ran.length) console.log('[migrate]', JSON.stringify(ran)); } catch (e) { console.error('[migrate]', e.message); }
    // A running install restores its database from the snapshot, so the demo row can still carry a
    // key generated before DEMO_TEACHER_KEY existed, and the front page's "See the teacher view"
    // link then lands on "This teacher link is not valid". Repair that one row on every boot, so
    // the documented key is true on a running install and not only on a fresh seed.
    try {
      const before = db.prepare('SELECT teacher_key FROM assignments WHERE id=?').get(DEMO.id);
      if (before && before.teacher_key !== DEMO.key) {
        db.prepare('UPDATE assignments SET teacher_key=? WHERE id=?').run(DEMO.key, DEMO.id);
        console.log('[demo] teacher key repaired for ' + DEMO.id);
      }
    } catch (e) { console.error('[demo] key repair failed: ' + e.message); }
    // A reviewed correction list, applied only when it exists in the deploy. Every entry is matched
    // exactly (lesson, question, the option the key is on, the option it belongs on); anything that
    // does not match is skipped and logged, never forced. This is the only path that moves a key.
    const fixFile = join(process.env.IA_DATA_DIR || 'data', 'key-fixes.json');
    if (existsSync(fixFile)) {
      try {
        const fixes = JSON.parse(readFileSync(fixFile, 'utf8'));
        const r = applyKeyFixes(db, Array.isArray(fixes) ? fixes : fixes.fixes);
        console.log('[keys] fixes applied ' + r.applied.length + ' skipped ' + r.skipped.length);
        if (r.applied.length) await persist.save();
      } catch (e) { console.error('[keys] fixes failed: ' + e.message); }
    }
    persist.start();
    neon.start();
    process.on('SIGTERM', () => { try { flushRooms(); } catch {} Promise.allSettled([persist.save(), neon.sync()]).then((r) => { r.forEach((x) => { if (x.status === 'rejected') console.error('[persist] shutdown flush', x.reason && x.reason.message); }); }).finally(() => process.exit(0)); });
  }
  try { const g = pruneGhostMembers(); if (g) console.log('[rooms] pruned ghost members', g); } catch (e) { console.error('[prune]', e.message); }
  if (process.env.IA_SEED) { try { seedDemo(); } catch (e) { console.error('[seed]', e.message); } }
  try { const r = ensureShowcase(); if (r !== 'unchanged') console.log('[showcase]', r); } catch (e) { console.error('[showcase]', e.message); }
  startHelperWatch(log);
  try { db.prepare("UPDATE jobs SET status='failed', error='The server restarted while this step was running.' WHERE status='running'").run(); } catch (e) { console.error('[boot jobs]', e.message); }
  try { const n = db.prepare("UPDATE assignments SET status='failed', error=? WHERE status='generating'").run('The server restarted while we were building this. Please try again.').changes; if (n) console.log('[boot] marked', n, 'interrupted generation(s) failed'); } catch (e) { console.warn('[boot sweep]', e.message); }
  setInterval(() => { try { purgeSessions(); } catch {} }, 3600000).unref();
  warming = false;
}
boot().catch((e) => { console.error('[boot]', e.message); warming = false; });

