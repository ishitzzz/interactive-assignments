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
import { seedDemo } from './lib/seed.js';
import * as persist from './lib/persist.js';
import { clientIp, overLimit } from './lib/limits.js';
import { summarize } from './lib/results.js';
import * as tokens from './lib/token.js';
import { migrate, SCHEMA_V } from './lib/migrate.js';
import { flushRooms, attachChallenge, makeChallenge, getChallenge, leaderboard, createRoom, createGroupRoom, onlineNames, getRoom, viewOf, subscribe, join as joinRoom, act as roomAct, ephemeral, broadcast, persistRoom, dropMember, pruneGhostMembers, helperAnswer, helperSetOn, helperHuman, helperStep, startHelperWatch, looksStuck } from './lib/room.js';
import { groupView } from './lib/collab.js';
import { inviteName, uninviteName, getCollab, setFlags, setGroups, autoGroups, groupOf, canEnter, findGroupRoom } from './lib/collab.js';
import { signup, loginAsync, hashPwAsync, purgeSessions, startSession, cookieFor, clearCookie, userFrom, endSession } from './lib/auth.js';
const cleanName = (v) => String(v || '').replace(/<[^>]*>?/g, '').replace(/[<>\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
const cleanStudent = (v) => { const n = cleanName(v); return n.toLowerCase() === 'teacher' ? '' : n; };

const PORT = Number(process.env.PORT || 3000);
const PUB = new URL('./public/', import.meta.url).pathname;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };

const tries = new Map();
const throttled = (k, max = 8, win = 600000) => { const n = Date.now(); const a = (tries.get(k) || []).filter((t) => n - t < win); a.push(n); tries.set(k, a); return a.length > max; };
const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
const body = (req) => new Promise((ok, no) => { let b = ''; req.on('data', (c) => { b += c; if (b.length > 1e6) req.destroy(); }); req.on('end', () => { try { ok(b ? JSON.parse(b) : {}); } catch (e) { no(e); } }); });
const getRes = (aid, qid) => { const r = db.prepare('SELECT data FROM resources WHERE aid=? AND qid=?').get(aid, qid); return r ? JSON.parse(r.data).items : []; };
const authA = (req, id, key) => { const r = getA(id); if (!r) return null; const u = userFrom(req); return (u && r.owner_id === u.id) || (key && r.teacher_key === key) ? r : null; };
const CEV = new Set(['mic_on', 'mic_off', 'cam_on', 'cam_off', 'speaking_started', 'speaking_stopped', 'hint_requested', 'sim_interaction', 'chat_sent', 'conn_quality', 'media_failed', 'link_state']);
let iceCache = { t: 0, v: null };
async function iceServers() {
  const base = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];
  if (process.env.TURN_JSON) { try { return [...base, ...JSON.parse(process.env.TURN_JSON)]; } catch { return base; } }
  const app = process.env.METERED_APP, key = process.env.METERED_API_KEY; if (!app || !key) return base;
  if (iceCache.v && Date.now() - iceCache.t < 600000) return iceCache.v;
  try { const r = await fetch(`https://${app}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(key)}`); const j = await r.json(); if (Array.isArray(j) && j.length) { iceCache = { t: Date.now(), v: j }; return j; } } catch (e) { console.error('[ice]', e.message); }
  return iceCache.v || base;
}
const studentNames = (aid) => db.prepare("SELECT DISTINCT student FROM events WHERE aid=? AND type='start' ORDER BY student").all(aid).map((r) => r.student);
const getA = (id) => db.prepare('SELECT * FROM assignments WHERE id=?').get(id);

function setJob(aid, stage, status, error) {
  const r = db.prepare('SELECT attempts FROM jobs WHERE aid=? AND stage=?').get(aid, stage);
  const att = (r?.attempts || 0) + (status === 'running' ? 1 : 0);
  db.prepare('INSERT OR REPLACE INTO jobs(aid,stage,status,attempts,error,updated) VALUES(?,?,?,?,?,?)').run(aid, stage, status, att, String(error || '').slice(0, 300), Date.now());
}

async function runStages(id, lesson, input, which) {
  const setP = (p) => db.prepare('UPDATE assignments SET progress=? WHERE id=?').run(p, id);
  const aborted = () => { const r = db.prepare('SELECT status FROM assignments WHERE id=?').get(id); return !r || r.status === 'cancelled'; };
  const stage = async (name, fn) => {
    if (!which.includes(name)) return;
    setJob(id, name, 'running', '');
    try { const note = await fn(); setJob(id, name, aborted() ? 'cancelled' : 'done', note || ''); }
    catch (e) { console.error('[stage failed]', id, name, e.message); setJob(id, name, 'failed', e.message); }
  };
  await stage('sims', async () => {
    const all = lesson.blocks.filter((b) => b.type === 'sim');
    const todo = all.filter((b) => { const x = db.prepare('SELECT html, verified FROM sims WHERE aid=? AND sim_id=?').get(id, b.id); return !x || x.html.includes('This simulation is being built'); });
    let done = 0, failed = 0, last = '';
    await Promise.all(todo.map(async (b) => {
      try {
        if (aborted()) return;
        const { html, model, verified, rounds, note } = await buildSim(b, lesson);
        if (aborted()) return;
        db.prepare('INSERT OR REPLACE INTO sims(aid,sim_id,html,model,verified,rounds,vnote) VALUES(?,?,?,?,?,?,?)').run(id, b.id, html, model, verified ? 1 : 0, rounds || 0, note || '');
        db.prepare('INSERT OR REPLACE INTO sim_versions(aid,sim_id,v,html,note,ts) VALUES(?,?,1,?,?,?)').run(id, b.id, html, 'Generated', Date.now());
      } catch (e) { failed++; last = e.message; console.error('[sim build failed]', id, b.id, e.message); }
      setP(`Built ${++done} of ${todo.length} simulations`);
    }));
    if (failed) throw new Error(`${failed} of ${todo.length} simulations could not be built: ${last}`);
  });
  if (aborted()) return;
  await stage('bank', async () => {
    setP('Writing extra practice questions for students who need them');
    lesson.bank = await generateBank(lesson);
    db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(lesson), id);
  });
  if (aborted()) return;
  await stage('keys', async () => {
    setP('Checking the answer keys');
    const r = await verifyKeys(lesson);
    db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(lesson), id);
    return `${r.agree} agree, ${r.disputed} disputed, ${r.unchecked} not checked`;
  });
  if (aborted()) return;
  await stage('resources', async () => {
    setP('Finding resources for each concept');
    let failed = 0;
    await Promise.all(lesson.concepts.map(async (c) => {
      try {
        if (aborted()) return;
        const r = await findResources(c.name, { title: lesson.title, level: input.level });
        if (aborted()) return;
        db.prepare('INSERT OR REPLACE INTO resources(aid,qid,data) VALUES(?,?,?)').run(id, 'c:' + c.id, JSON.stringify(r));
        for (const q of lesson.blocks.filter((b) => b.type === 'question' && b.concept === c.id)) db.prepare('INSERT OR REPLACE INTO resources(aid,qid,data) VALUES(?,?,?)').run(id, q.id, JSON.stringify(r));
      } catch (e) { failed++; console.error('[resources failed]', id, c.id, e.message); }
    }));
    if (failed) throw new Error(`${failed} of ${lesson.concepts.length} concepts have no resources`);
  });
  if (aborted()) return;
  const bad = db.prepare("SELECT count(*) n FROM jobs WHERE aid=? AND status='failed'").get(id).n;
  db.prepare("UPDATE assignments SET progress=? WHERE id=?").run(bad ? 'Ready, but some steps failed' : 'Ready', id);
}

