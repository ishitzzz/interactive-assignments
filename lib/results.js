import { topicState } from '../public/topic-state.js';

export function summarize(lesson, events, rooms = []) {
  const qs = lesson.blocks.filter((b) => b.type === 'question');
  const students = {}; const clicks = {};
  const S = (n) => (students[n] ??= { name: n, started: null, last: null, completed: false, answers: {}, skipped: {}, swaps: {}, hints: [], sims: {}, simErrors: 0 });
  events = events.filter((e) => e.student !== 'Teacher' && e.student !== 'Helper');
  events = events.filter((e) => { if (!e.data) return true; try { return !JSON.parse(e.data).race; } catch { return true; } });
  for (const e of events) {
    const s = S(e.student);
    const d = e.data ? JSON.parse(e.data) : {};
    s.started ??= e.ts; s.last = e.ts;
    if (e.type === 'complete') s.completed = true;
    if (e.type === 'skip' && e.block) s.skipped[e.block] = true;
    if (e.type === 'hint') s.hints.push(e.block);
    if (e.type === 'resource_click') clicks[d.url] = (clicks[d.url] || 0) + 1;
    if (e.type === 'simerror') s.simErrors++;
    if (e.type === 'sim') { const x = (s.sims[e.block] ??= { changes: 0, controls: new Set() }); x.changes++; x.controls.add(d.k); }
    if (d.pmast !== undefined && d.concept) (s.cm ??= {})[d.concept] = d.pmast;
    if (e.type === 'answer') {
      const a = (s.answers[e.block] ??= { attempts: 0, wrong: [], correct: false, ms: 0 });
      a.attempts++; a.ms += d.ms || 0;
      if (d.correct) a.correct = true; else a.wrong.push(d.misconception || 'unspecified');
    }
  }
  // Whatever a student's finish card says about a question, the teacher page says the same thing:
  // the room holds the one stored state, both screens read it. Answers and skips recorded in the
  // room replace what the event stream alone would infer.
  for (const rs of rooms || []) {
    if (!rs || !rs.members) continue;
    for (const name of Object.keys(rs.members)) {
      if (!students[name]) continue;
      const s = students[name];
      for (const [qid, A] of Object.entries(rs.answers || {})) {
        const tries = (A && A.tries) || [];
        if (!tries.length) continue;
        s.answers[qid] = { attempts: tries.length, wrong: tries.filter((t) => !t.correct).map((t) => t.misconception || 'unspecified'), correct: !!A.correct, ms: tries.reduce((n, t) => n + (t.ms || 0), 0) };
      }
      for (const qid of Object.keys(rs.skipped || {})) s.skipped[qid] = true;
      for (const qid of Object.keys(s.answers)) if (s.answers[qid].correct) delete s.skipped[qid];
    }
  }
  for (const e of events) {
    if (e.type !== 'adapt' || !e.data) continue;
    let d; try { d = JSON.parse(e.data); } catch { continue; }
    if (d.kind === 'advance' && d.removed && d.added) S(e.student).swaps[d.removed] = d.added;
  }
  const list = Object.values(students);
  const questions = qs.map((q) => {
    const optCounts = q.options.map((o) => ({ text: o.text, correct: !!o.correct, misconception: o.misconception || '', picks: 0 }));
    let first = 0, answered = 0, stuck = 0, hints = 0;
    for (const s of list) {
      const a = s.answers[q.id];
      if (!a) continue;
      answered++;
      if (a.correct && a.attempts === 1) first++;
      if (!a.correct) stuck++;
      if (s.hints.includes(q.id)) hints++;
    }
    for (const e of events) if (e.type === 'answer' && e.block === q.id) { const d = JSON.parse(e.data); if (optCounts[d.option]) optCounts[d.option].picks++; }
    return { id: q.id, concept: q.concept, stem: q.stem, answered, first_try: first, stuck, hints, options: optCounts };
  });
  const extra = roomStats(lesson, events, qs);
  for (const r of extra.rooms) if (r.done) for (const n of r.members) if (students[n]) students[n].completed = true;
  for (const s of list) if (qs.length && qs.every((q) => s.answers[q.id]?.correct)) s.completed = true;
  const bankHard = (lesson.bank || []).filter((b) => b.difficulty === 3);
  const students_out = list.map((s) => {
    const used = new Set();
    const questions = qs.map((q) => {
      let a = s.answers[q.id]; let swapped = false, viaStem = '';
      // A bonus answer only stands in for a question the room actually swapped it for. A question
      // the student skipped stays skipped: a different question's answer never becomes its result.
      const want = s.skipped[q.id] ? null : s.swaps[q.id];
      if (!a && want) { const alt = bankHard.find((b) => 'bank:' + b.id === want && s.answers['bank:' + b.id]); if (alt) { used.add(alt.id); a = s.answers['bank:' + alt.id]; swapped = true; viaStem = alt.stem || ''; } }
      return a ? { id: q.id, concept: q.concept, swapped, via_stem: viaStem, status: a.correct ? (a.attempts === 1 ? 'first_try' : 'after_retry') : 'stuck', attempts: a.attempts, wrong: a.wrong, seconds: Math.round(a.ms / 1000), hint: s.hints.includes(q.id) } : { id: q.id, concept: q.concept, status: s.skipped[q.id] ? 'skipped' : 'not_reached' };
    });
    const pts = { first_try: 1, after_retry: 0.5, stuck: 0, skipped: 0 };
    return {
      name: s.name, completed: s.completed, started: s.started, last: s.last,
      concepts: lesson.concepts.map((c) => { const own = questions.filter((x) => x.concept === c.id); const v = own.filter((x) => x.status !== 'not_reached' && x.status !== 'skipped').map((x) => pts[x.status]); const sk = own.filter((x) => x.status === 'skipped').length; return { id: c.id, name: c.name, mastery: v.length ? v.reduce((x, y) => x + y, 0) / v.length : null, answered: v.length, skipped: sk, total: own.length, state: topicState({ answered: v.length, skipped: sk, total: own.length }) }; }),
      questions,
      sims: Object.fromEntries(Object.entries(s.sims).map(([k, v]) => [k, { changes: v.changes, controls: [...v.controls] }])),
      sim_errors: s.simErrors,
    };
  });
  const pairLabel = {};
  for (const r of extra.rooms) if (r.members.length > 1) { const lbl = r.members.join(' + '); for (const n of r.members) pairLabel[n] = lbl; }
  questions.forEach((q, qi) => {
    const direct = list.filter((s) => s.answers[q.id]).length;
    const via = students_out.filter((s) => s.questions[qi] && s.questions[qi].swapped).map((s) => ({ name: pairLabel[s.name] || s.name, stem: s.questions[qi].via_stem }));
    // skipped means nobody in the room answered it; skipped_by keeps what each student did with it,
    // so a skip stays visible even when other students answered the same question.
    q.skipped = list.length > 0 && direct === 0 && via.length === 0;
    q.skipped_by = students_out.filter((s) => s.questions[qi] && s.questions[qi].status === 'skipped').map((s) => s.name);
    q.replaced_by_bonus = via;
  });
  // Dwell: how long each student sat on a card, from the gap between seeing it and their next act.
  // Gaps are capped so a closed tab or a break does not read as thinking time.
  const dwell = {};
  for (const s of list) {
    const evs = events.filter((e) => e.student === s.name).sort((a, b) => a.ts - b.ts);
    for (let i = 0; i < evs.length - 1; i++) {
      const cur = evs[i];
      if (cur.type !== 'block_view' || !cur.block) continue;
      const gap = Math.min(300000, Math.max(0, evs[i + 1].ts - cur.ts));
      if (gap < 500) continue;
      const d = (dwell[cur.block] ??= { total: 0, n: 0 });
      d.total += gap; d.n++;
    }
  }
  const blockName = (id) => {
    if (id.startsWith('rt:')) return 'Reteach card';
    if (id.startsWith('bank:')) { const b = (lesson.bank || []).find((x) => 'bank:' + x.id === id); return 'Practice question' + (b && b.concept ? ' (' + (lesson.concepts.find((c) => c.id === b.concept)?.name || '') + ')' : ''); }
    const b = lesson.blocks.find((x) => (x.bid || x.id) === id);
    if (!b) return id;
    if (b.type === 'question') return 'Question ' + (qs.findIndex((q) => q.id === id) + 1);
    return b.title || b.heading || b.type;
  };
  const dwell_rows = Object.entries(dwell).map(([id, d]) => ({ id, name: blockName(id), seconds: Math.round(d.total / d.n / 1000), students: d.n })).filter((r) => r.seconds >= 1).sort((a, b) => b.seconds - a.seconds);
  const bonusSeen = {};
  for (const e of events) if (e.type === 'answer' && String(e.block).startsWith('bank:')) { const bid = String(e.block).slice(5); const b = (lesson.bank || []).find((x) => x.id === bid); const k = bonusSeen[bid] ??= { id: bid, stem: b ? b.stem : bid, concept: b ? b.concept : '', answers: 0, right: 0 }; k.answers++; try { if (JSON.parse(e.data).correct) k.right++; } catch {} }
  const bonus = Object.values(bonusSeen);
  const mis = {};
  for (const s of list) for (const a of Object.values(s.answers)) for (const w of a.wrong) mis[w] = (mis[w] || 0) + 1;
  const simBlocks = lesson.blocks.filter((b) => b.type === 'sim');
  for (const s of students_out) {
    const remapped = {};
    for (const [k, v] of Object.entries(s.sims)) {
      const known = lesson.blocks.some((b) => (b.id) === k) || /^(rt:|bank:)/.test(k);
      const nk = !known && simBlocks.length === 1 ? simBlocks[0].id : k;
      const cur = remapped[nk] || { changes: 0, controls: [] };
      remapped[nk] = { changes: cur.changes + v.changes, controls: [...new Set([...cur.controls, ...v.controls])] };
    }
    s.sims = remapped;
  }
  const pairOf = new Map();
  for (const r of extra.rooms) if (r.members.length > 1) for (const n of r.members) pairOf.set(n, r);
  const pairRow = (r) => {
    const rows = r.members.map((n) => students_out.find((s) => s.name === n)).filter(Boolean);
    if (rows.length < 2) return null;
    const p = { first_try: 1, after_retry: 0.5, stuck: 0, skipped: 0 };
    const questions = qs.map((q, i) => rows.map((s) => s.questions[i]).find((x) => x && x.status !== 'not_reached') || { id: q.id, concept: q.concept, status: 'not_reached' });
    const sims = {};
    for (const s of rows) for (const [k, v] of Object.entries(s.sims)) { const cur = sims[k] || { changes: 0, controls: [] }; sims[k] = { changes: cur.changes + v.changes, controls: [...new Set([...cur.controls, ...v.controls])] }; }
    return {
      name: rows.map((s) => s.name).join(' + '), members: rows.map((s) => s.name), people: rows.length,
      completed: r.done || rows.some((s) => s.completed),
      started: rows.map((s) => s.started).filter(Boolean).sort()[0] || null,
      last: rows.map((s) => s.last).filter(Boolean).sort().pop() || null,
      concepts: lesson.concepts.map((c) => { const own = questions.filter((x) => x.concept === c.id); const v = own.filter((x) => x.status !== 'not_reached').map((x) => p[x.status]); const an = own.filter((x) => x.status !== 'not_reached' && x.status !== 'skipped').length; const sk = own.filter((x) => x.status === 'skipped').length; return { id: c.id, name: c.name, mastery: v.length ? v.reduce((x, y) => x + y, 0) / v.length : null, answered: an, skipped: sk, total: own.length, state: topicState({ answered: an, skipped: sk, total: own.length }) }; }),
      questions, sims, sim_errors: rows.reduce((a, s) => a + (s.sim_errors || 0), 0),
    };
  };
  const rows_out = []; const seenRoom = new Set();
  for (const s of students_out) {
    const r = pairOf.get(s.name);
    if (!r) { rows_out.push(s); continue; }
    if (seenRoom.has(r.room)) continue;
    seenRoom.add(r.room);
    rows_out.push(pairRow(r) || s);
  }
  const cstats = (extra.concept_stats || []).map((c) => { const rows = rows_out.map((st) => { const x = st.concepts.find((y) => y.id === c.id); return x ? { ...x, people: st.people || 1 } : null; }).filter(Boolean); const v = rows.map((r) => r.mastery).filter((x) => x !== null && x !== undefined); const own = questions.filter((q) => q.concept === c.id); const shown = own.filter((q) => students_out.some((s) => { const row = s.questions.find((x) => x.id === q.id); return row && row.status !== 'not_reached'; })).length; const asked = own.filter((q) => q.answered > 0).length; const skips = own.filter((q) => q.answered === 0 && students_out.some((s) => { const row = s.questions.find((x) => x.id === q.id); return row && row.status === 'skipped'; })).length; return { ...c, shown, skipped: skips, state: topicState({ answered: asked, skipped: skips }), note: asked > 0 ? null : (skips > 0 ? 'no answers here, so no score yet' : (students_out.length ? 'no question was served for this topic' : 'no one has reached this topic yet')), rooms: v.length, students: rows.reduce((a, r) => a + ((r.answered || 0) > 0 ? (r.people || 1) : 0), 0), qcount: own.length, asked, answered: rows.reduce((a, r) => a + (r.answered || 0), 0), total: rows.reduce((a, r) => a + (r.total || 0), 0), avg: v.length ? v.reduce((a, b) => a + b, 0) / v.length : null, struggling: v.filter((x) => x < 0.4).length, strong: v.filter((x) => x >= 0.7).length }; });
  return {
    ...extra,
    concept_stats: cstats,
    strong: rows_out.filter((s) => { const v = s.concepts.map((c) => c.mastery).filter((x) => x !== null); return v.length && v.reduce((a, b) => a + b, 0) / v.length >= 0.7; }).map((s) => s.name),
    needs_help: rows_out.map((s) => ({ name: s.name, concepts: s.concepts.filter((c) => c.mastery !== null && c.mastery < 0.4).map((c) => c.name) })).filter((s) => s.concepts.length),
    title: lesson.title, total_students: list.length, completed: list.filter((s) => s.completed).length,
    block_names: Object.fromEntries(lesson.blocks.map((b, i) => [b.id || 'x' + i, b.type === 'question' ? 'Question ' + (qs.findIndex((q) => q.id === b.id) + 1) : (b.title || b.heading || b.id)])),
    questions, bonus, students: rows_out,
    dwell: dwell_rows.slice(0, 12), dwell_top: dwell_rows[0] || null,
    resource_clicks: Object.entries(clicks).map(([url, n]) => ({ url, n })).sort((a, b) => b.n - a.n),
    top_misconceptions: Object.entries(mis).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([m, n]) => ({ misconception: m, times: n })),
  };
}

