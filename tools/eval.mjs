import { DatabaseSync } from 'node:sqlite';
import { checkLesson, checkBank } from '../golden/checks.mjs';

const path = process.argv[2] || process.env.IA_DB || 'data/ia.sqlite';
const db = new DatabaseSync(path, { readOnly: true });
const rows = db.prepare("SELECT id, lesson FROM assignments WHERE lesson IS NOT NULL AND status='ready'").all();
const sims = db.prepare('SELECT aid, verified FROM sims').all();
const simBy = {}; for (const s of sims) (simBy[s.aid] ||= []).push(s.verified);
const groups = {};
for (const r of rows) {
  let l; try { l = JSON.parse(r.lesson); } catch { continue; }
  const k = `${l.model || 'unknown'} | ${l.pv?.lesson || 'no-pv'}`;
  const g = (groups[k] ||= { lessons: 0, lessonOk: 0, bankOk: 0, bankN: 0, q: 0, agree: 0, disputed: 0, approved: 0, simN: 0, simVerified: 0, simFailed: 0 });
  g.lessons++; if (!checkLesson(l).length) g.lessonOk++;
  g.bankN++; if (!checkBank(l.bank || []).length) g.bankOk++;
  for (const q of [...l.blocks.filter((b) => b.type === 'question'), ...(l.bank || [])]) {
    g.q++; if (q.keycheck === 'agree') g.agree++; else if (q.keycheck === 'disputed') g.disputed++; else if (q.keycheck === 'approved') g.approved++;
  }
  for (const v of simBy[r.id] || []) { g.simN++; if (v === 1) g.simVerified++; else if (v === 0) g.simFailed++; }
}
const pct = (a, b) => (b ? Math.round((100 * a) / b) + '%' : 'n/a');
const out = Object.entries(groups).map(([k, g]) => ({ model_and_prompt: k, lessons: g.lessons, lesson_checks_pass: pct(g.lessonOk, g.lessons), bank_checks_pass: pct(g.bankOk, g.bankN), questions: g.q, key_agree: pct(g.agree, g.q), key_disputed: pct(g.disputed, g.q), key_teacher_approved: g.approved, sims: g.simN, sim_check_pass: pct(g.simVerified, g.simN) }));
console.table(out);
if (process.argv.includes('--json')) console.log(JSON.stringify(out));
