import { db, newId } from './db.js';
import { generateViz } from './generate.js';
import { chat as llmChat, FAST } from './llm.js';

db.exec(`CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY, aid TEXT NOT NULL, state TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);`);

db.exec(`CREATE TABLE IF NOT EXISTS challenges(code TEXT PRIMARY KEY, aid TEXT NOT NULL, minutes INTEGER NOT NULL, creator TEXT, created_at INTEGER NOT NULL);`);
export function makeChallenge(aid, minutes, creator) { const code = newId(3); db.prepare('INSERT INTO challenges(code,aid,minutes,creator,created_at) VALUES(?,?,?,?,?)').run(code, aid, Math.max(2, Math.min(60, Math.round(minutes) || 10)), String(creator || '').slice(0, 40), Date.now()); return getChallenge(code); }
export const getChallenge = (code) => db.prepare('SELECT * FROM challenges WHERE code=?').get(code);
function scoreOf(st, l) {
  const bm = new Map(l.blocks.map((b) => [b.bid, b])); let pts = 0, right = 0, total = 0;
  for (const [qid, A] of Object.entries(st.answers || {})) { if (!bm.has(qid) || bm.get(qid).type !== 'question') continue; if (A.correct) { right++; pts += A.tries.length === 1 ? 100 : 40; } }
  total = l.blocks.filter((b) => b.type === 'question').length;
  for (const sc of Object.values(st.viz_done || {})) pts += Math.round(sc * 60);
  const lim = (st.ch?.minutes || 10) * 60000; const end = st.finAt || Math.min(Date.now(), st.t0 + lim); const el = Math.max(0, end - st.t0);
  if (st.finAt) pts += Math.round(Math.max(0, (lim - el) / lim) * 100);
  return { points: pts, right, total, seconds: Math.round(el / 1000), done: !!st.finAt };
}
export function leaderboard(code) {
  const c = getChallenge(code); if (!c) return null; const l = lessonOf(c.aid);
  const rows = db.prepare('SELECT state FROM rooms WHERE aid=?').all(c.aid).map((x) => JSON.parse(x.state)).filter((s) => s.ch?.code === code).map((s) => ({ name: Object.keys(s.members)[0] || '?', over: Date.now() > s.t0 + c.minutes * 60000, ...scoreOf(s, l) }));
  rows.sort((a, b) => b.points - a.points || a.seconds - b.seconds);
  return { code, aid: c.aid, minutes: c.minutes, creator: c.creator, rows };
}
const cache = new Map();
const subs = new Map();
const online = new Map();

export const lessonOf = (aid) => {
  const r = db.prepare('SELECT lesson FROM assignments WHERE id=?').get(aid);
  if (!r?.lesson) return null;
  const l = JSON.parse(r.lesson);
  l.blocks.forEach((b, i) => { b.bid = b.id || 'x' + i; });
  (l.bank || []).forEach((b) => { b.bid = 'bank:' + b.id; });
  return l;
};

const blockMap = (l) => { const m = new Map(); [...l.blocks, ...(l.bank || [])].forEach((b) => m.set(b.bid, b)); return m; };

export function createRoom(aid, ch) {
  const l = lessonOf(aid); if (!l) return null;
  const id = newId(3);
  const st = { id, aid, seq: l.blocks.map((b) => b.bid), idx: 0, answers: {}, mastery: Object.fromEntries(l.concepts.map((c) => [c.id, 0.45])), extras: {}, challenged: {}, adapt: [], members: {}, controls: {}, simctl: {}, board: { notes: '', strokes: [], stickies: [] }, rt: {}, ch: ch || null, t0: Date.now() };
  save(st, true);
  return st;
}

function save(st, insert) {
  cache.set(st.id, st);
  const now = Date.now();
  if (insert) db.prepare('INSERT INTO rooms(id,aid,state,created_at,updated_at) VALUES(?,?,?,?,?)').run(st.id, st.aid, JSON.stringify(st), now, now);
  else db.prepare('UPDATE rooms SET state=?, updated_at=? WHERE id=?').run(JSON.stringify(st), now, st.id);
}

export function getRoom(id) {
  if (cache.has(id)) return cache.get(id);
  const r = db.prepare('SELECT state FROM rooms WHERE id=?').get(id);
  if (!r) return null;
  const st = JSON.parse(r.state); cache.set(id, st); return st;
}

