import { db, newId } from './db.js';
import { generateViz, editSim, fitsLanguage, lessonLanguage, buildSpecSim, wrapSim, specShape } from './generate.js';
import { fixSummaryLanguage } from './lang.js';
import { withInlineSvg } from './diagram.js';
import { containment } from './dedupe.js';
import { t, stringsFor, phrasesFor, lessonLang } from './lang.js';
import { ladderText } from './ladder.js';
import { markAnswer } from './concept-state.js';
import { chat as llmChat, FAST } from './llm.js';
import { groupView, canEnter, presentCount } from './collab.js';
import { simIsUnavailable } from './simstate.js';
import { checkSim } from './simcheck.js';
import { simHash } from './simverdict.js';

db.exec(`CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY, aid TEXT NOT NULL, state TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);`);

db.exec(`CREATE TABLE IF NOT EXISTS challenges(code TEXT PRIMARY KEY, aid TEXT NOT NULL, minutes INTEGER NOT NULL, creator TEXT, created_at INTEGER NOT NULL);`);
export function attachChallenge(st, code, minutes) { st.ch = { code, minutes, t0: Date.now() }; save(st); broadcast(st); }
export function makeChallenge(aid, minutes, creator) { const code = newId(3); db.prepare('INSERT INTO challenges(code,aid,minutes,creator,created_at) VALUES(?,?,?,?,?)').run(code, aid, Math.max(2, Math.min(60, Math.round(minutes) || 10)), String(creator || '').slice(0, 40), Date.now()); return getChallenge(code); }
export const getChallenge = (code) => db.prepare('SELECT * FROM challenges WHERE code=?').get(code);
function scoreOf(st, l) {
  const bm = new Map(l.blocks.map((b) => [b.bid, b])); let pts = 0, right = 0, total = 0, prog = 0;
  for (const [qid, A] of Object.entries(st.answers || {})) { if (!bm.has(qid) || bm.get(qid).type !== 'question') continue; prog++; if (A.correct) { right++; pts += A.tries.length === 1 ? 100 : 40; } }
  total = l.blocks.filter((b) => b.type === 'question').length;
  for (const sc of Object.values(st.viz_done || {})) pts += Math.round(sc * 60);
  const t0 = st.ch?.t0 || st.t0; const lim = (st.ch?.minutes || 10) * 60000; const end = st.finAt || Math.min(Date.now(), t0 + lim); const el = Math.max(0, end - t0);
  if (st.finAt) pts += Math.round(Math.max(0, (lim - el) / lim) * 100);
  return { points: pts, right, prog, total, seconds: Math.round(el / 1000), done: !!st.finAt };
}
export function leaderboard(code) {
  flushRooms();
  const c = getChallenge(code); if (!c) return null; const l = lessonOf(c.aid);
  const rows = db.prepare('SELECT state FROM rooms WHERE aid=?').all(c.aid).map((x) => JSON.parse(x.state)).filter((s) => s.ch?.code === code).map((s) => ({ name: Object.keys(s.members)[0] || '?', over: Date.now() > (s.ch.t0 || s.t0) + c.minutes * 60000, ...scoreOf(s, l) }));
  rows.sort((a, b) => b.points - a.points || a.seconds - b.seconds);
  return { code, aid: c.aid, minutes: c.minutes, creator: c.creator, rows };
}
const cache = new Map();
const subs = new Map();
const online = new Map();

const lessonCache = new Map();
export const lessonOf = (aid) => {
  const r = db.prepare('SELECT lesson FROM assignments WHERE id=?').get(aid);
  if (!r?.lesson) return null;
  const hit = lessonCache.get(aid);
  if (hit && hit.raw === r.lesson) return hit.l;
  const l = JSON.parse(r.lesson);
  l.blocks.forEach((b, i) => { b.bid = b.id || 'x' + i; });
  (l.bank || []).forEach((b) => { b.bid = 'bank:' + b.id; });
  // The room state is the view a student actually reads, so the picture markup is filled here too:
  // a block that only knew its file path rendered as a broken image after the disk went away.
  l.blocks = l.blocks.map(withInlineSvg);
  if (Array.isArray(l.bank)) l.bank = l.bank.map(withInlineSvg);
  if (process.env.IA_FREEZE_LESSON) { const fz = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(fz); } }; fz(l); }
  if (lessonCache.size > 200) lessonCache.delete(lessonCache.keys().next().value);
  lessonCache.set(aid, { raw: r.lesson, l });
  return l;
};

const blockMap = (l) => { const m = new Map(); [...l.blocks, ...(l.bank || [])].forEach((b) => m.set(b.bid, b)); return m; };
const bankOf = (l) => { const lang = lessonLanguage(l); return (l.bank || []).filter((b) => fitsLanguage(b, lang)); };
const normStem = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\u0900-\u097F ]+/g, ' ').replace(/\s+/g, ' ').trim();
const seenStems = (st, l) => { const bm = blockMap(l); return new Set(Object.keys(st.answers || {}).map((id) => normStem(bm.get(id)?.stem)).filter(Boolean)); };
const seenTexts = (st, l) => { const bm = blockMap(l); return Object.keys(st.answers || {}).map((id) => bm.get(id)?.stem).filter(Boolean); };
const freshBank = (st, l, c) => { const seen = seenStems(st, l); const seenText = seenTexts(st, l); return bankOf(l).filter((b) => b.concept === c && !seen.has(normStem(b.stem)) && !seenText.some((x) => containment(x, b.stem) >= 0.85)); };

export function createRoom(aid, ch) {
  const l = lessonOf(aid); if (!l) return null;
  const id = newId(8);
  const lang = lessonLanguage(l);
  const served = l.blocks.filter((b) => fitsLanguage(b, lang));
  const st = { id, aid, seq: served.map((b) => b.bid), idx: 0, memberIdx: {}, answers: {}, mastery: Object.fromEntries(l.concepts.map((c) => [c.id, 0.45])), extras: {}, challenged: {}, adapt: [], members: {}, controls: {}, simctl: {}, board: { notes: '', strokes: [], stickies: [] }, rt: {}, ch: ch || null, t0: Date.now() };
  st.qbase = served.filter((b) => b.type === 'question').map((b) => b.bid);
  save(st, true);
  return st;
}

const dirty = new Set();
const SAVE_MS = Number(process.env.IA_ROOM_SAVE_MS ?? 1500);
let saveTimer = null;
function writeRoom(st) {
  const now = Date.now();
  db.prepare('UPDATE rooms SET state=?, updated_at=? WHERE id=?').run(JSON.stringify(st), now, st.id);
}
export function flushRooms() {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  for (const id of [...dirty]) { dirty.delete(id); const st = cache.get(id); if (st) { try { writeRoom(st); } catch (e) { console.error('[room save]', id, e.message); dirty.add(id); } } }
}
function save(st, insert) {
  cache.set(st.id, st);
  const now = Date.now(); st.touched = now;
  if (insert) { db.prepare('INSERT INTO rooms(id,aid,state,created_at,updated_at) VALUES(?,?,?,?,?)').run(st.id, st.aid, JSON.stringify(st), now, now); return; }
  if (!SAVE_MS) return writeRoom(st);
  dirty.add(st.id);
  if (!saveTimer) saveTimer = setTimeout(() => { saveTimer = null; flushRooms(); }, SAVE_MS);
}

export function getRoom(id) {
  if (cache.has(id)) return cache.get(id);
  const r = db.prepare('SELECT state FROM rooms WHERE id=?').get(id);
  if (!r) return null;
  let st; try { st = JSON.parse(r.state); } catch (e) { console.error('[room] corrupt state for', id, e.message); return null; }
  cache.set(id, st); return st;
}

