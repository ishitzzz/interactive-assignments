import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { db } from './db.js';
import { randomBytes } from 'node:crypto';
import { signup, hashPw } from './auth.js';

export const DEMO = { id: 'demo0001', key: process.env.DEMO_TEACHER_KEY || 'demo-teacher-key', email: 'teacher@demo.test', password: process.env.DEMO_TEACHER_PASSWORD || randomBytes(18).toString('base64url') };

export function seedDemo() {
  const f = new URL('../data/fixture.json', import.meta.url).pathname;
  if (!existsSync(f)) return null;
  const raw = readFileSync(f, 'utf8');
  const { a, sims, res, ev, more } = JSON.parse(raw);
  const ver = createHash('sha1').update(raw).digest('hex');
  const cur = db.prepare("SELECT v FROM meta WHERE k='fixture'").get();
  let u = db.prepare('SELECT id FROM users WHERE email=?').get(DEMO.email);
  if (!u) u = { id: signup(DEMO.email, 'Demo Teacher', DEMO.password) };
  else db.prepare('UPDATE users SET pw=? WHERE id=?').run(hashPw(DEMO.password), u.id);
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);
  for (const id of [DEMO.id, ...(more || []).map((m) => m.id)]) db.prepare('UPDATE assignments SET teacher_key=? WHERE id=?').run(DEMO.key, id);
  for (const m of more || []) {
    if (db.prepare('SELECT 1 FROM assignments WHERE id=?').get(m.id)) {
      if (cur?.v !== ver) db.prepare('UPDATE assignments SET lesson=?, title=? WHERE id=?').run(m.lesson, m.title, m.id);
      continue;
    }
    db.prepare("INSERT INTO assignments(id,teacher_key,topic,level,board,language,status,title,lesson,created_at,progress,owner_id) VALUES(?,?,?,?,?,?,'ready',?,?,?,'Ready',?)")
      .run(m.id, DEMO.key, m.topic, m.level, m.board, m.language, m.title, m.lesson, Date.now(), u.id);
  }
  if (db.prepare('SELECT 1 FROM assignments WHERE id=?').get(DEMO.id)) {
    if (cur?.v !== ver) {
      db.prepare('UPDATE assignments SET lesson=?, title=? WHERE id=?').run(a.lesson, a.title, DEMO.id);
      // No exemption: a seeded sim is stored like any other and served only once a browser check has
      // passed it. The fixtures are ours, so they are fixed to pass rather than excused.
      for (const s of sims) db.prepare('INSERT OR REPLACE INTO sims(aid,sim_id,html,model) VALUES(?,?,?,?)').run(DEMO.id, s.sim_id, s.html, s.model);
      db.prepare("INSERT OR REPLACE INTO meta(k,v) VALUES('fixture',?)").run(ver);
    }
    return DEMO;
  }
  db.prepare("INSERT INTO assignments(id,teacher_key,topic,level,board,language,status,title,lesson,created_at,progress,owner_id) VALUES(?,?,?,?,?,?,'ready',?,?,?,'Ready',?)")
    .run(DEMO.id, DEMO.key, a.topic, a.level, a.board, a.language, a.title, a.lesson, Date.now(), u.id);
  for (const s of sims) db.prepare('INSERT OR REPLACE INTO sims(aid,sim_id,html,model) VALUES(?,?,?,?)').run(DEMO.id, s.sim_id, s.html, s.model);
  for (const r of res) db.prepare('INSERT OR REPLACE INTO resources(aid,qid,data) VALUES(?,?,?)').run(DEMO.id, r.qid, r.data);
  const off = Date.now() - 3600e3 - Math.min(...ev.map((e) => e.ts));
  for (const e of ev) db.prepare('INSERT INTO events(aid,student,ts,type,block,data) VALUES(?,?,?,?,?,?)').run(DEMO.id, e.student, e.ts + off, e.type, e.block, e.data);
  db.prepare("INSERT OR REPLACE INTO meta(k,v) VALUES('fixture',?)").run(ver);
  return DEMO;
}
