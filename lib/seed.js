import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { db } from './db.js';
import { randomBytes } from 'node:crypto';
import { signup, hashPw } from './auth.js';

export const DEMO = { id: 'demo0001', key: process.env.DEMO_TEACHER_KEY || 'demo-teacher-key', email: 'teacher@demo.test', password: process.env.DEMO_TEACHER_PASSWORD || randomBytes(18).toString('base64url') };

// The demo is public: the landing page links straight to its teacher view, so no real name may
// survive on it. Every student name on a demo assignment becomes Student N (pairs are one name and
// become one Student N), in the events and in the rooms that hold member names. Idempotent: names
// that are already Student N are left alone, so a second boot does not shuffle them.
export // The demo room is the public front door, and it is shared: one visitor answering a few blocks moves
// the room's cursor forward, and the next visitor used to land behind it and be unable to advance at
// all. Seeding puts the demo rooms back at their first block with no answers, so the link always
// starts at the start. Only the demo assignment's rooms are touched.
function resetDemoRooms(aids) {
  let n = 0;
  for (const aid of aids) {
    for (const row of db.prepare('SELECT id, state FROM rooms WHERE aid=?').all(aid)) {
      let st;
      try { st = JSON.parse(row.state); } catch { continue; }
      if (!st) continue;
      st.idx = 0; st.memberIdx = {}; st.answers = {}; st.skipped = {}; st.revisit = false;
      st.adapt = []; st.mastery = {}; st.challenged = {}; st.retryQ = {}; st.reteachDone = {};
      db.prepare('UPDATE rooms SET state=?, updated_at=? WHERE id=?').run(JSON.stringify(st), Date.now(), row.id);
      n++;
    }
  }
  if (n) console.warn('[seed] demo room(s) reset to the first block:', n);
  return n;
}

function scrubDemoNames(ids) {
  const fake = /^Student \d+$/;
  for (const aid of ids) {
    const names = [...new Set(db.prepare('SELECT DISTINCT student FROM events WHERE aid=?').all(aid).map((r) => r.student))];
    const real = names.filter((n) => n && !fake.test(n));
    if (!real.length) continue;
    const map = new Map();
    let n = names.filter((x) => x && fake.test(x)).length;
    real.sort().forEach((name) => map.set(name, 'Student ' + (++n)));
    const upd = db.prepare('UPDATE events SET student=? WHERE aid=? AND student=?');
    for (const [from, to] of map) upd.run(to, aid, from);
    for (const r of db.prepare('SELECT id, state FROM rooms WHERE aid=?').all(aid)) {
      let st; try { st = JSON.parse(r.state); } catch { continue; }
      if (!st || !st.members) continue;
      const next = {};
      for (const [k, v] of Object.entries(st.members)) next[map.get(k) || k] = v;
      st.members = next;
      db.prepare('UPDATE rooms SET state=? WHERE id=?').run(JSON.stringify(st), r.id);
    }
  }
}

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
    scrubDemoNames([DEMO.id, ...(more || []).map((m) => m.id)]);
    resetDemoRooms([DEMO.id, ...(more || []).map((m) => m.id)]);
    return DEMO;
  }
  db.prepare("INSERT INTO assignments(id,teacher_key,topic,level,board,language,status,title,lesson,created_at,progress,owner_id) VALUES(?,?,?,?,?,?,'ready',?,?,?,'Ready',?)")
    .run(DEMO.id, DEMO.key, a.topic, a.level, a.board, a.language, a.title, a.lesson, Date.now(), u.id);
  for (const s of sims) db.prepare('INSERT OR REPLACE INTO sims(aid,sim_id,html,model) VALUES(?,?,?,?)').run(DEMO.id, s.sim_id, s.html, s.model);
  for (const r of res) db.prepare('INSERT OR REPLACE INTO resources(aid,qid,data) VALUES(?,?,?)').run(DEMO.id, r.qid, r.data);
  const off = Date.now() - 3600e3 - Math.min(...ev.map((e) => e.ts));
  for (const e of ev) db.prepare('INSERT INTO events(aid,student,ts,type,block,data) VALUES(?,?,?,?,?,?)').run(DEMO.id, e.student, e.ts + off, e.type, e.block, e.data);
  db.prepare("INSERT OR REPLACE INTO meta(k,v) VALUES('fixture',?)").run(ver);
  scrubDemoNames([DEMO.id, ...(more || []).map((m) => m.id)]);
  resetDemoRooms([DEMO.id, ...(more || []).map((m) => m.id)]);
  return DEMO;
}
