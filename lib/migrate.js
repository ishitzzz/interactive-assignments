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

// Boot-time, read-only: how many stored questions carry a key the v2 fixer moved, and on how many
// of those the move was unsound. Logged, never repaired here: repairing live keys is a decision,
// not a side effect of starting the server.
export function auditMovedKeys(db, opts) {
  const STAMP = 'Check the working';
  const NUM = /-?\d[\d,]*\.?\d*/g;
  const nums = (t) => (String(t || '').match(NUM) || []).length;
  let lessons = 0, qs = 0, multi = 0;
  for (const r of db.prepare('SELECT id, lesson FROM assignments WHERE lesson IS NOT NULL').all()) {
    let l; try { l = JSON.parse(r.lesson); } catch { continue; }
    let hit = 0;
    for (const q of [...(l.blocks || []), ...(l.bank || [])]) {
      if (!q || q.type !== 'question' || !Array.isArray(q.options)) continue;
      const demoted = q.options.filter((o) => o.remedial && o.remedial.title === STAMP);
      const keys = q.options.map((o, i) => (o.correct === true ? i : -1)).filter((i) => i >= 0);
      if (demoted.length !== 1 || keys.length !== 1) continue;
      if (q.options.indexOf(demoted[0]) === keys[0]) continue;
      hit++;
      const isMulti = q.options.some((o) => nums(o.text) > 1);
      if (isMulti) multi++;
      if (!(opts && opts.quiet)) {
        // The review list: enough to recognise the question and see what the fixer did, without
        // dumping a whole lesson into the log.
        const cut = (t) => String(t || '').replace(/\s+/g, ' ').slice(0, 70);
        console.log('[keys] moved ' + r.id + ' ' + q.id + ' key ' + q.options.indexOf(demoted[0]) + ' -> ' + keys[0]
          + (isMulti ? ' [multi]' : ' [single]')
          + ' from "' + cut(demoted[0].text) + '" to "' + cut(q.options[keys[0]].text) + '"'
          + ' stem "' + cut(q.stem) + '"');
      }
    }
    if (hit) { lessons++; qs += hit; }
  }
  if (lessons && !(opts && opts.quiet)) console.log('[keys] stored lessons with a key moved by the v2 fixer: ' + lessons + ', questions: ' + qs + ', on a multi-quantity option: ' + multi);
  return { lessons, questions: qs, multi };
}

// Reverses exactly the moves the v2 fixer made, and only those: a question where the option the
// fixer demoted (stamped "Check the working") is not the option currently marked correct, on a
// multi-quantity option. A teacher's own key switch leaves a different stamp, so it is never touched.
export function repairMovedKeys(db) {
  const STAMP = 'Check the working';
  const NUM = /-?\d[\d,]*\.?\d*/g;
  const nums = (t) => (String(t || '').match(NUM) || []).length;
  let lessons = 0, fixed = 0, skipped = 0;
  for (const r of db.prepare('SELECT id, lesson FROM assignments WHERE lesson IS NOT NULL').all()) {
    let l; try { l = JSON.parse(r.lesson); } catch { continue; }
    let ch = 0;
    for (const q of [...(l.blocks || []), ...(l.bank || [])]) {
      if (!q || q.type !== 'question' || !Array.isArray(q.options)) continue;
      const demoted = q.options.filter((o) => o.remedial && o.remedial.title === STAMP);
      const keys = q.options.map((o, i) => (o.correct === true ? i : -1)).filter((i) => i >= 0);
      if (demoted.length !== 1 || keys.length !== 1) continue;
      const oldIdx = q.options.indexOf(demoted[0]);
      if (oldIdx === keys[0]) continue;
      if (!q.options.some((o) => nums(o.text) > 1)) { skipped++; continue; }
      q.options[keys[0]].correct = false;
      q.options[oldIdx].correct = true;
      delete q.options[oldIdx].remedial;
      ch++; fixed++;
      console.log('[keys] repaired ' + r.id + ' ' + q.id + ': key ' + keys[0] + ' -> ' + oldIdx);
    }
    if (ch) { db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(l), r.id); lessons++; }
  }
  return { lessons, fixed, skipped };
}

// Targeted corrections, from a reviewed list rather than a heuristic. Each entry names the lesson,
// the question, the option text the key is on now and the option text it belongs on. It refuses
// anything it cannot match exactly, so a stale or mistyped entry changes nothing.
export function applyKeyFixes(db, fixes) {
  const out = { applied: [], skipped: [] };
  for (const f of fixes || []) {
    const row = db.prepare('SELECT id, lesson FROM assignments WHERE id=?').get(String(f.aid || ''));
    if (!row) { out.skipped.push({ ...f, why: 'no such lesson' }); continue; }
    let l; try { l = JSON.parse(row.lesson); } catch { out.skipped.push({ ...f, why: 'lesson is not json' }); continue; }
    const q = [...(l.blocks || []), ...(l.bank || [])].find((x) => x && x.type === 'question' && x.id === f.qid);
    if (!q) { out.skipped.push({ ...f, why: 'no such question' }); continue; }
    const keys = q.options.map((o, i) => (o.correct === true ? i : -1)).filter((i) => i >= 0);
    if (keys.length !== 1) { out.skipped.push({ ...f, why: 'question does not have exactly one key' }); continue; }
    const cur = keys[0];
    const want = q.options.findIndex((o) => String(o.text || '').trim() === String(f.to || '').trim());
    if (want < 0) { out.skipped.push({ ...f, why: 'the option to move the key to is not there' }); continue; }
    if (String(q.options[cur].text || '').trim() === String(f.to || '').trim()) { out.skipped.push({ ...f, why: 'already correct' }); continue; }
    if (f.from && String(q.options[cur].text || '').trim() !== String(f.from).trim()) { out.skipped.push({ ...f, why: 'the key is not where the list said it was: ' + String(q.options[cur].text).slice(0, 40) }); continue; }
    q.options[cur].correct = false;
    q.options[want].correct = true;
    if (q.options[cur].remedial && q.options[cur].remedial.title === 'Check the working') delete q.options[cur].remedial;
    db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(l), row.id);
    out.applied.push({ aid: row.id, qid: q.id, from: String(q.options[cur].text || '').slice(0, 40), to: String(q.options[want].text || '').slice(0, 40) });
    console.log('[keys] fix applied ' + row.id + ' ' + q.id + ': key ' + cur + ' -> ' + want);
  }
  for (const s of out.skipped) console.log('[keys] fix skipped ' + s.aid + ' ' + s.qid + ': ' + s.why);
  return out;
}

export function migrate(db) {
  db.exec('CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT)');
  let cur = Number(db.prepare("SELECT v FROM meta WHERE k='schema_v'").get()?.v || 0);
  const ran = [];
  for (const m of MIGRATIONS) {
    if (m.v <= cur) continue;
    const n = m.up(db); cur = m.v; ran.push({ v: m.v, changed: n });
    db.prepare("INSERT OR REPLACE INTO meta(k,v) VALUES('schema_v',?)").run(String(cur));
  }
  try { auditMovedKeys(db); } catch (e) { console.log('[keys] audit failed: ' + e.message); }
  return ran;
}