const clamp = (x) => Math.max(0.02, Math.min(0.98, x));
const bumpP = (st, name, c, delta) => { const pm = ((st.pm ??= {})[name] ??= {}); pm[c] = clamp((pm[c] ?? 0.45) + delta); return pm[c]; };
const pubQ = (b, bid) => ({ bid, type: 'question', concept: b.concept, difficulty: b.difficulty, stem: b.stem, options: b.options.map((o) => ({ text: o.text })) });

const qTimeUp = (qz) => Date.now() > qz.t0 + qz.minutes * 60000;
const qBoard = (qz) => qz.players.map((n) => { const ans = Object.values(qz.by[n] || {}); return { name: n, pts: ans.reduce((s, x) => s + x.pts, 0), right: ans.filter((x) => x.correct).length, total: ans.length }; }).sort((a, b) => b.pts - a.pts || b.right - a.right || a.name.localeCompare(b.name));
const qRevealOf = (bm, qz, qid) => { const q = bm.get(qid); if (!q) return null; return { qid, correct: q.options.findIndex((o) => o.correct), per: Object.fromEntries(qz.players.filter((n) => qz.by[n]?.[qid]).map((n) => [n, (({ correct, pts, ms }) => ({ correct, pts, ms }))(qz.by[n][qid])])) }; };
function qAdvance(st, bm) {
  const qz = st.quiz; if (!qz || qz.fin) return;
  const qid = qz.qs[qz.i];
  const onm = online.get(st.id) || new Map();
  const active = qz.players.filter((n) => (onm.get(n) || 0) > 0);
  if (!active.length || !active.every((n) => qz.by[n]?.[qid])) return;
  qz.reveal = qRevealOf(bm, qz, qid);
  qz.i++;
  if (qz.i >= qz.qs.length) qz.fin = Date.now();
}
function qFinish(st, bm) {
  const qz = st.quiz; if (!qz || qz.fin) return;
  const qid = qz.qs[qz.i];
  if (qid) qz.reveal = qRevealOf(bm, qz, qid) || qz.reveal;
  qz.fin = Date.now();
}

// Where THIS student is, not where the room got to. The room cursor decides the group's position and
// keeps moving the students who are present; it must never decide where a newcomer enters. A student
// with no record for this room starts at 0, and a student who has been here resumes their own.
export function myIdx(st, name) {
  const mi = st && st.memberIdx;
  if (name && mi && Number.isInteger(mi[name])) return mi[name];
  return st ? st.idx : 0;
}

// The order comes from the lesson, not from a copy taken when the room was created. A lesson that is
// still generating keeps changing, and a room made mid-build could serve the right lesson in the
// wrong order (with block ids reused, it showed one concept's text three times). The version string
// makes a mismatch impossible to miss instead of invisible: any change to the lesson's block list
// rewrites the sequence and records the new version.
export function syncSeq(st, l) {
  const lang = lessonLanguage(l);
  const ids = l.blocks.filter((b) => fitsLanguage(b, lang)).map((b) => b.bid);
  const v = ids.length + ':' + ids.join(',');
  if (st.seqV === v) return false;
  const extras = (Array.isArray(st.seq) ? st.seq : []).filter((id) => String(id).startsWith('rt:'));
  st.seq = ids.concat(extras);
  st.seqV = v;
  if (!Number.isInteger(st.idx) || st.idx > st.seq.length) st.idx = 0;
  if (st.memberIdx) for (const k of Object.keys(st.memberIdx)) if (st.memberIdx[k] > st.seq.length) st.memberIdx[k] = 0;
  save(st);
  return true;
}

export function viewOf(st, name) {
  const l = lessonOf(st.aid);
  if (l) syncSeq(st, l);
  if (!l) throw new Error('room lesson missing');
  const bm = blockMap(l);
  const blocks = (Array.isArray(st.seq) ? st.seq : []).map((id) => {
    if (id.startsWith('rt:')) { const rt = st.rt[id]; return { bid: id, type: 'reteach', concept: rt.concept, title: rt.title, body: rt.body, short: rt.short || '', resources: rt.resources, extra: true, viz: rt.viz || null, sim: rt.sim || null, pending: !!rt.pending }; }
    const b = bm.get(id);
    if (!b) return { bid: id, type: 'text', heading: 'This block was removed', body: 'The lesson changed after this attempt, so this step is not part of it any more.' };
    if (b.type === 'question') return { bid: id, type: 'question', concept: b.concept, difficulty: b.difficulty, extra: !!(st.bonus && st.bonus[id]), retry: !!(st.retryQ && st.retryQ[id]), stem: b.stem, hint: b.hint, hint_after_seconds: b.hint_after_seconds, options: b.options.map((o) => ({ text: o.text })) };
    if (b.type === 'sim') return { ...b, unavailable: simIsUnavailable(st.aid, b.bid) };
    return withInlineSvg({ ...b });
  });
  const lang = lessonLanguage(l);
  const qbase = Array.isArray(st.qbase) && st.qbase.length ? st.qbase : l.blocks.filter((b) => b.type === 'question').map((b) => b.bid);
  const qskip = qbase.filter((id) => !st.seq.includes(id));
  const qbasec = Object.fromEntries(l.blocks.filter((b) => b.type === 'question').map((b) => [b.bid, b.concept]));
  const skipped = Object.keys(st.skipped || {});
  const names = Object.fromEntries(l.concepts.map((c) => [c.id, c.name]));
  const quiz = st.quiz ? (() => { const qz = st.quiz; const qid = qz.qs[Math.min(qz.i, qz.qs.length - 1)]; const q = bm.get(qid);
    return { i: qz.i, total: qz.qs.length, t0: qz.t0, minutes: qz.minutes, fin: qz.fin || null, players: qz.players, board: qBoard(qz),
      cur: q && !qz.fin ? { bid: qid, stem: q.stem, options: q.options.map((o) => ({ text: o.text })), answered: qz.players.filter((n) => qz.by[n]?.[qid]) } : null,
      reveal: qz.reveal ? { stem: bm.get(qz.reveal.qid)?.stem || '', correct: qz.reveal.correct, options: (bm.get(qz.reveal.qid)?.options || []).map((o) => ({ text: o.text })), per: qz.reveal.per } : null }; })() : null;
  return {
    id: st.id, aid: st.aid, lang, title: l.title, summary: fixSummaryLanguage(l.summary, lang), strings: stringsFor(lang || lessonLang(l)), phrases: phrasesFor(lang || lessonLang(l)), qbase, qbasec, qskip, skipped, swaps: st.swaps || {}, simctl: st.simctl || {}, hp: st.hp?.on !== false, viz: st.viz || {}, ch: st.ch ? { ...st.ch, t0: st.ch.t0 || st.t0, fin: st.finAt || null, now: Date.now() } : null, quiz, pm: st.pm || {}, pc: Object.fromEntries(Object.entries(st.pc || {}).map(([m, arr]) => [m, arr.map((x) => ({ ...x, q: bm.get(x.qid) ? pubQ(bm.get(x.qid), x.qid) : null }))])), idx: myIdx(st, name), roomIdx: st.idx, blocks, answers: st.answers, controls: st.controls, board: st.board,
    concepts: l.concepts.map((c) => ({ id: c.id, name: c.name, mastery: (st.mastery || {})[c.id] })), names, adapt: (st.adapt || []).slice(-20),
    group: groupView(st), chat: (st.chat || []).slice(-100), members: Object.keys(st.members || {}).map((n) => ({ name: n, online: (online.get(st.id)?.get(n) || 0) > 0 })),
  };
}