const statsCache = new Map();
function statsFor(r) {
  const f = db.prepare('SELECT count(*) n, coalesce(max(id),0) m FROM events WHERE aid=?').get(r.id);
  const key = `${f.n}:${f.m}:${r.lesson.length}`;
  const hit = statsCache.get(r.id);
  if (hit && hit.key === key) return hit.st;
  const sm = summarize(JSON.parse(r.lesson), db.prepare('SELECT * FROM events WHERE aid=? ORDER BY id').all(r.id));
  const st = { n: sm.total_students, c: sm.completed };
  statsCache.set(r.id, { key, st });
  return st;
}

const runningJobs = new Set();
async function runGeneration(id, input) {
  const setP = (p) => db.prepare('UPDATE assignments SET progress=? WHERE id=?').run(p, id);
  const aborted = () => { const r = db.prepare('SELECT status FROM assignments WHERE id=?').get(id); return !r || r.status === 'cancelled'; };
  try {
    setP('Writing the lesson and questions');
    const lesson = await generateLesson(input);
    if (aborted()) return;
    const sims = lesson.blocks.filter((b) => b.type === 'sim');
    const placeholder = '<!doctype html><html><body style="font-family:system-ui;display:flex;align-items:center;justify-content:center;min-height:70vh;margin:0;color:#626569;font-size:15px"><p>This simulation is being built. It appears here in about a minute.</p><script>setTimeout(function(){location.reload()},10000)</script></body></html>';
    for (const b of sims) db.prepare('INSERT OR REPLACE INTO sims(aid,sim_id,html,model) VALUES(?,?,?,?)').run(id, b.id, placeholder, '');
    if (aborted()) return;
    db.prepare("UPDATE assignments SET status='ready', lesson=?, progress=? WHERE id=?").run(JSON.stringify(lesson), sims.length ? `Link ready to share. Building ${sims.length} simulation${sims.length === 1 ? '' : 's'}...` : 'Link ready to share. Finishing touches...', id);
    setJob(id, 'lesson', 'done', '');
    await runStages(id, lesson, input, ['sims', 'bank', 'keys', 'resources']);
  } catch (e) {
    console.error('[generation failed]', id, e.message);
    db.prepare("UPDATE assignments SET status='failed', error=? WHERE id=?").run('We could not build this one right now. Please try again in a minute.', id);
  }
}

function studentView(row) {
  const l = JSON.parse(row.lesson);
  return {
    id: row.id, title: l.title, summary: l.summary,
    blocks: l.blocks.map((b) => b.type === 'question'
      ? { type: 'question', id: b.id, concept: b.concept, stem: b.stem, hint_after_seconds: b.hint_after_seconds, options: b.options.map((o) => ({ text: o.text })) }
      : b),
  };
}

