// Wrong-then-taught harness. The student is expected to miss the first time; the product is judged
// on the path after the miss. This drives the app's real decision code (lib/room.js act), captures
// exactly what the student is then shown, and asks whether that path lets them do the same item
// type and one harder item of the same concept.
//
// What it captures, all from the app's own state, never a mock: the option's remedial text, the
// reteach card (title, body, short lines, resources, viz), what was inserted into the student's
// sequence next, and the adapt log the teacher sees.
//
// What it judges: only the outcome after the path. Scoring is exact match on a multiple-choice
// option, which is objective. Whether the reteach is well written is not scored here and is
// reported as such rather than given a number.
import { readFileSync } from 'node:fs';

process.env.IA_DB = process.env.IA_DB || '/tmp/wtt-' + Date.now() + '.sqlite';
const { db, newId } = await import('../lib/db.js');
const room = await import('../lib/room.js');
const { chat } = await import('../lib/llm.js');
const { heldOut } = await import('./cold-student.mjs');

const ask = async (system, user, models = ['openai/gpt-oss-20b', 'openai/gpt-oss-120b']) => {
  const { text } = await chat([{ role: 'system', content: system }, { role: 'user', content: user }], { max_tokens: 400, temperature: 0.2, models });
  const m = String(text).match(/\{[\s\S]*\}/);
  let j = {}; try { j = m ? JSON.parse(m[0]) : {}; } catch {}
  return j;
};

const seed = (lesson) => {
  const aid = newId(8);
  const cols = db.prepare('PRAGMA table_info(assignments)').all().map((c) => c.name);
  const row = { id: aid, teacher_key: 'k', topic: String(lesson.topic || lesson.title || ''), level: String(lesson.level || ''), board: '', language: String(lesson.language || 'English'), status: 'ready', error: null, lesson: JSON.stringify(lesson), created_at: Date.now(), title: String(lesson.title || ''), archived: 0 };
  const use = Object.keys(row).filter((k) => cols.includes(k));
  db.prepare('INSERT INTO assignments(' + use.join(',') + ') VALUES(' + use.map(() => '?').join(',') + ')').run(...use.map((k) => row[k]));
  return aid;
};

// The app's answer path, driven the way a student drives it: one wrong pick on a real
// misconception, then a second wrong pick, which is where the reteach card goes in.
export function drivePath(lesson, log = () => {}) {
  const aid = seed(lesson);
  const st = room.createRoom(aid, null);
  room.join(st, 'Student A');
  const byId = new Map((lesson.blocks || []).map((b) => [b.bid || b.id, b]));
  const first = (st.seq || []).map((id) => byId.get(id)).find((b) => b && b.type === 'question');
  if (!first) return { error: 'no question in this lesson' };
  const qid = first.bid || first.id;
  const wrongs = (first.options || []).map((o, i) => ({ o, i })).filter((x) => !x.o.correct);
  const real = wrongs.filter((x) => String(x.o.misconception || '').trim());
  const picks = (real.length ? real : wrongs).slice(0, 2);
  if (!picks.length) return { error: 'no wrong option to pick' };
  const logFn = () => {};
  const seqBefore = [...st.seq];
  const r1 = room.act(st, 'Student A', { type: 'answer', qid, option: picks[0].i }, logFn);
  const afterFirst = { seq: [...st.seq], adapt: JSON.parse(JSON.stringify(st.adapt || [])), rt: JSON.parse(JSON.stringify(st.rt || {})) };
  let r2 = null;
  if (picks[1]) r2 = room.act(st, 'Student A', { type: 'answer', qid, option: picks[1].i }, logFn);
  const afterSecond = { seq: [...st.seq], adapt: JSON.parse(JSON.stringify(st.adapt || [])), rt: JSON.parse(JSON.stringify(st.rt || {})) };
  const newBlocks = st.seq.filter((id) => !seqBefore.includes(id)).map((id) => {
    const b = byId.get(id) || null;
    return b ? { id, type: b.type, stem: b.stem || b.title || '', difficulty: b.difficulty || null } : { id, type: id.startsWith('rt:') ? 'reteach' : 'unknown', stem: '' };
  });
  const cards = Object.values(afterSecond.rt || {});
  log('first wrong pick: ' + JSON.stringify(picks[0].o.misconception || picks[0].o.text));
  log('blocks inserted: ' + newBlocks.map((b) => b.type + ':' + b.stem.slice(0, 40)).join(' | '));
  return {
    qid, question: first.stem, concept: first.concept,
    picked: picks.map((p) => ({ text: p.o.text, misconception: p.o.misconception || '' })),
    remedial: picks[0].o.remedial || null,
    firstActError: r1 && r1.error ? r1.error : null,
    secondActError: r2 && r2.error ? r2.error : null,
    inserted: newBlocks,
    reteach: cards.map((c) => ({ title: c.title, body: c.body, short: c.short || '', resources: c.resources || [], viz: c.viz ? (c.viz.title || c.viz.kind) : null })),
    adapt: (st.adapt || []).map((a) => a.note),
    st,
  };
}