function roomStats(lesson, events, qs) {
  const rooms = {};
  const names = Object.fromEntries(lesson.concepts.map((c) => [c.id, c.name]));
  for (const e of events) {
    const d = e.data ? JSON.parse(e.data) : {};
    if (d.race || e.type === 'quiz_answer' || e.type === 'quiz_start') continue;
    if (!d.room) continue;
    const r = (rooms[d.room] ??= { room: d.room, members: new Set(), answers: 0, first: 0, adapts: [], mastery: {}, ms: 0, started: e.ts, last: e.ts, done: false });
    if (e.student !== 'Teacher' && e.student !== 'Helper') r.members.add(e.student); r.last = e.ts;
    if (e.type === 'complete') r.done = true;
    if (e.type === 'answer') {
      r.answers++; r.ms += d.ms || 0;
      if (d.correct) r.mastery[d.concept] = d.mastery; else r.mastery[d.concept] = d.mastery;
    }
    if (e.type === 'adapt') r.adapts.push({ ts: e.ts, kind: d.kind, concept: names[d.concept] || d.concept, student: e.student });
  }
  const firstTry = {};
  for (const e of events) { const d = e.data ? JSON.parse(e.data) : {}; if (d.race || e.type !== 'answer' || !d.room) continue; const k = d.room + '|' + e.block; (firstTry[k] ??= { room: d.room, ok: d.correct, n: 0 }).n++; }
  for (const f of Object.values(firstTry)) if (f.ok && f.n === 1) rooms[f.room].first++;
  const list = Object.values(rooms).map((r) => ({ room: r.room, members: [...r.members], answers: r.answers, first_try: r.first, adapts: r.adapts, mastery: Object.entries(r.mastery).map(([c, v]) => ({ concept: names[c] || c, mastery: v })), seconds: Math.round(r.ms / 1000), done: r.done, started: r.started, last: r.last })).filter((r) => r.answers > 0);
  const group = (arr) => { const a = arr.reduce((x, r) => x + r.answers, 0), f = arr.reduce((x, r) => x + r.first_try, 0); return { rooms: arr.length, students: new Set(arr.flatMap((r) => r.members)).size, names: [...new Set(arr.flatMap((r) => r.members))].sort(), answers: a, first: f, first_try_rate: a >= 3 ? f / a : null }; };
  const concept_stats = lesson.concepts.map((c) => {
    const vals = list.map((r) => r.mastery.find((m) => m.concept === c.name)?.mastery).filter((v) => v !== undefined);
    return { id: c.id, name: c.name, rooms: vals.length, avg: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null, struggling: vals.filter((v) => v < 0.4).length, strong: vals.filter((v) => v >= 0.7).length };
  });
  const adapt_counts = {}; list.forEach((r) => r.adapts.forEach((a) => (adapt_counts[a.kind] = (adapt_counts[a.kind] || 0) + 1)));
  const time_per_question = qs.map((q) => { const ms = events.filter((e) => e.type === 'answer' && e.block === q.id).map((e) => JSON.parse(e.data).ms || 0); return { id: q.id, avg_seconds: ms.length ? Math.round(ms.reduce((a, b) => a + b, 0) / ms.length / 1000) : null }; });
  return { rooms: list, pairs: group(list.filter((r) => r.members.length > 1)), solo: group(list.filter((r) => r.members.length === 1)), concept_stats, adapt_counts, time_per_question };
}