const subNames = new WeakMap();
export function subscribe(st, name, res) {
  if (!subs.has(st.id)) subs.set(st.id, new Set());
  subs.get(st.id).add(res);
  subNames.set(res, name);
  const o = online.get(st.id) || new Map(); online.set(st.id, o); o.set(name, (o.get(name) || 0) + 1);
  res.on('close', () => { subs.get(st.id)?.delete(res); o.set(name, (o.get(name) || 1) - 1); broadcast(st); });
  broadcast(st);
}
export function sendTo(res, event, data) { res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); }
export function closeDeadGroupStreams(aid, liveIds) { for (const [id, st] of cache) { if (st.aid !== aid || !st.group || liveIds.has(st.group.id)) continue; for (const r of [...(subs.get(id) || [])]) { try { r.end(); } catch {} } subs.delete(id); } }
export function broadcast(st) {
  // One view, then each subscriber gets its own position on it. Building the whole view per student
  // would be wasteful; the only field that differs is where they are.
  const v = viewOf(st);
  for (const r of subs.get(st.id) || []) {
    const mi = myIdx(st, subNames.get(r));
    sendTo(r, 'state', mi === v.idx ? v : { ...v, idx: mi });
  }
}
export function ephemeral(st, event, data) { for (const r of subs.get(st.id) || []) sendTo(r, event, data); }

export function createGroupRoom(aid, g) {
  const st = createRoom(aid, null); if (!st) return null;
  st.group = { id: g.id, name: g.name }; save(st); flushRooms(); return st;
}

export function join(st, name) {
  if (st.group && !canEnter(st, name)) return false;
  if (!st.members[name]) {
    st.members[name] = { joined: Date.now() };
    (st.memberIdx ||= {});
    if (!Number.isInteger(st.memberIdx[name])) st.memberIdx[name] = 0;
    save(st);
  }
  broadcast(st);
  return true;
}

const pushAfter = (st, ids) => { st.seq.splice(st.idx + 1, 0, ...ids); };