const clamp = (x) => Math.max(0.02, Math.min(0.98, x));
const bumpP = (st, name, c, delta) => { const pm = ((st.pm ??= {})[name] ??= {}); pm[c] = clamp((pm[c] ?? 0.45) + delta); return pm[c]; };
const pubQ = (b, bid) => ({ bid, type: 'question', concept: b.concept, difficulty: b.difficulty, stem: b.stem, options: b.options.map((o) => ({ text: o.text })) });

export function viewOf(st) {
  const l = lessonOf(st.aid);
  const bm = blockMap(l);
  const blocks = st.seq.map((id) => {
    if (id.startsWith('rt:')) { const rt = st.rt[id]; return { bid: id, type: 'reteach', concept: rt.concept, title: rt.title, body: rt.body, resources: rt.resources, extra: true, viz: rt.viz || null, pending: !!rt.pending }; }
    const b = bm.get(id);
    if (b.type === 'question') return { bid: id, type: 'question', concept: b.concept, difficulty: b.difficulty, extra: id.startsWith('bank:'), stem: b.stem, hint: b.hint, hint_after_seconds: b.hint_after_seconds, options: b.options.map((o) => ({ text: o.text })) };
    return { ...b };
  });
  const names = Object.fromEntries(l.concepts.map((c) => [c.id, c.name]));
  return {
    id: st.id, aid: st.aid, simctl: st.simctl || {}, viz: st.viz || {}, ch: st.ch ? { ...st.ch, t0: st.t0, fin: st.finAt || null, now: Date.now() } : null, pm: st.pm || {}, pc: Object.fromEntries(Object.entries(st.pc || {}).map(([m, arr]) => [m, arr.map((x) => ({ ...x, q: bm.get(x.qid) ? pubQ(bm.get(x.qid), x.qid) : null }))])), title: l.title, summary: l.summary, idx: st.idx, blocks, answers: st.answers, controls: st.controls, board: st.board,
    concepts: l.concepts.map((c) => ({ id: c.id, name: c.name, mastery: st.mastery[c.id] })), names, adapt: st.adapt.slice(-20),
    chat: (st.chat || []).slice(-100), members: Object.keys(st.members).map((n) => ({ name: n, online: (online.get(st.id)?.get(n) || 0) > 0 })),
  };
}

export function subscribe(st, name, res) {
  if (!subs.has(st.id)) subs.set(st.id, new Set());
  subs.get(st.id).add(res);
  const o = online.get(st.id) || new Map(); online.set(st.id, o); o.set(name, (o.get(name) || 0) + 1);
  res.on('close', () => { subs.get(st.id)?.delete(res); o.set(name, (o.get(name) || 1) - 1); broadcast(st); });
  broadcast(st);
}
export function sendTo(res, event, data) { res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); }
export function broadcast(st) { const v = viewOf(st); for (const r of subs.get(st.id) || []) sendTo(r, 'state', v); }
export function ephemeral(st, event, data) { for (const r of subs.get(st.id) || []) sendTo(r, event, data); }

export function join(st, name) {
  if (!st.members[name]) { st.members[name] = { joined: Date.now() }; save(st); }
  broadcast(st);
}

const pushAfter = (st, ids) => { st.seq.splice(st.idx + 1, 0, ...ids); };

