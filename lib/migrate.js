import { fixAnswerKey } from './keyfix.js';

export const SCHEMA_V = 2;

export function migrateLesson(l) {
  if (!l || typeof l !== 'object') return l;
  if ((l.schema_v || 0) < 1) {
    if (!Array.isArray(l.blocks)) l.blocks = [];
    if (!Array.isArray(l.concepts)) l.concepts = [];
    if (!Array.isArray(l.bank)) l.bank = [];
    l.schema_v = 1;
  }
  return l;
}

const MIGRATIONS = [
  { v: 1, up(db) {
    let n = 0;
    for (const r of db.prepare('SELECT id, lesson FROM assignments WHERE lesson IS NOT NULL').all()) {
      let l; try { l = JSON.parse(r.lesson); } catch { continue; }
      if ((l.schema_v || 0) >= 1) continue;
      db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(migrateLesson(l)), r.id); n++;
    }
    return n;
  } },
  { v: 2, up(db) {
    let n = 0;
    for (const r of db.prepare('SELECT id, lesson FROM assignments WHERE lesson IS NOT NULL').all()) {
      let l; try { l = JSON.parse(r.lesson); } catch { continue; }
      let ch = false;
      for (const q of [...(l.blocks || []), ...(l.bank || [])]) { if (q && q.type === 'question') { const fx = fixAnswerKey(q); if (fx && !fx.error) { ch = true; console.log('[migrate] answer key fixed', r.id, q.id, fx.from, '->', fx.to); } } }
      if (ch) { db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(l), r.id); n++; }
    }
    return n;
  } },
];

export function migrate(db) {
  db.exec('CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT)');
  let cur = Number(db.prepare("SELECT v FROM meta WHERE k='schema_v'").get()?.v || 0);
  const ran = [];
  for (const m of MIGRATIONS) {
    if (m.v <= cur) continue;
    const n = m.up(db); cur = m.v; ran.push({ v: m.v, changed: n });
    db.prepare("INSERT OR REPLACE INTO meta(k,v) VALUES('schema_v',?)").run(String(cur));
  }
  return ran;
}
