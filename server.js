import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { db, newId } from './lib/db.js';
import { generateLesson, buildSim, wrapSim } from './lib/generate.js';
import { llmLog } from './lib/llm.js';
import { summarize } from './lib/results.js';

const PORT = Number(process.env.PORT || 3000);
const PUB = new URL('./public/', import.meta.url).pathname;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };

const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
const body = (req) => new Promise((ok, no) => { let b = ''; req.on('data', (c) => { b += c; if (b.length > 1e6) req.destroy(); }); req.on('end', () => { try { ok(b ? JSON.parse(b) : {}); } catch (e) { no(e); } }); });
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
      db.prepare('INSERT OR REPLACE INTO sims(aid,sim_id,html,model) VALUES(?,?,?,?)').run(id, b.id, wrapSim(html), model);
      setP(`Built ${++done} of ${sims.length} simulations`);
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
    if (req.method === 'POST' && p === '/api/assignments') {
      const b = await body(req);
      if (!b.topic?.trim() || !b.level?.trim()) return json(res, 400, { error: 'topic and level are required' });
      const id = newId(4), key = newId(8);
      db.prepare("INSERT INTO assignments(id,teacher_key,topic,level,board,language,status,created_at,progress) VALUES(?,?,?,?,?,?,'generating',?,?)")
        .run(id, key, b.topic.trim(), b.level.trim(), (b.board || '').trim(), (b.language || 'English').trim(), Date.now(), 'Starting');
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
      return res.end(s.html);
    }
    if (req.method === 'POST' && p === '/api/event') {
      const b = await body(req);
      const r = getA(b.aid); if (!r || !b.student) return json(res, 400, { error: 'bad event' });
      if (!['start', 'block_view', 'sim', 'simerror', 'hint', 'complete', 'remedial_read'].includes(b.type)) return json(res, 400, { error: 'bad type' });
      log(b.aid, String(b.student).slice(0, 60), b.type, b.block, b.data);
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && p === '/api/answer') {
      const b = await body(req);
      const r = getA(b.aid); if (!r || !b.student) return json(res, 400, { error: 'bad answer' });
      const q = JSON.parse(r.lesson).blocks.find((x) => x.type === 'question' && x.id === b.qid);
      const o = q?.options[b.option]; if (!o) return json(res, 400, { error: 'bad option' });
      log(b.aid, String(b.student).slice(0, 60), 'answer', q.id, { option: b.option, correct: !!o.correct, ms: b.ms, misconception: o.misconception || '' });
      return json(res, 200, o.correct ? { correct: true, explanation: q.explanation } : { correct: false, remedial: o.remedial });
    }
    if ((m = p.match(/^\/api\/assignments\/(\w+)\/results$/))) {
      const r = getA(m[1]); if (!r || r.teacher_key !== u.searchParams.get('key')) return json(res, 403, { error: 'wrong key' });
      const ev = db.prepare('SELECT * FROM events WHERE aid=? ORDER BY id').all(m[1]);
      const sims = db.prepare('SELECT sim_id, model FROM sims WHERE aid=?').all(m[1]);
      return json(res, 200, { ...summarize(JSON.parse(r.lesson), ev), topic: r.topic, level: r.level, sims });
    }
    if (p === '/favicon.ico') { res.writeHead(204); return res.end(); }
    if (p === '/api/llm-log') return json(res, 200, llmLog.slice(-50));
    // pages
    const pages = { '/': 'index.html' };
    let file = pages[p] || (p.match(/^\/a\/\w+$/) ? 'a.html' : p.match(/^\/t\/\w+$/) ? 't.html' : p.slice(1));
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
