export function summarize(lesson, events) {
  const qs = lesson.blocks.filter((b) => b.type === 'question');
  const students = {}; const clicks = {};
  const S = (n) => (students[n] ??= { name: n, started: null, last: null, completed: false, answers: {}, hints: [], sims: {}, simErrors: 0 });
  for (const e of events) {
    const s = S(e.student);
    const d = e.data ? JSON.parse(e.data) : {};
    s.started ??= e.ts; s.last = e.ts;
    if (e.type === 'complete') s.completed = true;
    if (e.type === 'hint') s.hints.push(e.block);
    if (e.type === 'resource_click') clicks[d.url] = (clicks[d.url] || 0) + 1;
    if (e.type === 'simerror') s.simErrors++;
    if (e.type === 'sim') { const x = (s.sims[e.block] ??= { changes: 0, controls: new Set() }); x.changes++; x.controls.add(d.k); }
    if (e.type === 'answer') {
      const a = (s.answers[e.block] ??= { attempts: 0, wrong: [], correct: false, ms: 0 });
      a.attempts++; a.ms += d.ms || 0;
      if (d.correct) a.correct = true; else a.wrong.push(d.misconception || 'unspecified');
    }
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
  const students_out = list.map((s) => ({
    name: s.name, completed: s.completed, started: s.started, last: s.last,
    questions: qs.map((q) => {
      const a = s.answers[q.id];
      return a ? { id: q.id, status: a.correct ? (a.attempts === 1 ? 'first_try' : 'after_retry') : 'stuck', attempts: a.attempts, wrong: a.wrong, seconds: Math.round(a.ms / 1000), hint: s.hints.includes(q.id) } : { id: q.id, status: 'not_reached' };
    }),
    sims: Object.fromEntries(Object.entries(s.sims).map(([k, v]) => [k, { changes: v.changes, controls: [...v.controls] }])),
    sim_errors: s.simErrors,
  }));
  const mis = {};
  for (const s of list) for (const a of Object.values(s.answers)) for (const w of a.wrong) mis[w] = (mis[w] || 0) + 1;
  return {
    title: lesson.title, total_students: list.length, completed: list.filter((s) => s.completed).length,
    questions, students: students_out,
    resource_clicks: Object.entries(clicks).map(([url, n]) => ({ url, n })).sort((a, b) => b.n - a.n),
    top_misconceptions: Object.entries(mis).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([m, n]) => ({ misconception: m, times: n })),
  };
}