// Returns {ok, error?, event?} where event describes a loggable thing for the stats.
export function act(st, name, a, log) {
  const l = lessonOf(st.aid); if (l) syncSeq(st, l); const bm = blockMap(l);
  const lang = lessonLanguage(l);
  const prevAct = (st.la ||= {})[name] || 0; st.la[name] = Date.now();
  const cur = st.seq[st.idx];
  if (st.ch || (st.quiz && !st.quiz.fin)) { const olog = log; log = (type, block, data) => olog(type, block, { ...(data || {}), race: 1 }); }
  if (st.ch && Date.now() > (st.ch.t0 || st.t0) + st.ch.minutes * 60000 && ['answer', 'next', 'pcanswer', 'vizres'].includes(a.type)) { if (!st.finAt) { st.finAt = (st.ch.t0 || st.t0) + st.ch.minutes * 60000; save(st); broadcast(st); } return { error: 'time is up' }; }
  if (st.group) {
    if (a.type === 'answer' && !a._g) return { error: 'Your group answers together. Propose an option and let the others vote.' };
    if (a.type === 'propose' || a.type === 'vote') return groupVote(st, name, a, log, (nm, aa, lg) => act(st, nm, aa, lg));
  }
  if (a.type === 'answer') {
    const q = bm.get(a.qid); if (!q || q.type !== 'question' || !st.seq.includes(a.qid)) return { error: 'bad question' };
    const o = q.options[a.option]; if (!o) return { error: 'bad option' };
    const A = (st.answers[a.qid] ??= { tries: [], correct: false, feedback: [] });
    if (st.skipped && st.skipped[a.qid]) return { error: 'this question was skipped for this attempt' };
    if (A.correct) return { error: 'already solved' };
    if (A.closed) return { error: 'this question is closed' };
    if (A.tries.some((t) => t.option === a.option)) return { error: 'already tried' };
    const first = A.tries.length === 0 && !(st.retryQ && st.retryQ[a.qid]);
    A.tries.push({ option: a.option, by: name, correct: !!o.correct, ms: a.ms || 0 });
    A.feedback.push({ by: name, option: a.option, correct: !!o.correct, remedial: o.correct ? null : o.remedial, explanation: o.correct ? q.explanation : null });
    A.correct = !!o.correct;
    // A wrong answer closes the item. The student is told the answer and why in the same breath, and
    // the same question is not served back with the same numbers: retrying an identical stem is a
    // guessing loop, and a miss that comes back unchanged teaches nothing. The support card below
    // still goes in, so the miss leads to a worked example and a different item.
    if (!o.correct && !A.closed) {
      A.closed = true;
      A.reveal = q.options.findIndex((x) => x.correct);
      A.feedback.push({ by: name, option: A.reveal, correct: true, revealed: true, explanation: q.explanation });
    }
    const c = q.concept; const w = q.difficulty === 3 ? 1.2 : q.difficulty === 1 ? 0.7 : 1;
    const before = st.mastery[c];
    st.mastery[c] = clamp(before + (o.correct ? (first ? 0.28 : 0.1) * w : -0.18));
    const pmv = bumpP(st, name, c, o.correct ? (first ? 0.28 : 0.1) * w : -0.18);
    // Recorded, not used: last first-try success, streak, horizon and next due for this student on
    // this concept. No scheduling reads these yet.
    markAnswer(st, name, c, { correct: !!o.correct, first, horizon: l.horizonDays ?? l.horizon ?? null });
    log('answer', a.qid, { option: a.option, correct: !!o.correct, ms: a.ms, misconception: o.misconception || '', room: st.id, concept: c, mastery: st.mastery[c], pmast: pmv, retry: !!(st.retryQ && st.retryQ[a.qid]) });
    const others = Object.keys(st.members).filter((m) => m !== name);
    if (o.correct && others.length && !a.qid.startsWith('bank:')) {
      st.pc ??= {}; st.pcUsed ??= {};
      for (const m of others) {
        if ((st.pc[m] || []).some((x) => !x.done)) continue;
        const used = (st.pcUsed[m] ??= []);
        if (used.filter((x) => x.startsWith(c + '|')).length >= 2) continue;
        const cand = freshBank(st, l, c).find((b) => b.difficulty <= (q.difficulty || 2) && !used.includes(c + '|' + b.bid) && !st.seq.includes(b.bid));
        if (!cand) continue;
        used.push(c + '|' + cand.bid); (st.pc[m] ??= []).push({ qid: cand.bid, concept: c, from: name, done: false });
      }
    }
    const isBase = !a.qid.startsWith('bank:');
    if (!o.correct && first && (st.extras[c] || 0) < 2) {
      st.extras[c] = (st.extras[c] || 0) + 1;
      const rid = `rt:${c}:${st.extras[c]}`;
      const concept = l.concepts.find((x) => x.id === c);
      const idea = (concept.reteach && concept.reteach.body) || q.explanation || '';
      // A miss goes to the worked example of the item that was missed, not to something easier: a
      // student who got it wrong needs to see the reasoning done, and dropping them to an easier
      // question hides the step they actually missed.
      let ladder = '';
      try {
        ladder = ladderText(q, {
          worked: t(lang, 'ladder_worked'), 'blank-last': t(lang, 'ladder_last'),
          blanks: t(lang, 'ladder_more'), clean: t(lang, 'ladder_clean'), rule: t(lang, 'ladder_rule'),
        });
      } catch (e) { console.warn('[support] no ladder for', a.qid, e.message); }
      // The explanation on this card is the remedial the wrong option already carries, which is
      // written against the misconception the student actually showed. Writing a second explanation
      // here meant two different accounts of one miss, and the generic one was the weaker of the two.
      const rem = (o.remedial && o.remedial.body) ? [o.remedial.title, o.remedial.body].filter(Boolean).join('\n\n') : idea;
      st.rt[rid] = { concept: c, title: t(lang, 'look_another_way', { name: concept.name }), body: [t(lang, 'you_missed') + ' ' + q.stem, rem, ladder].filter(Boolean).join('\n\n'), short: t(lang, 'you_missed') + ' ' + q.stem + '\n\n' + (rem || ''), resources: [], pending: process.env.IA_NO_OTF ? false : true, viz: null };
      if (st.rt[rid].pending) generateViz(l, concept, q.stem, o.misconception).then((v) => { st.rt[rid].viz = v; log('adapt', a.qid, { kind: 'viz', concept: c, room: st.id, title: v.title }); st.adapt.push({ ts: Date.now(), concept: c, kind: 'viz', note: `Built a new visualization for ${name}: ${v.title}.` }); }).catch((e) => console.warn('[otf]', e.message)).finally(() => { st.rt[rid].pending = false; save(st); broadcast(st); });
      const ids = [rid];
      pushAfter(st, ids);
      st.adapt.push({ ts: Date.now(), concept: c, kind: 'support', note: `${name} missed a question on ${concept.name}. Added the worked example and a different explanation.` });
      log('adapt', a.qid, { kind: 'support', concept: c, added: ids, room: st.id });
    }
    // A second wrong try on the same question earns a reteach: the idea from another angle, aimed at
    // the wrong idea the student picked, then a fresh question on the same topic. The fresh question
    // counts as a retry, never a first try, so the teacher's first-try number stays honest.
    if (!o.correct && !first && !(st.retryQ && st.retryQ[a.qid]) && !(st.reteachDone && st.reteachDone[c]) && A.tries.filter((x) => !x.correct).length === 2) {
      try {
        const concept = l.concepts.find((x) => x.id === c);
        const ex = q.options.find((x) => x.correct);
        const twoSentences = (txt) => String(txt || '').split(/(?<=[.!?\u0964])\s+/).filter(Boolean).slice(0, 2).join(' ');
        const lines = [
          t(lang, 'reteach_you_picked', { idea: String(o.text || o.misconception || t(lang, 'reteach_idea')).replace(/[.\u0964]\s*$/, '') }),
          String((concept.reteach && concept.reteach.body) || ''),
          // The fade ladder instead of one paragraph: worked example, the same problem with the last
          // step blanked, then more blanks, then the item with nothing filled in. A reteach that only
          // restates the answer, or only swaps in an easier question, teaches nothing.
          ladderText(q, {
            worked: t(lang, 'ladder_worked'), 'blank-last': t(lang, 'ladder_last'),
            blanks: t(lang, 'ladder_more'), clean: t(lang, 'ladder_clean'), rule: t(lang, 'ladder_rule'),
          }),
        ].filter(Boolean);
        const body = lines.join('\n\n');
        const ahead = st.seq.slice(st.idx + 1).find((id) => st.rt[id] && st.rt[id].concept === c);
        const queued = st.seq.slice(st.idx + 1).find((id) => id.startsWith('bank:') && bm.get(id) && bm.get(id).concept === c && !st.answers[id]);
        if (ahead) {
          st.rt[ahead].body = body;
          st.rt[ahead].short = [lines[0], q.explanation ? t(lang, 'reteach_why') + ' ' + twoSentences(q.explanation) : ''].filter(Boolean).join('\n\n');
          st.rt[ahead].title = t(lang, 'reteach_title', { name: concept.name });
          st.rt[ahead].reteach = true;
          st.rt[ahead].resources = [];
          if (queued) (st.retryQ ??= {})[queued] = true;
          else {
            const used2 = new Set(st.seq);
            const fresh2 = freshBank(st, l, c).find((b) => !used2.has(b.bid) && !(st.skipped && st.skipped[b.bid]));
            if (fresh2) { st.seq.splice(st.seq.indexOf(ahead) + 1, 0, fresh2.bid); (st.retryQ ??= {})[fresh2.bid] = true; }
          }
        } else {
          const rid = `rt:${c}:2:${a.qid}`;
          const res = db.prepare('SELECT data FROM resources WHERE aid=? AND qid=?').get(st.aid, 'c:' + c);
          const short = [lines[0], q.explanation ? t(lang, 'reteach_why') + ' ' + twoSentences(q.explanation) : ''].filter(Boolean).join('\n\n');
          st.rt[rid] = { concept: c, title: t(lang, 'reteach_title', { name: concept.name }), body, short, resources: [], pending: false, viz: null, reteach: true };
          const used = new Set(st.seq);
          const fresh = freshBank(st, l, c).find((b) => !used.has(b.bid) && !(st.skipped && st.skipped[b.bid]));
          const ids = [rid];
          if (fresh) { ids.push(fresh.bid); (st.retryQ ??= {})[fresh.bid] = true; }
          pushAfter(st, ids);
        }
        // The question closes here: two wrong tries is where the reteach takes over, so the student
        // lands on the reteach card instead of guessing on the same question again.
        (st.reteachDone ??= {})[c] = true;
        if (!st.group && st.seq[st.idx] === a.qid) st.idx++;
        st.adapt.push({ ts: Date.now(), concept: c, kind: 'reteach', note: `${name} got this wrong twice, so a reteach card went in before the next question.` });
        log('adapt', a.qid, { kind: 'reteach', concept: c, room: st.id });
      } catch (e) { console.warn('[reteach]', e.message); }
    }
    if (o.correct && first && isBase && st.mastery[c] >= 0.7 && !st.challenged[c]) {
      const later = st.seq.findIndex((id, i) => i > st.idx && id !== a.qid && bm.get(id)?.type === 'question' && bm.get(id).concept === c && !id.startsWith('bank:') && !st.answers[id]);
      if (later >= 0) {
        st.challenged[c] = true;
        const used = new Set(st.seq);
        const hard = freshBank(st, l, c).find((b) => b.difficulty === 3 && !used.has(b.bid));
        const removed = st.seq.splice(later, 1)[0];
        if (hard) { st.seq.splice(later, 0, hard.bid); (st.swaps ??= {})[removed] = hard.bid; }
        const cn = l.concepts.find((x) => x.id === c).name;
        st.adapt.push({ ts: Date.now(), concept: c, kind: 'advance', note: `${name} showed strong understanding of ${cn}. ${hard ? 'Swapped a repeat question for a harder one.' : 'Skipped a repeat question.'}` });
        log('adapt', a.qid, { kind: 'advance', concept: c, removed, added: hard ? hard.bid : null, room: st.id });
      }
    }
  } else if (a.type === 'goto') {
    if (!st.finAt) return { error: 'not finished' };
    const at = st.seq.indexOf(String(a.bid || ''));
    if (at < 0) return { error: 'bad block' };
    st.revisit = true; st.idx = at;
    log('block_view', st.seq[st.idx], { room: st.id, revisit: true });
  } else if (a.type === 'next') {
    // The room moves the students who are in it, and a student whose own position is behind the room's
    // is brought up to the room here, before the gate is asked. Without this the gate judged a question
    // the student had never been shown, refused the advance with "answer the question first", and the
    // page had nothing on it to answer: a newcomer to a room that had moved on could not move at all.
    const mi = myIdx(st, name);
    if (Number.isInteger(mi) && mi < st.idx) {
      (st.memberIdx ||= {})[name] = st.idx;
      st.revisit = false;
      save(st); broadcast(st);
      log('block_view', st.seq[st.idx], { room: st.id, synced: true });
      return { ok: true };
    }
    const b = bm.get(cur);
    // Skip drops the question from this attempt in one press: it leaves the run, is recorded as
    // skipped, is never served again and is never scored. No deferral, no reordering.
    let dropped = false;
    if (b?.type === 'question' && !st.answers[cur]?.correct && !st.answers[cur]?.closed) {
      if (!a.skip) return { error: 'answer the question first' };
      (st.skipped ??= {})[cur] = true;
      const at = st.seq.indexOf(cur);
      if (at >= 0) { st.seq.splice(at, 1); if (at < st.idx) st.idx--; }
      dropped = true;
      log('skip', cur, { room: st.id, next: st.seq[st.idx] || null });
    }
    if (st.revisit) { st.revisit = false; st.idx = st.seq.length; }
    else if (!dropped && st.idx < st.seq.length) st.idx++;
    {
      const lang0 = lessonLanguage(lessonOf(st.aid));
      const done = (id) => !!(st.answers[id] && st.answers[id].tries && st.answers[id].tries.length);
      while (st.idx < st.seq.length) {
        const id = st.seq[st.idx]; const nb = bm.get(id);
        if (!nb || (st.skipped && st.skipped[id] && !done(id)) || !fitsLanguage(nb, lang0)) { st.idx++; continue; }
        break;
      }
      if (st.idx >= st.seq.length) { st.finAt = st.finAt || Date.now(); log('complete', null, { room: st.id }); }
    }
    const lang = lessonLanguage(lessonOf(st.aid));
    while (st.idx < st.seq.length) { const nb = bm.get(st.seq[st.idx]); if (nb && !fitsLanguage(nb, lang)) { st.idx++; continue; } break; }
    if (st.idx >= st.seq.length) { st.finAt = st.finAt || Date.now(); log('complete', null, { room: st.id }); }
    else log('block_view', st.seq[st.idx], { room: st.id });
  } else if (a.type === 'ctl') {
    if (typeof a.gid !== 'string' || typeof a.p !== 'string' || !Number.isFinite(a.v)) return { error: 'bad control' };
    (st.controls[a.gid] ??= {})[a.p] = a.v;
    log('sim', a.gid, { k: a.p, v: a.v, room: st.id });
  } else if (a.type === 'viz') {
    if (!st.seq.includes(a.bid)) return { error: 'bad viz' };
    const s = JSON.stringify(a.state ?? null); if (s.length > 6000) return { error: 'viz state too large' };
    (st.viz ??= {})[a.bid] = a.state; save(st); ephemeral(st, 'vizev', { bid: a.bid, state: a.state, by: name });
    log('sim', a.bid, { k: 'viz', v: 1, room: st.id });
    return { ok: true };
  } else if (a.type === 'vizres') {
    const b = bm.get(a.bid); if (!b || b.type !== 'viz' || !Number.isFinite(a.score)) return { error: 'bad viz result' };
    const sc = Math.max(0, Math.min(1, a.score)), c = b.concept; st.viz_done = st.viz_done || {}; if (st.viz_done[a.bid]) return { ok: true };
    st.viz_done[a.bid] = sc; const before = st.mastery[c]; st.mastery[c] = clamp(before + (sc >= 0.7 ? 0.15 : sc >= 0.4 ? 0.05 : -0.1));
    bumpP(st, name, c, sc >= 0.7 ? 0.15 : sc >= 0.4 ? 0.05 : -0.1); log('game', a.bid, { score: sc, room: st.id, concept: c, mastery: st.mastery[c], pmast: st.pm[name][c], ...(prevAct && Date.now() - prevAct < 2000 ? { too_fast: true } : {}) });
  } else if (a.type === 'pcanswer') {
    const it = (st.pc?.[name] || []).find((x) => x.qid === a.qid && !x.done); const q = bm.get(a.qid);
    if (!it || !q) return { error: 'no check pending' };
    const o = q.options[a.option]; if (!o) return { error: 'bad option' };
    it.done = true; it.correct = !!o.correct; it.feedback = o.correct ? { correct: true, explanation: q.explanation || '' } : { correct: false, remedial: o.remedial };
    const pmv = bumpP(st, name, it.concept, o.correct ? 0.2 : -0.18);
    log('pcheck', a.qid, { correct: !!o.correct, misconception: o.misconception || '', room: st.id, concept: it.concept, pmast: pmv, from: it.from });
    if (!o.correct) st.adapt.push({ ts: Date.now(), concept: it.concept, kind: 'support', note: `${name}'s own check on ${l.concepts.find((x) => x.id === it.concept)?.name} was missed. Their partner got the main question, so this one needs another look.` });
  } else if (a.type === 'simctl') {
    if (!st.seq.includes(a.sim) || !Number.isInteger(a.i) || a.i < 0 || a.i > 300 || !['ctl', 'click'].includes(a.kind)) return { error: 'bad sim control' };
    const v = typeof a.v === 'string' ? a.v.slice(0, 200) : a.v;
    if (a.kind === 'ctl') { if (!['string', 'number', 'boolean'].includes(typeof v)) return { error: 'bad value' }; ((st.simctl ??= {})[a.sim] ??= {})[a.i] = v; }
    save(st); ephemeral(st, 'simev', { sim: a.sim, i: a.i, v, kind: a.kind, by: name });
    return { ok: true };
  } else if (a.type === 'notes') {
    st.board.notes = String(a.text || '').slice(0, 5000);
  } else if (a.type === 'stroke') {
    const pts = (a.pts || []).slice(0, 500).map((p) => [Math.round(p[0]), Math.round(p[1])]);
    if (pts.length > 1) st.board.strokes.push({ by: name, c: String(a.c || '#1f2a44').slice(0, 9), e: a.e === true, pts });
    if (st.board.strokes.length > 400) st.board.strokes.shift();
  } else if (a.type === 'clear') {
    st.board.strokes = [];
  } else if (a.type === 'sticky') {
    if (a.id) { const s = st.board.stickies.find((x) => x.id === a.id); if (s) { if (a.text !== undefined) s.text = String(a.text).slice(0, 300); if (a.x !== undefined) { s.x = a.x; s.y = a.y; } if (a.del) st.board.stickies = st.board.stickies.filter((x) => x.id !== a.id); } }
    else if (st.board.stickies.length < 60) st.board.stickies.push({ id: newId(3), by: name, text: String(a.text || '').slice(0, 300), x: Math.round(a.x || 20), y: Math.round(a.y || 20) });
  } else if (a.type === 'qstart') {
    if (st.quiz && !st.quiz.fin) return { error: 'a challenge is already running' };
    const onm = online.get(st.id) || new Map();
    const players = Object.keys(st.members).filter((n) => (onm.get(n) || 0) > 0);
    if (players.length < 2) return { error: 'need two' };
    const qs = st.seq.filter((id) => !id.startsWith('bank:') && bm.get(id)?.type === 'question');
    if (!qs.length) return { error: 'this lesson has no questions' };
    st.quiz = { qs, i: 0, t0: Date.now(), minutes: Math.max(1, Math.min(60, Math.round(a.minutes) || 10)), fin: null, players, by: {}, reveal: null };
    log('quiz_start', null, { room: st.id, minutes: st.quiz.minutes, players: players.length });
  } else if (a.type === 'qanswer') {
    const qz = st.quiz; if (!qz) return { error: 'no challenge running' };
    if (!qz.fin && qTimeUp(qz)) qFinish(st, bm);
    if (qz.fin) { save(st); broadcast(st); return { error: 'time is up' }; }
    if (!qz.players.includes(name)) return { error: 'you joined after this challenge started' };
    const qid = qz.qs[qz.i]; const q = bm.get(qid); if (!q) return { error: 'bad question' };
    qz.by[name] ??= {};
    if (qz.by[name][qid]) return { error: 'already answered' };
    const o = q.options[a.option]; if (!o) return { error: 'bad option' };
    const ms = Math.max(0, Math.min(600000, Math.round(a.ms) || 0));
    const pts = o.correct ? 100 + Math.max(0, 30 - 3 * Math.floor(ms / 1000)) : 0;
    qz.by[name][qid] = { option: a.option, correct: !!o.correct, ms, pts };
    bumpP(st, name, q.concept, o.correct ? 0.05 : -0.05);
    log('quiz_answer', qid, { room: st.id, correct: !!o.correct, ms, pts });
    qAdvance(st, bm);
  } else if (a.type === 'qnext') {
    const qz = st.quiz; if (!qz) return { error: 'no challenge running' };
    if (!qz.fin && qTimeUp(qz)) qFinish(st, bm);
  } else return { error: 'unknown action' };
  // The student's own position follows the cursor while they are here. In a group, everyone present
  // moves with the group; a member who is away keeps their own position and catches up at the next
  // advance they are present for.
  {
    const mi = (st.memberIdx ||= {});
    if (st.group) { const live = online.get(st.id) || new Map(); for (const m of Object.keys(st.members || {})) if ((live.get(m) || 0) > 0 || m === name) mi[m] = st.idx; }
    else mi[name] = st.idx;
  }
  save(st); broadcast(st);
  return { ok: true };
}