// Returns {ok, error?, event?} where event describes a loggable thing for the stats.
export function act(st, name, a, log) {
  const l = lessonOf(st.aid); const bm = blockMap(l);
  const cur = st.seq[st.idx];
  if (st.ch && Date.now() > st.t0 + st.ch.minutes * 60000 && ['answer', 'next', 'pcanswer', 'vizres'].includes(a.type)) { if (!st.finAt) { st.finAt = st.t0 + st.ch.minutes * 60000; save(st); broadcast(st); } return { error: 'time is up' }; }
  if (a.type === 'answer') {
    const q = bm.get(a.qid); if (!q || q.type !== 'question' || !st.seq.includes(a.qid)) return { error: 'bad question' };
    const o = q.options[a.option]; if (!o) return { error: 'bad option' };
    const A = (st.answers[a.qid] ??= { tries: [], correct: false, feedback: [] });
    if (A.correct) return { error: 'already solved' };
    if (A.tries.some((t) => t.option === a.option)) return { error: 'already tried' };
    const first = A.tries.length === 0;
    A.tries.push({ option: a.option, by: name, correct: !!o.correct, ms: a.ms || 0 });
    A.feedback.push({ by: name, option: a.option, correct: !!o.correct, remedial: o.correct ? null : o.remedial, explanation: o.correct ? q.explanation : null });
    A.correct = !!o.correct;
    const c = q.concept; const w = q.difficulty === 3 ? 1.2 : q.difficulty === 1 ? 0.7 : 1;
    const before = st.mastery[c];
    st.mastery[c] = clamp(before + (o.correct ? (first ? 0.28 : 0.1) * w : -0.18));
    const pmv = bumpP(st, name, c, o.correct ? (first ? 0.28 : 0.1) * w : -0.18);
    log('answer', a.qid, { option: a.option, correct: !!o.correct, ms: a.ms, misconception: o.misconception || '', room: st.id, concept: c, mastery: st.mastery[c], pmast: pmv });
    const others = Object.keys(st.members).filter((m) => m !== name);
    if (o.correct && others.length && !a.qid.startsWith('bank:')) {
      st.pc ??= {}; st.pcUsed ??= {};
      for (const m of others) {
        if ((st.pc[m] || []).some((x) => !x.done)) continue;
        const used = (st.pcUsed[m] ??= []);
        if (used.filter((x) => x.startsWith(c + '|')).length >= 2) continue;
        const cand = (l.bank || []).find((b) => b.concept === c && b.difficulty <= (q.difficulty || 2) && !used.includes(c + '|' + b.bid) && !st.seq.includes(b.bid));
        if (!cand) continue;
        used.push(c + '|' + cand.bid); (st.pc[m] ??= []).push({ qid: cand.bid, concept: c, from: name, done: false });
      }
    }
    const isBase = !a.qid.startsWith('bank:');
    if (!o.correct && first && (st.extras[c] || 0) < 2) {
      st.extras[c] = (st.extras[c] || 0) + 1;
      const used = new Set(st.seq);
      const easier = (l.bank || []).find((b) => b.concept === c && b.difficulty < q.difficulty && !used.has(b.bid)) || (l.bank || []).find((b) => b.concept === c && b.difficulty === 1 && !used.has(b.bid));
      const rid = `rt:${c}:${st.extras[c]}`;
      const concept = l.concepts.find((x) => x.id === c);
      const res = db.prepare('SELECT data FROM resources WHERE aid=? AND qid=?').get(st.aid, 'c:' + c);
      st.rt[rid] = { concept: c, title: 'Let us look at ' + concept.name + ' another way', body: concept.reteach.body, resources: res ? JSON.parse(res.data).items.slice(0, 3) : [], pending: process.env.IA_NO_OTF ? false : true, viz: null };
      if (st.rt[rid].pending) generateViz(l, concept, q.stem, o.misconception).then((v) => { st.rt[rid].viz = v; log('adapt', a.qid, { kind: 'viz', concept: c, room: st.id, title: v.title }); st.adapt.push({ ts: Date.now(), concept: c, kind: 'viz', note: `Built a new visualization for ${name}: ${v.title}.` }); }).catch((e) => console.warn('[otf]', e.message)).finally(() => { st.rt[rid].pending = false; save(st); broadcast(st); });
      const ids = [rid]; if (easier) ids.push(easier.bid);
      pushAfter(st, ids);
      st.adapt.push({ ts: Date.now(), concept: c, kind: 'support', note: `${name} missed a question on ${concept.name}. Added a different explanation${easier ? ' and an easier question' : ''}.` });
      log('adapt', a.qid, { kind: 'support', concept: c, added: ids, room: st.id });
    }
    if (o.correct && first && isBase && st.mastery[c] >= 0.7 && !st.challenged[c]) {
      const later = st.seq.findIndex((id, i) => i > st.idx && id !== a.qid && bm.get(id)?.type === 'question' && bm.get(id).concept === c && !id.startsWith('bank:') && !st.answers[id]);
      if (later >= 0) {
        st.challenged[c] = true;
        const used = new Set(st.seq);
        const hard = (l.bank || []).find((b) => b.concept === c && b.difficulty === 3 && !used.has(b.bid));
        const removed = st.seq.splice(later, 1)[0];
        if (hard) st.seq.splice(later, 0, hard.bid);
        const cn = l.concepts.find((x) => x.id === c).name;
        st.adapt.push({ ts: Date.now(), concept: c, kind: 'advance', note: `${name} showed strong understanding of ${cn}. ${hard ? 'Swapped a repeat question for a harder one.' : 'Skipped a repeat question.'}` });
        log('adapt', a.qid, { kind: 'advance', concept: c, removed, added: hard ? hard.bid : null, room: st.id });
      }
    }
  } else if (a.type === 'next') {
    const b = bm.get(cur);
    if (b?.type === 'question' && !st.answers[cur]?.correct) return { error: 'answer the question first' };
    if (st.idx < st.seq.length) st.idx++;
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
    bumpP(st, name, c, sc >= 0.7 ? 0.15 : sc >= 0.4 ? 0.05 : -0.1); log('game', a.bid, { score: sc, room: st.id, concept: c, mastery: st.mastery[c], pmast: st.pm[name][c] });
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
  } else return { error: 'unknown action' };
  save(st); broadcast(st);
  return { ok: true };
}

