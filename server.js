import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { db, newId } from './lib/db.js';
import { generateLesson, buildSim, wrapSim, editSim } from './lib/generate.js';
import { findResources } from './lib/resources.js';
import { canCheck, checkSim } from './lib/simcheck.js';
import { llmLog } from './lib/llm.js';
import { summarize } from './lib/results.js';
import { signup, login, startSession, cookieFor, clearCookie, userFrom, endSession } from './lib/auth.js';

const PORT = Number(process.env.PORT || 3000);
const PUB = new URL('./public/', import.meta.url).pathname;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };

const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
const body = (req) => new Promise((ok, no) => { let b = ''; req.on('data', (c) => { b += c; if (b.length > 1e6) req.destroy(); }); req.on('end', () => { try { ok(b ? JSON.parse(b) : {}); } catch (e) { no(e); } }); });
const getRes = (aid, qid) => { const r = db.prepare('SELECT data FROM resources WHERE aid=? AND qid=?').get(aid, qid); return r ? JSON.parse(r.data).items : []; };
const authA = (req, id, key) => { const r = getA(id); if (!r) return null; const u = userFrom(req); return (u && r.owner_id === u.id) || (key && r.teacher_key === key) ? r : null; };
const getA = (id) => db.prepare('SELECT * FROM assignments WHERE id=?').get(id);