export const persistRoom = (st) => save(st, false);
export const onlineNames = (st) => Object.keys(st.members || {}).filter((n) => (online.get(st.id)?.get(n) || 0) > 0);

function groupVote(st, name, a, log, answer) {
  const l = lessonOf(st.aid); const q = blockMap(l).get(a.qid);
  if (!q || q.type !== 'question' || !st.seq.includes(a.qid)) return { error: 'bad question' };
  if (st.answers[a.qid]?.correct) return { error: 'already solved' };
  if (st.group.muted?.[name] === 'locked') return { error: 'not allowed' };
  st.prop ??= {};
  if (a.type === 'propose') {
    const o = q.options[a.option]; if (!o) return { error: 'bad option' };
    if (st.answers[a.qid]?.tries.some((t) => t.option === a.option)) return { error: 'already tried' };
    st.prop[a.qid] = { option: a.option, by: name, votes: { [name]: true }, ts: Date.now() };
    log('answer_proposed', a.qid, { room: st.id, group_id: st.group.id, option: a.option });
  } else {
    const P = st.prop[a.qid]; if (!P) return { error: 'nothing to vote on' };
    P.votes[name] = !!a.agree;
    log('answer_vote', a.qid, { room: st.id, group_id: st.group.id, agree: !!a.agree, proposer: P.by });
  }
  const P = st.prop[a.qid];
  const present = new Set([...onlineNames(st), P.by, name]); const n = present.size;
  const yes = [...present].filter((m) => P.votes[m] === true).length;
  const no = [...present].filter((m) => P.votes[m] === false).length;
  if (yes * 2 > n) {
    const opt = P.option, by = P.by, votes = { ...P.votes }; delete st.prop[a.qid];
    const r = answer(by, { type: 'answer', qid: a.qid, option: opt, ms: a.ms || 0, _g: 1 }, (type, block, data) => log(type, block, { ...(data || {}), group_id: st.group.id, by_group: 1, as: by }));
    if (r?.error) { save(st); broadcast(st); return r; }
    const A = st.answers[a.qid]; if (A?.tries?.length) { A.tries[A.tries.length - 1].group = st.group.id; A.tries[A.tries.length - 1].votes = votes; }
    log('answer_committed', a.qid, { room: st.id, group_id: st.group.id, option: opt, proposer: by, yes, present: n, correct: !!A?.correct });
    save(st); broadcast(st); return { ok: true, committed: true };
  }
  if (no * 2 >= n) { delete st.prop[a.qid]; save(st); broadcast(st); return { ok: true, rejected: true }; }
  save(st); broadcast(st); return { ok: true };
}

