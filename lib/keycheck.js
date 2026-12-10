import { PV } from './prompts.js';
import { chat, extractJson, FAST } from './llm.js';

const SYSTEM = `You are a careful teacher solving multiple choice questions. For each question pick the single best option. Return ONLY JSON: {"answers":[{"id":string,"pick":"A"}]}`;
const L = 'ABCDEFGH';

export const questionsOf = (lesson) => [...lesson.blocks.filter((b) => b.type === 'question'), ...(lesson.bank || [])];

async function solve(batch, level) {
  const user = (level ? `Level: ${level}\n\n` : '') + batch.map((q) => `id: ${q.id}\n${q.stem}\n${q.options.map((o, i) => `${L[i]}. ${o.text}`).join('\n')}`).join('\n\n');
  const { text } = await chat([{ role: 'system', content: SYSTEM }, { role: 'user', content: user }], { max_tokens: 1500, temperature: 0, models: FAST, kind: 'helper', timeoutMs: 40000, pv: PV.keys });
  const out = {};
  for (const a of extractJson(text).answers || []) { const i = L.indexOf(String(a.pick || '').trim().toUpperCase()[0]); if (a?.id && i >= 0) out[a.id] = i; }
  return out;
}

export function applyPicks(qs, picks) {
  let agree = 0, disputed = 0, unchecked = 0;
  for (const q of qs) {
    if (q.keycheck === 'approved') continue;
    // A question the generator already flagged stays flagged: this pass may add the option it
    // would have picked, but it never clears the mark the teacher is going to see.
    const wasDisputed = q.keycheck === 'disputed';
    const p = picks[q.id];
    if (p === undefined || !q.options[p]) { if (wasDisputed) { disputed++; continue; } q.keycheck = 'unchecked'; unchecked++; delete q.keyalt; continue; }
    if (q.options[p].correct === true) { if (wasDisputed) { disputed++; continue; } q.keycheck = 'agree'; agree++; delete q.keyalt; }
    else { q.keycheck = 'disputed'; q.keyalt = p; disputed++; }
  }
  return { agree, disputed, unchecked };
}

export async function verifyKeys(lesson) {
  const qs = questionsOf(lesson).filter((q) => q.keycheck !== 'approved' && Array.isArray(q.options));
  const picks = {};
  for (let i = 0; i < qs.length; i += 6) {
    try { Object.assign(picks, await solve(qs.slice(i, i + 6), lesson.level)); } catch (e) { console.warn('[keys] batch failed:', e.message); }
  }
  const r = applyPicks(qs, picks);
  if (qs.length && r.unchecked === qs.length) throw new Error('the checker could not solve any question');
  return r;
}

export function review(lesson, qid, action) {
  const q = questionsOf(lesson).find((x) => x.id === qid);
  if (!q) return null;
  if (action === 'switch') {
    if (!Number.isInteger(q.keyalt) || !q.options[q.keyalt]) return null;
    q.options.forEach((o, i) => {
      if (i === q.keyalt) { o.correct = true; } else { if (o.correct) o.remedial = { title: 'Look at this one again', body: 'Read the question once more and think about what it is really asking before you choose.' }; o.correct = false; }
    });
  }
  q.keycheck = 'approved'; delete q.keyalt;
  return q;
}