// After the path: can the student now do the same item type, and one harder item of the same
// concept? The model sees only the reteach card, which is what the student sees.
export async function judgePath(lesson, path, log = () => {}, opts = {}) {
  if (path.error) return { error: path.error };
  const conceptName = ((lesson.concepts || []).find((c) => c.id === path.concept) || {}).name || '';
  const shipped = (path.reteach[0] && [path.reteach[0].title, path.reteach[0].body].filter(Boolean).join('\n\n')) || (path.remedial && [path.remedial.title, path.remedial.body].filter(Boolean).join('\n\n')) || '';
  const block = (lesson.blocks || []).find((b) => (b.bid || b.id) === path.qid) || {};
  const conceptBody = ((lesson.concepts || []).find((c) => c.id === path.concept) || {}).reteach;
  const plain = [path.picked && path.picked[0] ? 'Your answer went with: ' + path.picked[0].text : '', (conceptBody && conceptBody.body) || '', block.explanation ? 'Why it works: ' + block.explanation : ''].filter(Boolean).join('\n\n');
  const card = (opts.card === 'plain' ? plain : shipped);
  if (!card) return { concept: path.concept, verdict: 'fail', reason: 'the app showed no reteach text after two wrong tries', same: null, harder: null };
  const held = opts.held || await heldOut(lesson, 12);
  // Baseline: the same items with no lesson and no card at all. Anything the model answers cold is
  // not evidence that the path taught it, so it is dropped before scoring. Without this a pass on a
  // familiar topic means "the model already knew", which is not the question.
  // The baseline is measured once and reused: run twice it flips items (temperature 0.2), and two
  // cards then get scored on different item sets, which is not a comparison.
  const coldOk = [];
  for (const q of (opts.coldOk ? [] : held)) {
    const j = await ask('You are a student answering an exam question on your own. Use only what you already know. Answer in JSON {"answer": <option number>}.', 'QUESTION: ' + q.stem + '\n' + q.options.map((o, i) => i + ') ' + o.text).join('\n'));
    const pick = Number.isInteger(Number(j.answer)) ? Number(j.answer) : null;
    q.coldOk = pick === q.correct;
    if (q.coldOk) coldOk.push(q.stem);
  }
  const usable = opts.usable || held.filter((q) => !q.coldOk);
  log('baseline: answered cold ' + (opts.coldOk ? opts.coldOk.length : coldOk.length) + ' of ' + held.length + ', so ' + usable.length + ' item(s) can measure teaching');
  if (!usable.length) return { concept: conceptName || path.concept, verdict: 'unmeasured', reason: 'the model answered all ' + held.length + ' held-out items with no lesson at all, so this set cannot show whether the path taught anything', baseline: { cold: coldOk.length, of: held.length }, same: null, harder: null };
  const tagged = usable.filter((q) => conceptName && String(q.concept || '').toLowerCase().includes(String(conceptName).toLowerCase().slice(0, 6)));
  const harder = (tagged.length ? tagged : usable).slice(0, 2);
  const askOne = async (q) => {
    const j = await ask('You are a student who has just been shown this explanation after getting a question wrong. Use only it and your own reasoning. Answer in JSON {"answer": <option number>, "why": "<one sentence>"}.', 'Explanation you were given:\n' + card + '\n\nQUESTION: ' + q.stem + '\n' + q.options.map((o, i) => i + ') ' + o.text).join('\n'));
    return { pick: Number.isInteger(Number(j.answer)) ? Number(j.answer) : null, why: String(j.why || '').slice(0, 160) };
  };
  const sameQ = { stem: path.question, options: [] };
  const firstBlock = (lesson.blocks || []).find((b) => (b.bid || b.id) === path.qid);
  if (firstBlock) { sameQ.options = (firstBlock.options || []).map((o) => ({ text: o.text })); sameQ.correct = (firstBlock.options || []).findIndex((o) => o.correct === true); }
  const same = sameQ.options.length ? await askOne(sameQ) : null;
  const sameOk = same ? same.pick === sameQ.correct : null;
  const results = [];
  for (const q of harder) { const a = await askOne(q); results.push({ stem: q.stem, picked: a.pick, key: q.correct, ok: a.pick === q.correct, why: a.why }); }
  const harderOk = results.length ? results.filter((r) => r.ok).length : 0;
  log('same item: ' + (sameOk === null ? 'not asked' : sameOk ? 'right' : 'wrong') + ' | harder: ' + harderOk + '/' + results.length);
  return {
    concept: conceptName || path.concept, card, same: sameOk, harder: { ok: harderOk, of: results.length }, results,
    verdict: sameOk && harderOk > 0 ? 'pass' : 'fail',
    reason: sameOk && harderOk > 0 ? '' : (!sameOk ? 'the student still cannot do the same item after the path' : 'the student cannot do a harder item of the same concept after the path'),
    inserted: path.inserted, adapt: path.adapt,
  };
}

if (process.argv[1] && process.argv[1].endsWith('wrong-then-taught.mjs')) {
  const f = process.argv[2];
  if (!f) { console.log('usage: node tools/wrong-then-taught.mjs <lesson.json>'); process.exit(2); }
  const j = JSON.parse(readFileSync(f, 'utf8'));
  const lesson = j.lesson || j;
  const path = drivePath(lesson, (s) => console.log(s));
  if (path.error) { console.log('ERROR ' + path.error); process.exit(1); }
  delete path.st;
  console.log(JSON.stringify({ qid: path.qid, concept: path.concept, picked: path.picked, inserted: path.inserted, reteach: path.reteach, adapt: path.adapt }, null, 1));
  const verdict = await judgePath(lesson, path, (s) => console.log(s));
  console.log(JSON.stringify(verdict, null, 1));
  process.exit(0);
}