const blockText = (b) => {
  if (!b) return '';
  if (b.type === 'question') return `Question: ${b.stem}\nOptions: ${(b.options || []).map((o) => o.text).join(' | ')}`;
  if (b.type === 'text' || b.type === 'reteach') return `${b.heading || b.title || ''}\n${b.body || ''}`;
  if (b.type === 'sim') return `Simulation: ${b.title}. ${b.explore_prompt || ''}`;
  if (b.type === 'graph') return `Graph: ${b.title || ''}. ${b.caption || ''}`;
  return b.title || '';
};

async function helperAnswerRaw(st, who, bid, text, extra) {
  const l = lessonOf(st.aid); const bm = blockMap(l);
  const b = bm.get(bid) || bm.get(st.seq[st.idx]);
  const A = b ? st.answers[b.bid] : null;
  const wrong = (A?.tries || []).filter((t) => !t.correct).map((t) => b.options?.[t.option]?.text).filter(Boolean);
  const concept = b?.concept ? (l.concepts || []).find((c) => c.id === b.concept)?.name : '';
  const lessonText = (l.blocks || []).filter((x) => x.type === 'text' && (!b?.concept || x.concept === b.concept)).slice(0, 2).map(blockText).join('\n');
  const recent = (st.chat || []).slice(-8).filter((m) => !m.bot).map((m) => `${m.from}: ${m.text}`).join('\n');
  const r = await llmChat([
    { role: 'system', content: 'You are the study helper in a shared chat for school students. First work out what the student really wants from their message, even if badly worded: they may be confused (re-explain much more simply with one everyday example), want an example, want it shorter, want to know why their answer was wrong (explain the idea behind it, never the final answer), want a hint, ask something about the concept, or ask what to notice in a graph or simulation. Reply to that need directly in at most 5 short plain sentences, no greeting, no markdown headings. Never give the final answer to a question in the lesson, guide towards it. Never name students or say who got what wrong; talk about the idea and common slips.' },
    { role: 'user', content: `Lesson: ${l.title || ''}\nConcept: ${concept || ''}\nCurrent step:\n${blockText(b)}\n${lessonText ? 'Lesson text on it:\n' + lessonText + '\n' : ''}${wrong.length ? 'This student already tried these wrong options: ' + wrong.join('; ') + '\n' : ''}${recent ? 'Recent room chat:\n' + recent + '\n' : ''}\nThe student writes: ${text.slice(0, 400)}${extra ? '\n\n' + extra : ''}` },
  ], { max_tokens: 420, temperature: 0.5, timeoutMs: 40000, models: FAST, user: st.id });
  return r.text.trim().slice(0, 900);
}

const HP = (st) => (st.hp ??= { on: true, last: 0, n: 0, fired: {}, simmed: {}, human: 0, seen: { bid: '', t: 0 }, busy: false });
export const helperSetOn = (st, on) => { HP(st).on = !!on; save(st); broadcast(st); };
export const helperHuman = (st) => { HP(st).human = Date.now(); };
const FIRE_GAP = 120000, FIRE_MAX = 5, HUMAN_QUIET = 20000, IDLE_MS = 90000;

const say = (st, text, kind, extra) => {
  const m = { id: newId(4), from: 'Helper', text, ts: Date.now(), bot: true, kind, ...(extra || {}) };
  (st.chat ??= []).push(m); if (st.chat.length > 200) st.chat.shift(); save(st); ephemeral(st, 'chat', m);
  return m;
};

async function simplerSim(st, concept, log) {
  const l = lessonOf(st.aid); const hp = HP(st);
  const sims = (l.blocks || []).filter((b) => b.type === 'sim');
  const base = sims.find((b) => b.concept === concept.id) || sims[0]; if (!base) return;
  const row = db.prepare('SELECT html FROM sims WHERE aid=? AND sim_id=?').get(st.aid, base.id); if (!row) return;
  const instruction = `Make a much simpler version for a student who is struggling with "${concept.name}": only one or two controls, one clear readout of the result at the same 15-16px size and weight as the other text (never giant, never neon green), quiet #21242c-on-white styling with #1865f2 accents only, plots with at least 40px margins so no axis label is clipped, and a neutral default control value that is NOT the answer to a pending question (for a launch-angle task do not start at 45 degrees), and one short sentence at the top saying what to try and what to notice. Keep the same topic and a correct model. Do not write the answer to any quiz question anywhere in the page (no sentence stating which angle, value or option is best); the student must discover it by moving the control. Questions not yet solved:\n${pendingAnswers(st, l).map((x) => '- ' + x.stem + ' (answer to keep hidden: ' + x.answer + ')').join('\n')}`;
  const r = await editSim(row.html, instruction, l);
  if (r.problems?.length || r.unmet?.length) { log(st.aid, 'Helper', 'adapt', concept.id, { kind: 'helper_sim_rejected', room: st.id, problems: (r.problems || []).concat(r.unmet || []).slice(0, 3) }); return; }
  const sid = 'gen' + newId(3); db.prepare('INSERT OR REPLACE INTO sims(aid,sim_id,html,model) VALUES(?,?,?,?)').run(st.aid, sid, r.html, r.model || '');
  const rid = 'rt:' + newId(3); (st.rt ??= {})[rid] = { concept: concept.id, title: 'A simpler simulation: ' + concept.name, body: 'Try this one. It only has the main idea.', resources: [], sim: { id: sid }, pending: false, viz: null };
  st.seq.splice(st.idx + 1, 0, rid);
  (st.adapt ??= []).push({ ts: Date.now(), concept: concept.id, kind: 'helper', note: `Helper added a simpler simulation for ${concept.name} (tested before showing).` });
  log(st.aid, 'Helper', 'adapt', concept.id, { kind: 'helper_sim', room: st.id, added: rid });
  save(st); broadcast(st);
  say(st, 'I added a simpler simulation for this idea. It shows up right after this step.', 'proactive');
}

