// Which stored questions carry an answer key that the v2 migration moved, and on how many of
// them the move was unsound (an option with more than one number, where one number from the
// explanation cannot say which quantity it means).
//   node tools/audit-keys.mjs [--repair] [--db PATH]
// Dry run by default. Nothing is written unless --repair is passed.
import { db } from '../lib/db.js';

const STAMP = 'Check the working';
const NUM = /-?\d[\d,]*\.?\d*/g;
const numbers = (t) => (String(t || '').match(NUM) || []);

export function movedByFixer(q) {
  if (!q || q.type !== 'question' || !Array.isArray(q.options)) return null;
  const demoted = q.options.filter((o) => o.remedial && o.remedial.title === STAMP);
  if (demoted.length !== 1) return null;
  const keys = q.options.map((o, i) => (o.correct === true ? i : -1)).filter((i) => i >= 0);
  if (keys.length !== 1) return null;
  const nowIdx = keys[0];
  const oldIdx = q.options.indexOf(demoted[0]);
  if (oldIdx === nowIdx) return null;
  const multi = q.options.some((o) => numbers(o.text).length > 1);
  return { oldIdx, nowIdx, multi, from: String(demoted[0].text || ''), to: String(q.options[nowIdx].text || '') };
}

const repair = process.argv.includes('--repair');
const rows = db.prepare('SELECT id, topic, title, lesson FROM assignments WHERE lesson IS NOT NULL').all();
let lessons = 0, touched = 0, multiCount = 0;
const detail = [];
for (const r of rows) {
  let l; try { l = JSON.parse(r.lesson); } catch { continue; }
  const qs = [...(l.blocks || []), ...(l.bank || [])].filter((b) => b && b.type === 'question');
  const hits = [];
  for (const q of qs) {
    const m = movedByFixer(q);
    if (!m) continue;
    hits.push({ qid: q.id, ...m, stem: String(q.stem || '').slice(0, 70) });
  }
  if (!hits.length) continue;
  lessons++;
  touched += hits.length;
  multiCount += hits.filter((h) => h.multi).length;
  detail.push({ id: r.id, topic: r.topic || r.title || '', hits });
  if (repair) {
    for (const q of qs) {
      const m = movedByFixer(q);
      if (!m || !m.multi) continue; // never touch a single-quantity question, never one without the stamp
      q.options[m.nowIdx].correct = false;
      q.options[m.oldIdx].correct = true;
      delete q.options[m.oldIdx].remedial;
    }
    db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(l), r.id);
  }
}

console.log((repair ? 'REPAIRED' : 'DRY RUN') + ' - lessons with a fixer-moved key: ' + lessons + ', questions: ' + touched + ', of those on a multi-quantity option: ' + multiCount);
for (const d of detail) {
  console.log('\n' + d.id + '  ' + d.topic);
  for (const h of d.hits) console.log('  ' + h.qid + (h.multi ? ' [MULTI]' : ' [single]') + '  old: "' + h.from.slice(0, 48) + '"  now: "' + h.to.slice(0, 48) + '"  q: ' + h.stem);
}