const log = (aid, student, type, block, data) =>
  db.prepare('INSERT INTO events(aid,student,ts,type,block,data) VALUES(?,?,?,?,?,?)').run(aid, student, Date.now(), type, block || null, data ? JSON.stringify(data) : null);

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
    let m;
    if (req.method === 'POST' && (p === '/api/signup' || p === '/api/login')) {
      const b = await body(req);
      const ip = clientIp(req);
      if (throttled(p + '|' + String(b.email || '').toLowerCase() + '|' + ip)) return json(res, 429, { error: 'Too many attempts. Wait a few minutes.' });
      if (p === '/api/signup') {
        if (overLimit('signup|' + ip, 5, 3600000) || overLimit('signup|all', 60, 3600000)) return json(res, 429, { error: 'Too many new accounts from here. Try again later.' });
        if (process.env.IA_SIGNUP_CODE && String(b.code || '') !== process.env.IA_SIGNUP_CODE) return json(res, 403, { error: 'Sign-up needs an invite code. Ask the person who shared this site.' });
      }
      try {
        const pw = String(b.password || '');
        const uid = p === '/api/signup' ? signup(b.email, b.name, pw.slice(0, 200), pw.length >= 8 ? await hashPwAsync(pw) : undefined) : await loginAsync(b.email, pw);
        res.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': cookieFor(startSession(uid), req.headers['x-forwarded-proto'] === 'https') });
        return res.end(JSON.stringify({ ok: true }));
      } catch (e) { return json(res, 400, { error: e.message }); }
    }
    if (req.method === 'POST' && p === '/api/logout') { endSession(req); res.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': clearCookie }); return res.end('{}'); }
    if (p === '/api/me') { const me = userFrom(req); return json(res, me ? 200 : 401, me || { error: 'not logged in' }); }
    if (p === '/api/my/assignments') {
      const me = userFrom(req); if (!me) return json(res, 401, { error: 'not logged in' });
      const arch = u.searchParams.get('archived') === '1' ? 1 : 0;
      const rows = db.prepare("SELECT id,topic,level,board,status,created_at,lesson,archived FROM assignments WHERE owner_id=? AND status!='cancelled' AND archived=? ORDER BY created_at DESC").all(me.id, arch);
      return json(res, 200, rows.map((r) => {
        let st = { n: 0, c: 0 }; if (r.lesson) { try { st = statsFor(r); } catch {} }
        return { id: r.id, title: r.lesson ? JSON.parse(r.lesson).title : r.topic, topic: r.topic, level: r.level, status: r.status, created_at: r.created_at, students: st.n, completed: st.c, archived: !!r.archived };
      }));
    }
    if ((m = p.match(/^\/api\/assignments\/(\w+)\/key-review$/))) {
      if (req.method === 'GET') {
        if (!authA(req, m[1], u.searchParams.get('key'))) return json(res, 403, { error: 'wrong key' });
        const l = JSON.parse(getA(m[1]).lesson || '{"blocks":[]}');
        const qs = questionsOf(l);
        return json(res, 200, { checked: qs.filter((q) => q.keycheck).length, total: qs.length, disputed: qs.filter((q) => q.keycheck === 'disputed').map((q) => ({ id: q.id, stem: q.stem, options: q.options.map((o) => ({ text: o.text, correct: o.correct === true })), alt: q.keyalt })) });
      }
      const b = await body(req);
      if (!authA(req, m[1], b.key)) return json(res, 403, { error: 'wrong key' });
      if (!['keep', 'switch'].includes(b.action)) return json(res, 400, { error: 'bad action' });
      const l = JSON.parse(getA(m[1]).lesson);
      if (!review(l, String(b.qid), b.action)) return json(res, 404, { error: 'No such question or no alternative answer.' });
      db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(l), m[1]);
      return json(res, 200, { ok: true });
    }
    if ((m = p.match(/^\/api\/assignments\/(\w+)\/jobs$/))) {
      if (!authA(req, m[1], u.searchParams.get('key'))) return json(res, 403, { error: 'wrong key' });
      return json(res, 200, db.prepare('SELECT stage, status, attempts, error, updated FROM jobs WHERE aid=?').all(m[1]));
    }
    if (req.method === 'POST' && (m = p.match(/^\/api\/assignments\/(\w+)\/retry$/))) {
      const b = await body(req);
      if (!authA(req, m[1], b.key)) return json(res, 403, { error: 'wrong key' });
      const a = getA(m[1]);
      if (a.status !== 'ready' || !a.lesson) return json(res, 409, { error: 'Nothing to retry yet.' });
      if (throttled('retry|' + m[1], 10, 3600000)) return json(res, 429, { error: 'Too many retries this hour.' });
      if (runningJobs.has(m[1])) return json(res, 409, { error: 'A retry is already running.' });
      const failed = db.prepare("SELECT stage FROM jobs WHERE aid=? AND status IN ('failed','running')").all(m[1]).map((x) => x.stage).filter((x) => x !== 'lesson');
      if (b.stage === 'keys' && !failed.includes('keys')) failed.push('keys');
      if (!failed.length) return json(res, 200, { ok: true, stages: [] });
      runningJobs.add(m[1]);
      runStages(m[1], JSON.parse(a.lesson), { level: a.level }, failed).catch((e) => console.error('[retry]', e.message)).finally(() => runningJobs.delete(m[1]));
      return json(res, 200, { ok: true, stages: failed });
    }
    if (req.method === 'POST' && (m = p.match(/^\/api\/assignments\/(\w+)\/(cancel|archive|delete)$/))) {
      const me = userFrom(req); if (!me) return json(res, 401, { error: 'not logged in' });
      const a = getA(m[1]); if (!a || a.owner_id !== me.id) return json(res, 403, { error: 'not yours' });
      if (m[2] === 'cancel') { if (a.status === 'generating') db.prepare("UPDATE assignments SET status='cancelled', progress='Cancelled' WHERE id=?").run(m[1]); return json(res, 200, { ok: true, cancelled: a.status === 'generating' }); }
      if (m[2] === 'archive') { const b = await body(req); db.prepare('UPDATE assignments SET archived=? WHERE id=?').run(b.archived ? 1 : 0, m[1]); return json(res, 200, { ok: true }); }
      db.prepare('DELETE FROM assignments WHERE id=?').run(m[1]);
      for (const t of ['sims', 'sim_versions', 'resources', 'events', 'rooms', 'challenges', 'jobs']) db.prepare(`DELETE FROM ${t} WHERE aid=?`).run(m[1]);
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && p === '/api/assignments') {
      const b = await body(req);
      const me = userFrom(req); if (!me) return json(res, 401, { error: 'Log in to create assignments' });
      if (!(b.topic?.trim() || b.source?.trim()) || !b.level?.trim()) return json(res, 400, { error: 'topic and level are required' });
      if (throttled('gen|' + me.id, 12, 3600000)) return json(res, 429, { error: 'Too many assignments this hour. Try again later.' });
      if (overLimit('gen|ip|' + clientIp(req), 20, 3600000)) return json(res, 429, { error: 'Too many assignments from here this hour. Try again later.' });
      if (overLimit('gen|all', Number(process.env.IA_GEN_DAILY) || 40, 86400000)) return json(res, 429, { error: 'The free daily limit for new assignments is used up. Try again tomorrow.' });
      if (db.prepare("SELECT count(*) n FROM assignments WHERE owner_id=? AND status='generating'").get(me.id).n >= 2) return json(res, 429, { error: 'Two assignments are already being built. Wait for one to finish.' });
      const id = newId(4), key = newId(8);
      db.prepare("INSERT INTO assignments(id,teacher_key,topic,level,board,language,status,created_at,progress,owner_id) VALUES(?,?,?,?,?,?,'generating',?,?,?)")
        .run(id, key, (b.topic || '').trim() || String(b.source).trim().slice(0, 60), b.level.trim(), (b.board || '').trim(), (b.language || 'English').trim(), Date.now(), 'Starting', me.id);
      runGeneration(id, { source: String(b.source || '').slice(0, 20000), topic: (b.topic || '').trim(), level: b.level.trim(), board: b.board, language: b.language || 'English', notes: b.notes });
      return json(res, 200, { id, teacher_key: key });
    }
    if (req.method === 'POST' && (m = p.match(/^\/api\/assignments\/(\w+)\/room$/))) {
      const b = await body(req); const name = cleanStudent(b.name);
      if (!name || !getA(m[1]) || getA(m[1]).status !== 'ready') return json(res, 400, { error: 'name required / assignment not ready' });
      let ch = null; if (b.c) { const c = getChallenge(String(b.c)); if (!c || c.aid !== m[1]) return json(res, 400, { error: 'bad challenge' }); ch = { code: c.code, minutes: c.minutes }; }
      if (overLimit('room|ip|' + clientIp(req), 300, 3600000)) return json(res, 429, { error: 'Too many lessons started from this network. Try again in a little while.' });
      const st = createRoom(m[1], ch); joinRoom(st, name); log(m[1], name, 'start', null, { room: st.id });
      return json(res, 200, { room: st.id });
    }
    if (req.method === 'POST' && p === '/api/dev/seed' && process.env.IA_SEED && !req.headers['x-forwarded-for']) { const r = seedDemo(); const local = /^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/.test(req.socket.remoteAddress || ''); return json(res, 200, r ? (local ? { id: r.id, key: r.key, email: r.email, password: r.password } : { id: r.id }) : { error: 'no fixture' }); }
    if ((m = p.match(/^\/api\/assignments\/(\w+)\/collab$/))) {
      const b = req.method === 'POST' ? await body(req) : {};
      const a = authA(req, m[1], req.method === 'POST' ? b.key : u.searchParams.get('key')); if (!a) return json(res, 403, { error: 'wrong key' });
      let c = getCollab(m[1]);
      if (req.method === 'POST') {
        if ((b.groups !== undefined || b.auto) && b.rev !== undefined && Number(b.rev) !== (c.rev || 0)) return json(res, 409, { error: 'Another session changed the groups. The page was refreshed with the latest, so make your change again.' });
        if (b.uninvite !== undefined) { const r = uninviteName(m[1], b.uninvite, studentNames(m[1])); if (r.error) return json(res, 400, r); c = r; }
        if (b.invite !== undefined) { const r = inviteName(m[1], b.invite); if (r.error) return json(res, 400, r); c = r; }
        if (b.groups !== undefined) { const r = setGroups(m[1], b.groups); if (r.error) return json(res, 400, r); c = r; }
        if (b.auto) { const r = autoGroups(m[1], [...new Set([...studentNames(m[1]), ...(c.invited || [])])], b.auto.n); if (r.error) return json(res, 400, r); c = r; }
        c = setFlags(m[1], b);
      }
      const opened = studentNames(m[1]); const have = new Set(opened.map((x) => x.toLowerCase())); const extra = [...(c.invited || []), ...c.groups.flatMap((g) => g.members)].filter((x, i, a) => !have.has(x.toLowerCase()) && a.findIndex((y) => y.toLowerCase() === x.toLowerCase()) === i);
      return json(res, 200, { ...c, students: [...opened, ...extra].sort(), opened, rooms: c.groups.map((g) => { const rid = findGroupRoom(m[1], g.id); const st = rid && getRoom(rid); return { gid: g.id, room: rid, online: st ? onlineNames(st) : [], muted: st?.group?.muted || {}, removed: st?.group?.removed || {} }; }) });
    }
    if (req.method === 'POST' && (m = p.match(/^\/api\/assignments\/(\w+)\/collab\/mod$/))) {
      const b = await body(req); const a = authA(req, m[1], b.key); if (!a) return json(res, 403, { error: 'wrong key' });
      const c = getCollab(m[1]); const g = c.groups.find((x) => x.id === b.gid); const name = cleanName(b.name);
      if (!g || !g.members.includes(name)) return json(res, 400, { error: 'not in that group' });
      const rid = findGroupRoom(m[1], g.id); const st = rid && getRoom(rid); if (!st) return json(res, 404, { error: 'group has not started' });
      st.group.muted ??= {}; st.group.removed ??= {};
      if (b.action === 'mute') st.group.muted[name] = true; else if (b.action === 'unmute') delete st.group.muted[name];
      else if (b.action === 'remove') { st.group.removed[name] = true; delete st.members[name]; } else if (b.action === 'restore') delete st.group.removed[name];
      else return json(res, 400, { error: 'bad action' });
      log(m[1], name, 'teacher_' + b.action, null, { room: st.id, group_id: g.id }); persistRoom(st); broadcast(st);
      return json(res, 200, { ok: true });
    }
    if (req.method === 'GET' && (m = p.match(/^\/api\/assignments\/(\w+)\/group$/))) {
      const g = groupOf(m[1], cleanStudent(u.searchParams.get('name')));
      return json(res, 200, { group: g ? { name: g.name, members: g.members, voice: g.voice, video: g.video } : null });
    }
    if (req.method === 'POST' && (m = p.match(/^\/api\/assignments\/(\w+)\/group-room$/))) {
      const b = await body(req); const name = cleanStudent(b.name); const a = getA(m[1]);
      if (!name || !a || a.status !== 'ready') return json(res, 400, { error: 'name required / assignment not ready' });
      const g = groupOf(m[1], name); if (!g) return json(res, 403, { error: 'You are not in a group for this assignment.' });
      let rid = findGroupRoom(m[1], g.id); let st = rid ? getRoom(rid) : null;
      if (!st) st = createGroupRoom(m[1], g);
      if (!joinRoom(st, name)) return json(res, 403, { error: 'This group cannot take you right now.' });
      log(m[1], name, 'member_joined', null, { room: st.id, group_id: g.id });
      return json(res, 200, { room: st.id });
    }
    if ((m = p.match(/^\/api\/room\/(\w+)\/(state|stream|act|cursor|chat|rtc|challenge|ice|cev)$/))) {
      const st = getRoom(m[1]); if (!st) return json(res, 404, { error: 'no such room' });
      const name = cleanStudent(u.searchParams.get('name'));
      const tok = String(u.searchParams.get('tok') || req.headers['x-ia-token'] || '');
      if (name && !u.searchParams.get('watch') && (m[2] === 'state' || m[2] === 'stream')) { const g = tokens.gate(st, name, tok); if (g) return json(res, g.status, { error: g.error }); }
      if (m[2] === 'state') { if (name && !u.searchParams.get('watch') && u.searchParams.get('join') === '1' && !joinRoom(st, name)) return json(res, 403, { error: 'You are not part of this group room.' }); let v; try { v = viewOf(st); } catch (e) { console.error('[room] view failed for', m[1], e.message); return json(res, 404, { error: 'no such room' }); } if (name && !u.searchParams.get('watch') && u.searchParams.get('join') === '1') { const t = tokens.issue(st, name); if (t) v = { ...v, tok: t }; } return json(res, 200, v); }
      if (m[2] === 'stream') {
        const watch = u.searchParams.get('watch');
        if (watch && !authA(req, st.aid, u.searchParams.get('key'))) return json(res, 403, { error: 'only the teacher can watch' });
        if (!name && !watch) return json(res, 400, { error: 'name' });
        if (!watch) {
          if (!joinRoom(st, name)) return json(res, 403, { error: 'You are not part of this group room.' });
          if (st.group) { const was = (db.prepare("SELECT 1 FROM events WHERE aid=? AND student=? AND type='member_joined' AND data LIKE ?").get(st.aid, name, '%' + st.group.id + '%')); log(st.aid, name, was ? 'member_reconnected' : 'member_joined', null, { room: st.id, group_id: st.group.id }); res.on('close', () => log(st.aid, name, 'member_left', null, { room: st.id, group_id: st.group.id })); }
          else log(st.aid, name, 'start', null, { room: st.id, joined: true });
        }
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
        res.write('retry: 2000\n' + ': ' + ' '.repeat(2048) + '\n\n');
        subscribe(st, watch ? '\u0000teacher' : name, res);
        const ka = setInterval(() => res.write(': k\n\n'), 12000); res.on('close', () => clearInterval(ka));
        return;
      }
      const b = await body(req); let who = cleanName(b.name);
      const isT = (m[2] === 'chat' || m[2] === 'rtc') && b.key && authA(req, st.aid, String(b.key));
      if (isT) who = 'Teacher';
      if (!who || (!isT && !st.members[who])) return json(res, 403, { error: 'not in this room' });
      if (!isT) { const g = tokens.gate(st, who, tok); if (g) return json(res, g.status, { error: g.error }); }
      if (st.group && !isT && (!getCollab(st.aid).enabled || st.group.removed?.[who] || (!canEnter(st, who) && !st.members[who]))) return json(res, 403, { error: 'not in this group' });
      if (m[2] === 'ice') return json(res, 200, { iceServers: await iceServers() });
      if (m[2] === 'cev') {
        if (!st.group || isT) return json(res, 400, { error: 'group rooms only' });
        const t = String(b.type || ''); if (!CEV.has(t)) return json(res, 400, { error: 'bad type' });
        const d = { room: st.id, group_id: st.group.id }; if (b.data && typeof b.data === 'object') for (const [k, v] of Object.entries(b.data).slice(0, 12)) d[String(k).slice(0, 24)] = typeof v === 'number' ? v : String(v).slice(0, 60);
        if (t === 'chat_sent') d.len = Number(b.data?.len) || 0;
        log(st.aid, who, t, b.qid ? String(b.qid).slice(0, 40) : null, d); return json(res, 200, { ok: true });
      }
      if (m[2] === 'rtc' && st.group) { const gv = groupView(st); if (!gv.voice || st.group.removed?.[who]) return json(res, 403, { error: 'voice is off' }); }
      if (m[2] === 'cursor') { ephemeral(st, 'cur', { name: who, x: b.x, y: b.y, tab: b.tab }); return json(res, 200, {}); }
      if (m[2] === 'rtc') { ephemeral(st, 'rtc', { from: who, to: b.to ? String(b.to).slice(0, 40) : null, kind: String(b.kind || '').slice(0, 12), data: b.data ?? null }); return json(res, 200, {}); }
      if (m[2] === 'chat' && b.toggle) { if (isT) return json(res, 403, { error: 'students only' }); helperSetOn(st, !!b.on); return json(res, 200, { ok: true }); }
      if (m[2] === 'chat') {
        const text = String(b.text || '').trim().slice(0, 500); if (!text) return json(res, 400, { error: 'empty' });
        const msg = { id: newId(4), from: who, text, ts: Date.now() };
        (st.chat ??= []).push(msg); if (st.chat.length > 200) st.chat.shift(); persistRoom(st); ephemeral(st, 'chat', msg);
        const solo = !isT && Object.keys(st.members || {}).length === 1;
        const hm = (b.helper || solo) && !isT ? [text, text] : text.match(/^@helper\b\s*(.*)$/is);
        if (hm) {
          st.helperCalls = (st.helperCalls || 0) + 1;
          if (st.helperCalls > 40 || overLimit('helper|ip|' + clientIp(req), 200, 3600000)) { json(res, 200, { ok: true }); const r3 = { id: newId(4), from: 'Helper', text: 'I have answered a lot of questions in this lesson. Try the hint on the question, or ask your teacher.', ts: Date.now(), bot: true }; st.chat.push(r3); persistRoom(st); ephemeral(st, 'chat', r3); return; }
          json(res, 200, { ok: true });
          helperAnswer(st, who, String(b.bid || st.seq[st.idx] || '').slice(0, 40), hm[1] || 'Help me with this lesson.').then((t) => { const r2 = { id: newId(4), from: 'Helper', text: t, ts: Date.now(), bot: true }; st.chat.push(r2); if (st.chat.length > 200) st.chat.shift(); persistRoom(st); ephemeral(st, 'chat', r2); }).catch(() => { const r2 = { id: newId(4), from: 'Helper', text: 'I could not answer just now. Try again in a moment.', ts: Date.now(), bot: true }; st.chat.push(r2); ephemeral(st, 'chat', r2); });
          return;
        }
        if (!isT && !(b.helper)) { helperHuman(st); if (looksStuck(text)) setTimeout(() => helperStep(st, 'chat', log).catch(() => {}), 2500); }
        return json(res, 200, { ok: true });
      }
      if (m[2] === 'challenge') {
        if (isT) return json(res, 403, { error: 'students only' });
        const c = getChallenge(String(b.code || '')); if (!c || c.aid !== st.aid) return json(res, 400, { error: 'bad challenge' });
        if (st.ch) return json(res, 400, { error: 'challenge already running' });
        attachChallenge(st, c.code, c.minutes);
        return json(res, 200, { ok: true });
      }
      const r = roomAct(st, who, b, (type, block, data) => log(st.aid, who, type, block, data));
      return json(res, r.error ? 400 : 200, r);
    }
    if (req.method === 'POST' && (m = p.match(/^\/api\/assignments\/(\w+)\/challenge$/))) {
      const b = await body(req); const a = getA(m[1]); if (!a || a.status !== 'ready') return json(res, 404, { error: 'not found' });
      const c = makeChallenge(m[1], Number(b.minutes), String(b.name || '')); return json(res, 200, { code: c.code, minutes: c.minutes });
    }
    if ((m = p.match(/^\/api\/challenge\/(\w+)$/))) { const lb = leaderboard(m[1]); if (!lb) return json(res, 404, { error: 'no such challenge' }); const a = getA(lb.aid); return json(res, 200, { ...lb, title: a?.topic || '' }); }
    if ((m = p.match(/^\/api\/assignments\/(\w+)\/status$/))) {
      const r = getA(m[1]); if (!r) return json(res, 404, { error: 'not found' });
      if (r.status === 'generating' && Date.now() - Number(r.created_at || 0) > 8 * 60000) { db.prepare("UPDATE assignments SET status='failed', error=? WHERE id=? AND status='generating'").run('We could not build this one right now. Please try again in a minute.', m[1]); return json(res, 200, { status: 'failed', progress: r.progress, error: 'We could not build this one right now. Please try again in a minute.' }); }
      return json(res, 200, { status: r.status, progress: r.progress, error: r.error });
    }
    if ((m = p.match(/^\/api\/assignments\/(\w+)$/)) && req.method === 'GET') {
      const r = getA(m[1]); if (!r || r.status !== 'ready') return json(res, 404, { error: 'not ready' });
      return json(res, 200, studentView(r));
    }
    if ((m = p.match(/^\/api\/sim\/(\w+)\/(\w+)$/))) {
      const s = db.prepare('SELECT html FROM sims WHERE aid=? AND sim_id=?').get(m[1], m[2]);
      if (!s) { res.writeHead(404); return res.end('no sim'); }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:" });
      const lab = `<script>(function(){function f(){document.querySelectorAll('canvas,svg').forEach(function(e){if(e.getAttribute('role')||e.getAttribute('aria-label')||e.closest('button'))return;e.setAttribute('role','img');e.setAttribute('aria-label',(document.title||'Simulation')+': drawing that changes as you move the controls')})}f();addEventListener('load',f);try{new MutationObserver(f).observe(document.documentElement,{childList:true,subtree:true})}catch(x){}})()</script>`;
      const out = wrapSim(s.html);
      return res.end(/<\/body>/i.test(out) ? out.replace(/<\/body>/i, lab + '</body>') : out + lab);
    }
    if (req.method === 'POST' && p === '/api/event') {
      const b = await body(req);
      const r = getA(b.aid); if (!r || !b.student) return json(res, 400, { error: 'bad event' });
      if (!['start', 'block_view', 'sim', 'simerror', 'hint', 'complete', 'remedial_read', 'resource_click', 'adapt'].includes(b.type)) return json(res, 400, { error: 'bad type' });
      log(b.aid, String(b.student).slice(0, 60), b.type, b.block, b.data);
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && p === '/api/answer') {
      const b = await body(req);
      const r = getA(b.aid); if (!r || !b.student) return json(res, 400, { error: 'bad answer' });
      const q = JSON.parse(r.lesson).blocks.find((x) => x.type === 'question' && x.id === b.qid);
      const o = q?.options[b.option]; if (!o) return json(res, 400, { error: 'bad option' });
      log(b.aid, String(b.student).slice(0, 60), 'answer', q.id, { option: b.option, correct: !!o.correct, ms: b.ms, misconception: o.misconception || '' });
      return json(res, 200, o.correct ? { correct: true, explanation: q.explanation } : { correct: false, remedial: o.remedial, resources: getRes(b.aid, q.id) });
    }
    if (req.method === 'POST' && (m = p.match(/^\/api\/assignments\/(\w+)\/student-delete$/))) {
      const b = await body(req); const a = authA(req, m[1], b.key); if (!a) return json(res, 403, { error: 'wrong key' });
      const name = String(b.name || '').slice(0, 60); if (!name) return json(res, 400, { error: 'name needed' });
      const n = db.prepare('DELETE FROM events WHERE aid=? AND student=?').run(m[1], name).changes;
      let rooms = 0;
      for (const x of (flushRooms(), db.prepare('SELECT id, state FROM rooms WHERE aid=?').all(m[1]))) {
        let st; try { st = JSON.parse(x.state); } catch { continue; }
        const ms = Object.keys(st.members || {});
        if (ms.length === 1 && ms[0] === name) rooms += db.prepare('DELETE FROM rooms WHERE id=?').run(x.id).changes;
        else if (ms.includes(name)) dropMember(x.id, name);
      }
      persist.save().catch((e) => console.error('[persist] flush after delete', e.message));
      return json(res, 200, { ok: true, removed: n, rooms });
    }
    if (req.method === 'GET' && (m = p.match(/^\/api\/assignments\/(\w+)\/events$/))) {
      const a = authA(req, m[1], u.searchParams.get('key')); if (!a) return json(res, 403, { error: 'wrong key' });
      const st = u.searchParams.get('student');
      const events = st
        ? db.prepare('SELECT id, student, ts, type, block, data FROM events WHERE aid=? AND student=? ORDER BY id').all(m[1], String(st).slice(0, 60))
        : db.prepare('SELECT id, student, ts, type, block, data FROM events WHERE aid=? ORDER BY id LIMIT 5000').all(m[1]);
      return json(res, 200, { events });
    }
    if (req.method === 'POST' && (m = p.match(/^\/api\/assignments\/(\w+)\/events-delete$/))) {
      const b = await body(req); const a = authA(req, m[1], b.key); if (!a) return json(res, 403, { error: 'wrong key' });
      const ids = (Array.isArray(b.ids) ? b.ids : []).map(Number).filter(Number.isInteger).slice(0, 500); if (!ids.length) return json(res, 400, { error: 'ids needed' });
      let n = 0; for (const id of ids) n += db.prepare('DELETE FROM events WHERE aid=? AND id=?').run(m[1], id).changes;
      persist.save().catch((e) => console.error('[persist] flush after delete', e.message));
      return json(res, 200, { ok: true, removed: n });
    }
    if ((m = p.match(/^\/api\/assignments\/(\w+)\/results$/))) {
      const r = authA(req, m[1], u.searchParams.get('key')); if (!r) return json(res, 403, { error: 'wrong key' });
      const ev = db.prepare('SELECT * FROM events WHERE aid=? ORDER BY id').all(m[1]);
      const sims = db.prepare('SELECT sim_id, model FROM sims WHERE aid=?').all(m[1]);
      const races = [];
      for (const c of db.prepare('SELECT code, minutes, created_at FROM challenges WHERE aid=? ORDER BY created_at DESC').all(m[1])) {
        const lb = leaderboard(c.code);
        if (lb && lb.rows.length) races.push({ kind: 'link', code: c.code, minutes: c.minutes, rows: lb.rows.map((x) => ({ name: x.name, points: x.points, prog: x.prog || 0, total: x.total, seconds: x.seconds, done: x.done })) });
      }
      for (const x of (flushRooms(), db.prepare('SELECT id, state FROM rooms WHERE aid=?').all(m[1]))) {
        let st; try { st = JSON.parse(x.state); } catch { continue; }
        const qz = st.quiz; if (!qz || !qz.players) continue;
        const rows = qz.players.map((n) => { const ans = Object.values((qz.by && qz.by[n]) || {}); return { name: n, points: ans.reduce((t, y) => t + (y.pts || 0), 0), prog: ans.length, total: qz.qs.length, seconds: Math.round(((qz.fin || Date.now()) - qz.t0) / 1000), done: !!qz.fin }; }).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
        races.push({ kind: 'pair', minutes: qz.minutes, rows });
      }
      const out = summarize(JSON.parse(r.lesson), ev);
      const have = new Set();
      for (const x of (flushRooms(), db.prepare('SELECT id, state FROM rooms WHERE aid=?').all(m[1]))) { try { JSON.parse(x.state); have.add(x.id); } catch {} }
      for (const x of out.rooms) x.replay = have.has(x.room);
      return json(res, 200, { ...out, topic: r.topic, level: r.level, sims, races });
    }
    if ((m = p.match(/^\/api\/resources\/(\w+)\/(\w+)$/))) return json(res, 200, getRes(m[1], m[2]));
    if ((m = p.match(/^\/api\/assignments\/(\w+)\/lesson$/))) {
      const r = authA(req, m[1], u.searchParams.get('key')); if (!r) return json(res, 403, { error: 'wrong key' });
      const l = JSON.parse(r.lesson); let d2 = false; l.blocks.forEach((x, k) => { if (!x.id || typeof x.id !== 'string') { x.id = 'b' + (k + 1); d2 = true; } }); if (d2) db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(l), m[1]); return json(res, 200, { title: l.title, level: l.level, concepts: l.concepts, blocks: l.blocks });
    }
    if ((m = p.match(/^\/api\/assignments\/([\w-]+)\/block-add$/)) && req.method === 'POST') {
      const b = await body(req); const a = authA(req, m[1], b.key); if (!a) return json(res, 403, { error: 'wrong key' });
      const ins = String(b.instruction || '').trim().slice(0, 800); if (!ins) return json(res, 400, { error: 'say what the new section should cover' });
      const l = JSON.parse(a.lesson); l.blocks.forEach((x, k) => { if (!x.id || typeof x.id !== 'string') x.id = 'b' + (k + 1); });
      let nb; try { nb = await improveBlock({ type: 'text', heading: 'New section', body: 'Write a short new section for students.' }, ins, null, l); } catch (e) { return (console.error('[block-add]', e.message), json(res, 502, { error: 'Could not write the section right now. Try again.' })); }
      if (!nb || nb.type !== 'text') return json(res, 502, { error: 'Could not write the section right now. Try again.' });
      let n = l.blocks.length + 1; while (l.blocks.some((x) => x.id === 'b' + n)) n++; nb.id = 'b' + n;
      const at = Math.max(0, Math.min(l.blocks.length, l.blocks.findIndex((x) => x.id === b.after) + 1 || l.blocks.length)); l.blocks.splice(at, 0, nb);
      db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(l), m[1]);
      return json(res, 200, { ok: true, id: nb.id });
    }
    if ((m = p.match(/^\/api\/assignments\/([\w-]+)\/block\/([\w-]+)\/(improve|save|delete)$/)) && req.method === 'POST') {
      const b = await body(req); const a = authA(req, m[1], b.key); if (!a) return json(res, 403, { error: 'wrong key' });
      const l = JSON.parse(a.lesson); let dirty = false; l.blocks.forEach((x, k) => { if (!x.id || typeof x.id !== 'string') { x.id = 'b' + (k + 1); dirty = true; } });
      if (dirty) db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(l), m[1]);
      let i = l.blocks.findIndex((x) => x.id === m[2]);
      if (i < 0 && /^b(\d+)$/.test(m[2])) { const k = Number(m[2].slice(1)) - 1; if (l.blocks[k]) i = k; }
      if (i < 0) return json(res, 404, { error: 'That block is gone. Reload the editor and try again.' });
      if (m[3] === 'improve') {
        if (!String(b.instruction || '').trim()) return json(res, 400, { error: 'say what to change' });
        if (l.blocks[i].type === 'sim') return json(res, 400, { error: 'use the simulation route' });
        try { return json(res, 200, { block: await improveBlock(l.blocks[i], String(b.instruction).slice(0, 800), b.pin || null, l) }); } catch (e) { return (console.error('[improve]', e.message), json(res, 502, { error: 'Could not improve this block right now. Try again.' })); }
      }
      if (m[3] === 'delete') {
        if (l.blocks.length <= 3) return json(res, 400, { error: 'keep at least 3 blocks' });
        const rest = l.blocks.filter((_, k) => k !== i);
        if (rest.filter((x) => x.type === 'question').length < 3) return json(res, 400, { error: 'keep at least 3 questions' });
        l.blocks = rest;
      } else {
        const nb = b.block; if (!nb || nb.id !== l.blocks[i].id || nb.type !== l.blocks[i].type) return json(res, 400, { error: 'bad block' });
        l.blocks[i] = nb;
      }
      db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(l), m[1]);
      return json(res, 200, { ok: true });
    }
    if ((m = p.match(/^\/api\/assignments\/(\w+)\/sims$/))) {
      if (!authA(req, m[1], u.searchParams.get('key'))) return json(res, 403, { error: 'wrong key' });
      const out = db.prepare('SELECT sim_id, html, verified, rounds, vnote FROM sims WHERE aid=?').all(m[1]).map((x) => ({
        sim_id: x.sim_id, verified: x.verified, rounds: x.rounds, vnote: x.vnote, title: JSON.parse(getA(m[1]).lesson).blocks.find((b) => b.id === x.sim_id)?.title,
        versions: db.prepare('SELECT v, note, ts, (html = ?) AS published FROM sim_versions WHERE aid=? AND sim_id=? ORDER BY v').all(x.html, m[1], x.sim_id),
      }));
      return json(res, 200, out);
    }
    if ((m = p.match(/^\/api\/simver\/(\w+)\/(\w+)\/(\d+)$/))) {
      if (!authA(req, m[1], u.searchParams.get('key'))) { res.writeHead(403); return res.end('wrong key'); }
      const v = db.prepare('SELECT html FROM sim_versions WHERE aid=? AND sim_id=? AND v=?').get(m[1], m[2], Number(m[3]));
      if (!v) { res.writeHead(404); return res.end('no version'); }
      if (u.searchParams.get('raw')) return json(res, 200, { html: v.html });
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:" });
      return res.end(wrapSim(v.html));
    }
    if ((m = p.match(/^\/api\/assignments\/(\w+)\/sim\/(\w+)\/(edit|save|publish)$/)) && req.method === 'POST') {
      const b = await body(req);
      const a = authA(req, m[1], b.key); if (!a) return json(res, 403, { error: 'wrong key' });
      const cur = db.prepare('SELECT html FROM sims WHERE aid=? AND sim_id=?').get(m[1], m[2]); if (!cur) return json(res, 404, { error: 'no sim' });
      const nextV = () => (db.prepare('SELECT max(v) m FROM sim_versions WHERE aid=? AND sim_id=?').get(m[1], m[2]).m || 0) + 1;
      if (m[3] === 'publish') {
        const v = db.prepare('SELECT html FROM sim_versions WHERE aid=? AND sim_id=? AND v=?').get(m[1], m[2], Number(b.v)); if (!v) return json(res, 404, { error: 'no version' });
        db.prepare('UPDATE sims SET html=? WHERE aid=? AND sim_id=?').run(v.html, m[1], m[2]);
        return json(res, 200, { ok: true });
      }
      let html, note, problems = [];
      if (m[3] === 'save') { html = String(b.html || ''); note = b.note || 'Edited by hand'; if (!/<html|<!doctype/i.test(html)) return json(res, 400, { error: 'not an HTML document' }); }
      else {
        if (!b.instruction?.trim()) return json(res, 400, { error: 'say what to change' });
        const base = db.prepare('SELECT html FROM sim_versions WHERE aid=? AND sim_id=? AND v=?').get(m[1], m[2], Number(b.base_v)) || cur;
        const r = await editSim(base.html, b.instruction.trim(), JSON.parse(a.lesson));
        html = r.html; note = 'Asked: ' + b.instruction.trim().slice(0, 140); problems = r.problems;
      }
      if (m[3] === 'save' && canCheck()) { try { problems = await checkSim(wrapSim(html)); } catch { problems = ['The check could not run right now, so this version was not tested.']; } }
      const v = nextV();
      db.prepare('INSERT INTO sim_versions(aid,sim_id,v,html,note,ts) VALUES(?,?,?,?,?,?)').run(m[1], m[2], v, html, note, Date.now());
      return json(res, 200, { v, problems });
    }
    if ((m = p.match(/^\/api\/assignments\/(\w+)\/resources$/))) {
      if (!authA(req, m[1], u.searchParams.get('key'))) return json(res, 403, { error: 'wrong key' });
      if (req.method === 'POST') {
        const b = await body(req); const cur = db.prepare('SELECT data FROM resources WHERE aid=? AND qid=?').get(m[1], b.qid);
        if (!cur) return json(res, 404, { error: 'no such question' });
        const d = JSON.parse(cur.data);
        if (b.remove) d.items = d.items.filter((x) => x.url !== b.remove);
        if (b.add && /^https?:\/\//.test(b.add.url || '')) d.items.unshift({ kind: 'link', title: String(b.add.title || b.add.url).slice(0, 120), channel: 'Added by teacher', url: b.add.url });
        db.prepare('UPDATE resources SET data=? WHERE aid=? AND qid=?').run(JSON.stringify(d), m[1], b.qid);
        return json(res, 200, { ok: true });
      }
      const lesson = JSON.parse(getA(m[1]).lesson);
      return json(res, 200, lesson.concepts.map((c) => ({ qid: 'c:' + c.id, stem: c.name, concept: c.name, items: getRes(m[1], 'c:' + c.id) })));
    }
    if (p === '/healthz') {
      let dbOk = true; try { db.prepare('SELECT 1').get(); } catch { dbOk = false; }
      res.writeHead(dbOk ? 200 : 503, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ ok: dbOk, warming, uptimeSec: Math.round(process.uptime()), persist: persist.status(), tokens: { ...tokens.stats, enforcing: tokens.enforcing() } }));
    }
    if (p === '/favicon.ico') { res.writeHead(204); return res.end(); }
    const adminOk = () => process.env.IA_ADMIN_TOKEN && req.headers['x-admin'] === process.env.IA_ADMIN_TOKEN;
    if (p === '/api/llm-log') { if (!adminOk()) return json(res, 403, { error: 'no' }); return json(res, 200, llmLog.slice(-50)); }
    if (p === '/api/llm-stats') { if (!adminOk()) return json(res, 403, { error: 'no' }); return json(res, 200, (await gateway()).stats(Number(new URL(req.url, 'http://x').searchParams.get('s') || 3600) * 1000)); }
    // pages
    const pages = { '/': 'landing.html', '/alt': 'alt.html', '/login': 'auth.html', '/signup': 'auth.html', '/dashboard': 'dashboard.html', '/new': 'new.html', '/gallery': 'gallery.html' };
    let file = pages[p] || (p.match(/^\/e\/\w+$/) ? 'e.html' : p.match(/^\/ed\/\w+$/) ? 'ed.html' : p.match(/^\/g\/\w+$/) ? 'g.html' : p.match(/^\/a\/\w+$/) ? 'a.html' : p.match(/^\/t\/\w+$/) ? 't.html' : p.slice(1));
    const fp = normalize(join(PUB, file));
    if (!fp.startsWith(PUB) || !existsSync(fp)) { if (p.length > 1 && p.endsWith('/') && !p.startsWith('/api/')) { res.writeHead(301, { Location: p.replace(/\/+$/, '') + (u.search || '') }); return res.end(); } res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(readFileSync(join(PUB, '404.html'))); }
    res.writeHead(200, { 'Content-Type': MIME[extname(fp)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(readFileSync(fp));
  } catch (e) {
    console.error(e);
    (console.error('[500]', e.message), json(res, 500, { error: 'Something went wrong. Please try again.' }));
  }
});
server.listen(PORT, () => console.log('interactive-assignments on', PORT));
async function boot() {
  let restoreOk = true;
  try { if (await persist.restore()) console.log('[persist] restored snapshot'); } catch (e) { restoreOk = false; persist.block(); console.error(JSON.stringify({ level: 'error', msg: 'persist restore failed, saving disabled so the stored copy is not overwritten', error: e.message })); }
  if (restoreOk) {
    try { const ran = migrate(db); if (ran.length) console.log('[migrate]', JSON.stringify(ran)); } catch (e) { console.error('[migrate]', e.message); }
    persist.start();
    process.on('SIGTERM', () => { try { flushRooms(); } catch {} persist.save().catch((e) => console.error('[persist] shutdown flush', e.message)).finally(() => process.exit(0)); });
  }
  try { const g = pruneGhostMembers(); if (g) console.log('[rooms] pruned ghost members', g); } catch (e) { console.error('[prune]', e.message); }
  if (process.env.IA_SEED) { try { seedDemo(); } catch (e) { console.error('[seed]', e.message); } }
  startHelperWatch(log);
  try { db.prepare("UPDATE jobs SET status='failed', error='The server restarted while this step was running.' WHERE status='running'").run(); } catch (e) { console.error('[boot jobs]', e.message); }
  try { const n = db.prepare("UPDATE assignments SET status='failed', error=? WHERE status='generating'").run('The server restarted while we were building this. Please try again.').changes; if (n) console.log('[boot] marked', n, 'interrupted generation(s) failed'); } catch (e) { console.warn('[boot sweep]', e.message); }
  setInterval(() => { try { purgeSessions(); } catch {} }, 3600000).unref();
  warming = false;
}
boot().catch((e) => { console.error('[boot]', e.message); warming = false; });