// A student asking the helper for a simulation used to get prose about simulations. The intent is
// narrow on purpose: a sim word plus a request word, so "what should I notice in this simulation?"
// and "explain it more simply" keep going to the text helper.
const SIM_WORD = /\b(sim|sims|simulation|simulations|simulate|interactive|animation|animate)\b/i;
const SIM_ASK = /\b(make|made|create|build|give|add|show|want|need|simpler|easier|another|new|please|can you|could you)\b/i;
export const asksForSim = (text) => { const t = String(text || ''); return SIM_WORD.test(t) && SIM_ASK.test(t); };

// One model call for the spec, at most one repair if the check rejects it (buildSpecSim's own retry
// is that repair), then the same check everything else goes through. A sim that does not pass is
// never stored as servable: the gate reads the verdict and the hash of the html it was given.
// What the student will actually see, in plain words, built only from fields the spec really has.
// The old sentence echoed spec fields blindly: "one slider for the slider" when there was no x
// object, and "a readout of undefined" when the readout was a name rather than a {label} object.
// A description is either true or absent, never a template with a hole in it.
export function describeSim(spec) {
  if (!spec || typeof spec !== 'object') return '';
  const parts = [];
  if (spec.type === 'table') {
    const cells = Array.isArray(spec.cells) ? spec.cells.length : 0;
    const rows = (spec.rows || []).length, cols = (spec.cols || []).length;
    parts.push('a ' + rows + ' by ' + cols + ' table you can edit');
    if (cells) parts.push(cells + ' squares to change');
  } else if (spec.type === 'grow') {
    const xl = spec.x && spec.x.label ? String(spec.x.label) : 'a value';
    parts.push('a structure you grow by inserting ' + xl.toLowerCase());
  } else if (spec.type === 'motion') {
    parts.push('a moving picture you can change');
  } else if (spec.type === 'bars') {
    const n = (spec.bars || []).length;
    if (n) parts.push(n + ' bars that respond to one control');
  } else {
    const xl = spec.x && spec.x.label ? String(spec.x.label) : '';
    if (xl) parts.push('one slider for ' + xl.toLowerCase());
    const ps = (spec.params || []).filter((p) => p && p.label).map((p) => String(p.label).toLowerCase());
    if (ps.length) parts.push((ps.length === 1 ? 'a second slider for ' : 'sliders for ') + ps.join(' and '));
  }
  const reads = (spec.readout || []).filter((r) => r && typeof r === 'object' && r.label).map((r) => String(r.label).toLowerCase());
  if (reads.length) parts.push((reads.length === 1 ? 'a readout of ' : 'readouts of ') + reads.slice(0, 3).join(', '));
  else if (spec.type === 'table') parts.push('the best replies and the equilibrium worked out for you');
  if (!parts.length) return '';
  const words = parts.join(', ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export async function helperMakeSim(st, who, bid, text, log) {
  const l = lessonOf(st.aid); if (!l) return false;
  const hp = HP(st);
  if (hp.simBusy) { say(st, 'I am still building that one. It will appear in a moment.', 'proactive'); return true; }
  hp.simBusy = true; const t0 = Date.now();
  try {
    const bm = blockMap(l);
    const cur = bm.get(String(bid || '')) || bm.get(st.seq[st.idx]);
    const concept = (l.concepts || []).find((c) => c.id === cur?.concept) || (l.concepts || [])[0];
    if (!concept) { say(st, 'I could not tell which idea to build this for. Ask me again on the step you are on.', 'proactive'); return true; }
    // Ask for the shape this concept actually has. Telling the builder to make "one slider" for a
    // payoff matrix is what produced a table request dressed as a slider request, and then a caption
    // describing a slider that was never there.
    const shape = specShape({ concept: concept.id, title: concept.name }, l);
    const block = shape === 'table'
      ? { title: concept.name, spec: `A smaller payoff table for ${concept.name}: two choices for each player, four squares with real numbers, and the equilibrium worked out from them. Nothing else.` }
      : { title: concept.name, spec: `A simple simulation of ${concept.name} for a student who is stuck: one slider the student moves and one readout of the result, nothing else.` };
    const r = await buildSpecSim(block, l);
    let problems = r.problems || [];
    if (r.html && !problems.length) { try { problems = await checkSim(wrapSim(r.html)); } catch (e) { problems = ['the check could not run: ' + e.message]; } }
    if (!r.html || problems.length) {
      log(st.aid, 'Helper', 'adapt', concept.id, { kind: 'helper_sim_failed', room: st.id, problems: problems.slice(0, 3), ms: Date.now() - t0 });
      say(st, 'I could not build a working simulation for this one just now. Try the hint on the question and ask me again later.', 'proactive');
      return true;
    }
    // The request was for a DIFFERENT sim. If what came back is byte-for-byte the page the student
    // is already looking at, handing it over with "here it is" presents the old one as new. Say so
    // instead: a helper that admits it could not build a simpler one is worth more than one that
    // pretends the one in front of them is the answer.
    const sameAs = (l.blocks || []).filter((b) => b.type === 'sim')
      .map((b) => db.prepare('SELECT html FROM sims WHERE aid=? AND sim_id=?').get(st.aid, b.id))
      .filter(Boolean).some((row2) => String(row2.html || '').trim() === String(r.html || '').trim());
    if (sameAs) {
      log(st.aid, 'Helper', 'adapt', concept.id, { kind: 'helper_sim_duplicate', room: st.id, ms: Date.now() - t0 });
      say(st, 'I could not build a different one for this just yet. The one on this step is the one I have; ask me for a hint on the question instead and I will talk it through with you.', 'proactive');
      return true;
    }
    const sid = 'gen' + newId(3);
    db.prepare('INSERT OR REPLACE INTO sims(aid,sim_id,html,model,verified,rounds,vnote) VALUES(?,?,?,?,?,?,?)').run(st.aid, sid, r.html, r.model || '', 1, 1, '');
    db.prepare('UPDATE sims SET verdict=?, verdict_hash=?, verdict_at=? WHERE aid=? AND sim_id=?').run('pass', simHash(r.html), Date.now(), st.aid, sid);
    const rid = 'rt:' + newId(3);
    (st.rt ??= {})[rid] = { concept: concept.id, title: 'A simpler simulation: ' + concept.name, body: 'Try this one. It only has the main idea.', resources: [], sim: { id: sid }, pending: false, viz: null };
    st.seq.splice(st.idx + 1, 0, rid);
    (st.adapt ??= []).push({ ts: Date.now(), concept: concept.id, kind: 'helper', note: `Helper made a simpler simulation for ${concept.name} from chat (checked before showing).` });
    log(st.aid, 'Helper', 'adapt', concept.id, { kind: 'helper_sim_chat', room: st.id, added: rid, ms: Date.now() - t0 });
    save(st); broadcast(st);
    // The sim belongs in the conversation. A student who asks for one should get one they can use
    // where they asked, not a sentence pointing at a card further down the lesson, so the message
    // carries the sim and the chat renders it inline. The card after the step stays as well.
    const desc = describeSim(r.spec);
    say(st, (desc ? 'Here it is: ' + desc + '.' : 'Here it is.') + ' It is also on the next card.', 'proactive', { sim: { id: sid } });
  } catch (e) {
    console.warn('[helper sim]', e.message);
    say(st, 'I could not build a simulation just now. Try again in a moment.', 'proactive');
  } finally { hp.simBusy = false; save(st); }
  return true;
}

export async function helperStep(st, why, log, said) {
  const hp = HP(st); const now = Date.now();
  if (!hp.on || hp.busy || hp.n >= FIRE_MAX || now - hp.last < FIRE_GAP) return false;
  if (why !== 'chat' && now - hp.human < HUMAN_QUIET) return false;
  const l = lessonOf(st.aid); if (!l) return false; const bm = blockMap(l);
  const cur = st.seq[st.idx]; const b = bm.get(cur) || (st.rt?.[cur] ? { type: 'text', heading: st.rt[cur].title, body: st.rt[cur].body, concept: st.rt[cur].concept } : null); if (!b) return false;
  const concept = (l.concepts || []).find((c) => c.id === b.concept);
  hp.busy = true; hp.last = now; hp.n++;
  try {
    const why2 = why === 'wrong' ? 'The room has missed this question more than once.' : why === 'idle' ? 'The room has been on this step for a while with no activity.' : 'Someone in the chat sounds confused or stuck.';
    const recent = (st.chat || []).slice(-8).filter((m) => !m.bot).map((m) => `${m.from}: ${m.text}`).join('\n');
    const r = await safeReply(st, async (extra) => (await llmChat([
      { role: 'system', content: 'You are the study helper in a shared chat for school students. You are stepping in on your own because the group seems stuck. Explain the idea behind the current step in much simpler words with one everyday example, in at most 4 short plain sentences. Start with something warm and short like "This step can be tricky." Never give the final answer to a question, guide towards it. Never name any student and never say who answered what or who got something wrong: talk only about the idea and common slips. No markdown headings.' },
      { role: 'user', content: `Lesson: ${l.title || ''}\nConcept: ${concept?.name || ''}\nCurrent step:\n${blockText(b)}\n${why2}\n${recent ? 'Recent room chat:\n' + recent + '\n' : ''}${extra}` },
    ], { max_tokens: 380, temperature: 0.5, timeoutMs: 40000, models: FAST, user: st.id })).text.trim().slice(0, 800));
    let text = r;
    const res = concept ? db.prepare('SELECT data FROM resources WHERE aid=? AND qid=?').get(st.aid, 'c:' + concept.id) : null;
    const it = res ? JSON.parse(res.data).items?.[0] : null;
    if (it?.url) text += `\nIf you want more: ${it.title || 'a good explainer'} (${it.url})`;
    say(st, text, 'proactive');
    (st.adapt ??= []).push({ ts: Date.now(), concept: concept?.id || '', kind: 'helper', note: `Helper stepped in on ${concept?.name || 'a step'} (${why === 'wrong' ? 'repeated misses' : why === 'idle' ? 'long pause' : 'confusion in chat'}).` });
    log(st.aid, 'Helper', 'adapt', concept?.id || null, { kind: 'helper_nudge', why, room: st.id });
    if (why === 'wrong' && concept && !hp.simmed[concept.id] && !process.env.IA_NO_OTF) { hp.simmed[concept.id] = true; simplerSim(st, concept, log).catch((e) => console.warn('[helper sim]', e.message)); }
  } finally { hp.busy = false; save(st); }
  return true;
}

export function startHelperWatch(log) {
  setInterval(() => {
    const now = Date.now();
    flushRooms();
    for (const [id, st] of cache) { if (st.touched && now - st.touched > 1800000 && !(subs.get(id)?.size)) { cache.delete(id); subs.delete(id); online.delete(id); } }
    for (const st of cache.values()) {
      try {
        const hp = HP(st); if (!hp.on || !st.touched || now - st.touched > 600000 || st.idx >= st.seq.length) continue;
        const cur = st.seq[st.idx]; if (hp.seen.bid !== cur) hp.seen = { bid: cur, t: now };
        const A = st.answers?.[cur]; if (A?.correct) continue;
        const l = lessonOf(st.aid); const b = l && blockMap(l).get(cur); if (!b || b.type !== 'question') continue;
        const wrong = (A?.tries || []).filter((t) => !t.correct).length;
        if (wrong >= 2 && !hp.fired[cur + 'w']) { hp.fired[cur + 'w'] = true; helperStep(st, 'wrong', log).catch((e) => log('helper fail', e.message)); }
        else if (now - Math.max(hp.seen.t, st.touched) > IDLE_MS && !hp.fired[cur + 'i']) { hp.fired[cur + 'i'] = true; helperStep(st, 'idle', log).catch((e) => log('helper fail', e.message)); }
      } catch (e) { console.warn('[helper watch]', e.message); }
    }
  }, 15000).unref?.();
}

export const looksStuck = (t) => /(confus|don'?t (get|understand|know)|do not (get|understand)|lost|stuck|no idea|idk|too hard|so hard|what does|what is this|huh|help)/i.test(t);

const pendingAnswers = (st, l) => (l.blocks || []).concat(l.bank || []).filter((b) => b.type === 'question' && !st.answers?.[b.bid]?.correct && !(b.bid.startsWith('bank:') && !st.seq.includes(b.bid))).slice(0, 8).map((b) => ({ stem: b.stem, answer: (b.options || []).find((o) => o.correct)?.text || '' })).filter((x) => x.answer);

async function leaks(st, l, text) {
  const pend = pendingAnswers(st, l); if (!pend.length) return false;
  const low = text.toLowerCase();
  if (pend.some((x) => x.answer.length > 6 && low.includes(x.answer.toLowerCase().replace(/[.]$/, '')))) return true;
  try {
    const r = await llmChat([
      { role: 'system', content: 'You are a strict checker. Given quiz questions with their correct answers and a tutor reply to a student, say whether the reply states or clearly gives away the correct answer to any of the questions. Explaining the idea without naming the answer is fine. Reply with only YES or NO.' },
      { role: 'user', content: 'Questions and correct answers:\n' + pend.map((x) => `Q: ${x.stem}\nCorrect: ${x.answer}`).join('\n') + '\n\nTutor reply:\n' + text },
    ], { max_tokens: 5, temperature: 0, timeoutMs: 20000, models: FAST, user: st.id });
    return /^\s*yes/i.test(r.text);
  } catch { return false; }
}

export async function safeReply(st, make) {
  const l = lessonOf(st.aid);
  let t = await make('');
  for (let i = 0; i < 2 && await leaks(st, l, t); i++) t = await make('Your last reply gave away the answer to a quiz question. Rewrite it without stating or hinting at the final value, option or conclusion; explain only the underlying idea and ask the student a guiding question.');
  if (await leaks(st, l, t)) t = 'Let us think about it step by step. What is the first thing that changes when you move the controls or re-read the last paragraph? Try that and tell me what you notice.';
  return t;
}

export const helperAnswer = (st, who, bid, text) => safeReply(st, (extra) => helperAnswerRaw(st, who, bid, text, extra));

export function dropMember(id, name) {
  const st = getRoom(id); if (!st || !st.members || !st.members[name]) return false;
  delete st.members[name]; save(st); return true;
}

export function pruneGhostMembers() {
  let n = 0;
  for (const x of db.prepare('SELECT id, aid FROM rooms').all()) {
    const st = getRoom(x.id); if (!st || !st.members) continue;
    if (st.group) continue;
    const names = Object.keys(st.members); if (names.length < 2) continue;
    const seen = new Set(db.prepare('SELECT DISTINCT student FROM events WHERE aid=?').all(x.aid).map((e) => e.student));
    const keep = names.filter((m) => seen.has(m)); if (!keep.length) continue;
    for (const m of names) if (!seen.has(m)) { delete st.members[m]; n++; }
    if (keep.length !== names.length) save(st);
  }
  return n;
}