export const persistRoom = (st) => save(st, false);

export async function helperReply(st, question) {
  const l = lessonOf(st.aid);
  const ctx = l ? `Lesson: ${l.title || ''}. ${l.summary || ''}\nConcepts: ${(l.concepts || []).map((c) => c.name).join(', ')}` : '';
  const recent = (st.chat || []).slice(-8).filter((m) => !m.bot).map((m) => `${m.from}: ${m.text}`).join('\n');
  const r = await llmChat([
    { role: 'system', content: 'You are a friendly study helper inside a shared lesson chat for school students. Answer in at most 3 short sentences. Give a hint or explanation. Never give the final answer to a question in the lesson, nudge instead. Plain text, no markdown.' },
    { role: 'user', content: `${ctx}\n\nRecent chat:\n${recent}\n\nQuestion: ${question.slice(0, 400)}` },
  ], { max_tokens: 300, temperature: 0.5, timeoutMs: 40000, models: FAST });
  return r.text.trim().slice(0, 600);
}

const blockText = (b) => {
  if (!b) return '';
  if (b.type === 'question') return `Question: ${b.stem}\nOptions: ${(b.options || []).map((o) => o.text).join(' | ')}`;
  if (b.type === 'text' || b.type === 'reteach') return `${b.heading || b.title || ''}\n${b.body || ''}`;
  if (b.type === 'sim') return `Simulation: ${b.title}. ${b.explore_prompt || ''}`;
  if (b.type === 'graph') return `Graph: ${b.title || ''}. ${b.caption || ''}`;
  return b.title || '';
};

export const looksConfused = (t) => /(did(n'?t| not)|do(n'?t| not)|can('?t| ?not)|still)\s+(understand|get|follow)|not (getting|following)|explain.*(better|simpl|again)|confus|i'?m lost|no idea what/i.test(t);

export async function explainSimpler(st, who, bid, note) {
  const l = lessonOf(st.aid); const bm = blockMap(l);
  const b = bm.get(bid) || bm.get(st.seq[st.idx]);
  const A = b ? st.answers[b.bid] : null;
  const wrong = (A?.tries || []).filter((t) => !t.correct).map((t) => b.options?.[t.option]?.text).filter(Boolean);
  const concept = b?.concept ? (l.concepts || []).find((c) => c.id === b.concept)?.name : '';
  const prior = (l.blocks || []).filter((x) => x.type === 'text' && (!b?.concept || x.concept === b.concept)).slice(0, 2).map(blockText).join('\n');
  const r = await llmChat([
    { role: 'system', content: 'You are a kind tutor. A school student said they did not understand. Re-explain the idea much more simply in at most 5 short sentences: use plain words, one everyday example from daily life, and one tiny step the student can try. If they chose wrong answers, say gently why those are tempting but not right. Never state the final answer to a question, guide to it. Start directly with the explanation, no greeting. Plain text, no markdown headings.' },
    { role: 'user', content: `Lesson: ${l.title || ''}\nConcept: ${concept || ''}\nWhat the student is looking at:\n${blockText(b)}\n${prior ? 'Lesson text on it:\n' + prior + '\n' : ''}${wrong.length ? 'Wrong answers chosen so far: ' + wrong.join('; ') + '\n' : ''}${note ? 'Student said: ' + note.slice(0, 300) + '\n' : ''}Student name: ${who}` },
  ], { max_tokens: 420, temperature: 0.5, timeoutMs: 40000, models: FAST });
  return r.text.trim().slice(0, 900);
}
