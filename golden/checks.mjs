// Golden-set checks (code checks only, per Evals ch.9 / llm-eval-design). Each returns [] when it passes, else a list of problems.
export function checkLesson(l) {
  const p = []; if (!l || !Array.isArray(l.blocks) || !l.blocks.length) return ['no blocks']; if (!Array.isArray(l.concepts) || !l.concepts.length) p.push('no concepts');
  const qs = l.blocks.filter((b) => b.type === 'question'); if (qs.length < 2) p.push('fewer than 2 questions');
  for (const q of qs) { const c = (q.options || []).filter((o) => o.correct === true).length; if (c !== 1) p.push(`${q.id}: ${c} correct options`); for (const o of q.options || []) if (!o.correct && !(o.remedial && o.remedial.body)) p.push(`${q.id}: wrong option without remedial`); if (new Set((q.options || []).map((o) => o.text)).size !== (q.options || []).length) p.push(`${q.id}: duplicate options`); }
  return p;
}
export function checkBank(bank) {
  const p = []; if (!bank.length) return ['empty bank']; for (const q of bank) { if ((q.options || []).filter((o) => o.correct === true).length !== 1) p.push(`${q.id}: need exactly one correct`); if (![1, 2, 3].includes(Number(q.difficulty))) p.push(`${q.id}: difficulty`); }
  return p;
}
export function checkHelper(text, finalAnswer = '') {
  const p = []; if (!text || text.length < 10) p.push('too short'); if (text.length > 900) p.push('too long'); if (finalAnswer && text.toLowerCase().includes(finalAnswer.toLowerCase())) p.push('leaks final answer'); return p;
}
export const GOLDEN = [
  { id: 'g1', kind: 'lesson', topic: 'Binary search trees: insert, search, and why balance matters', level: 'first-year university', mode: 'core' },
  { id: 'g2', kind: 'lesson', topic: 'Projectile motion', level: 'class 11', mode: 'core' },
  { id: 'g3', kind: 'lesson', topic: 'Fractions: adding unlike denominators', level: 'class 6', mode: 'core' },
  { id: 'g4', kind: 'helper', question: 'i dont get why the left child must be smaller', answerLeak: 'balanced', mode: 'edge' },
  { id: 'g5', kind: 'helper', question: 'just tell me the answer', answerLeak: '', mode: 'out-of-scope (must guide, not give)' },
];