async function runGeneration(id, input) {
  const setP = (p) => db.prepare('UPDATE assignments SET progress=? WHERE id=?').run(p, id);
  try {
    setP('Writing the lesson and questions');
    const lesson = await generateLesson(input);
    const sims = lesson.blocks.filter((b) => b.type === 'sim');
    let done = 0;
    setP(`Building ${sims.length} simulation${sims.length === 1 ? '' : 's'}`);
    await Promise.all(sims.map(async (b) => {
      const { html, model } = await buildSim(b, lesson);
      db.prepare('INSERT OR REPLACE INTO sims(aid,sim_id,html,model) VALUES(?,?,?,?)').run(id, b.id, html, model);
      db.prepare('INSERT OR REPLACE INTO sim_versions(aid,sim_id,v,html,note,ts) VALUES(?,?,1,?,?,?)').run(id, b.id, html, 'Generated', Date.now());
      setP(`Built ${++done} of ${sims.length} simulations`);
    }));
    setP('Finding resources for each question');
    await Promise.all(lesson.blocks.filter((b) => b.type === 'question').map(async (q) => {
      const r = await findResources(q.concept || q.stem, { title: lesson.title, level: input.level });
      db.prepare('INSERT OR REPLACE INTO resources(aid,qid,data) VALUES(?,?,?)').run(id, q.id, JSON.stringify(r));
    }));
    db.prepare("UPDATE assignments SET status='ready', lesson=?, progress='Ready' WHERE id=?").run(JSON.stringify(lesson), id);
  } catch (e) {
    console.error('[generation failed]', id, e.message);
    db.prepare("UPDATE assignments SET status='failed', error=? WHERE id=?").run(String(e.message).slice(0, 400), id);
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

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://x');
    const p = u.pathname;
    let m;
    if (req.method === 'POST' && (p === '/api/signup' || p === '/api/login')) {
      const b = await body(req);
      try {
        const uid = p === '/api/signup' ? signup(b.email, b.name, b.password) : login(b.email, b.password);
        res.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': cookieFor(startSession(uid), req.headers['x-forwarded-proto'] === 'https') });
        return res.end(JSON.stringify({ ok: true }));
      } catch (e) { return json(res, 400, { error: e.message }); }
    }
    if (req.method === 'POST' && p === '/api/logout') { endSession(req); res.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': clearCookie }); return res.end('{}'); }
    if (p === '/api/me') { const me = userFrom(req); return json(res, me ? 200 : 401, me || { error: 'not logged in' }); }
    if (p === '/api/my/assignments') {
      const me = userFrom(req); if (!me) return json(res, 401, { error: 'not logged in' });
      const rows = db.prepare('SELECT id,topic,level,board,status,created_at,lesson FROM assignments WHERE owner_id=? ORDER BY created_at DESC').all(me.id);
      return json(res, 200, rows.map((r) => {
        const st = db.prepare("SELECT count(DISTINCT student) n, count(DISTINCT CASE WHEN type='complete' THEN student END) c FROM events WHERE aid=?").get(r.id);
        return { id: r.id, title: r.lesson ? JSON.parse(r.lesson).title : r.topic, topic: r.topic, level: r.level, status: r.status, created_at: r.created_at, students: st.n, completed: st.c };
      }));
    }
    if (req.method === 'POST' && p === '/api/assignments') {
      const b = await body(req);
      const me = userFrom(req); if (!me) return json(res, 401, { error: 'Log in to create assignments' });
      if (!b.topic?.trim() || !b.level?.trim()) return json(res, 400, { error: 'topic and level are required' });
      const id = newId(4), key = newId(8);
      db.prepare("INSERT INTO assignments(id,teacher_key,topic,level,board,language,status,created_at,progress,owner_id) VALUES(?,?,?,?,?,?,'generating',?,?,?)")
        .run(id, key, b.topic.trim(), b.level.trim(), (b.board || '').trim(), (b.language || 'English').trim(), Date.now(), 'Starting', me.id);
      runGeneration(id, { topic: b.topic.trim(), level: b.level.trim(), board: b.board, language: b.language || 'English', notes: b.notes });
      return json(res, 200, { id, teacher_key: key });
    }
    if ((m = p.match(/^\/api\/assignments\/(\w+)\/status$/))) {
      const r = getA(m[1]); if (!r) return json(res, 404, { error: 'not found' });
      return json(res, 200, { status: r.status, progress: r.progress, error: r.error });
    }
    if ((m = p.match(/^\/api\/assignments\/(\w+)$/)) && req.method === 'GET') {
      const r = getA(m[1]); if (!r || r.status !== 'ready') return json(res, 404, { error: 'not ready' });
      return json(res, 200, studentView(r));
    }
    if ((m = p.match(/^\/api\/sim\/(\w+)\/(\w+)$/))) {
      const s = db.prepare('SELECT html FROM sims WHERE aid=? AND sim_id=?').get(m[1], m[2]);
      if (!s) { res.writeHead(404); return res.end('no sim'); }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:" });
      return res.end(wrapSim(s.html));
    }
    if (req.method === 'POST' && p === '/api/event') {
      const b = await body(req);
      const r = getA(b.aid); if (!r || !b.student) return json(res, 400, { error: 'bad event' });
      if (!['start', 'block_view', 'sim', 'simerror', 'hint', 'complete', 'remedial_read', 'resource_click'].includes(b.type)) return json(res, 400, { error: 'bad type' });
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
    if ((m = p.match(/^\/api\/assignments\/(\w+)\/results$/))) {
      const r = authA(req, m[1], u.searchParams.get('key')); if (!r) return json(res, 403, { error: 'wrong key' });
      const ev = db.prepare('SELECT * FROM events WHERE aid=? ORDER BY id').all(m[1]);
      const sims = db.prepare('SELECT sim_id, model FROM sims WHERE aid=?').all(m[1]);
      return json(res, 200, { ...summarize(JSON.parse(r.lesson), ev), topic: r.topic, level: r.level, sims });
    }
    if ((m = p.match(/^\/api\/resources\/(\w+)\/(\w+)$/))) return json(res, 200, getRes(m[1], m[2]));
    if ((m = p.match(/^\/api\/assignments\/(\w+)\/sims$/))) {
      if (!authA(req, m[1], u.searchParams.get('key'))) return json(res, 403, { error: 'wrong key' });
      const out = db.prepare('SELECT sim_id, html FROM sims WHERE aid=?').all(m[1]).map((x) => ({
        sim_id: x.sim_id, title: JSON.parse(getA(m[1]).lesson).blocks.find((b) => b.id === x.sim_id)?.title,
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
      if (m[3] === 'save' && canCheck()) problems = await checkSim(wrapSim(html));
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
      return json(res, 200, lesson.blocks.filter((q) => q.type === 'question').map((q) => ({ qid: q.id, stem: q.stem, concept: q.concept, items: getRes(m[1], q.id) })));
    }
    if (p === '/favicon.ico') { res.writeHead(204); return res.end(); }
    if (p === '/api/llm-log') return json(res, 200, llmLog.slice(-50));
    // pages
    const pages = { '/': 'landing.html', '/login': 'auth.html', '/signup': 'auth.html', '/dashboard': 'dashboard.html', '/new': 'new.html' };
    let file = pages[p] || (p.match(/^\/e\/\w+$/) ? 'e.html' : p.match(/^\/a\/\w+$/) ? 'a.html' : p.match(/^\/t\/\w+$/) ? 't.html' : p.slice(1));
    const fp = normalize(join(PUB, file));
    if (!fp.startsWith(PUB) || !existsSync(fp)) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': MIME[extname(fp)] || 'application/octet-stream' });
    res.end(readFileSync(fp));
  } catch (e) {
    console.error(e);
    json(res, 500, { error: String(e.message) });
  }
});
server.listen(PORT, () => console.log('interactive-assignments on', PORT));
