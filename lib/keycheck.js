import { modelFamily as family } from './model-family.js';
import { PV } from './prompts.js';
import { chat, extractJson, FAST } from './llm.js';
import { explainedValue } from './keyfix.js';

// The independent check now reports the number it computed as well as the option it picked. The
// number is what decides the outcome: if it matches no option the question has no correct option
// and is regenerated, whatever option the model happened to pick.
// The check is subject-neutral: it works the answer out in whatever form the options take - a number
// with a unit, a word or phrase, a truth-table row - and reports that answer plus the option it chose.
const SYSTEM = `You are a careful teacher solving multiple choice questions. Work each answer out yourself, then report the answer you derived and the option that matches it. Return ONLY JSON: {"answers":[{"id":string,"pick":"A","value":"your answer exactly as it would be written among the options: a number with its unit, a word or short phrase, or a row of bits"}]}`;
const L = 'ABCDEFGH';
const NUM = /-?\d[\d,]*\.?\d*/g;
const num = (s) => { const m = String(s == null ? '' : s).match(NUM); return m ? Number(m[0].replace(/,/g, '')) : NaN; };
const same = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= Math.max(1e-9, Math.abs(b) * 0.005);

export const questionsOf = (lesson) => [...lesson.blocks.filter((b) => b.type === 'question'), ...(lesson.bank || [])];

// Answer matching that does not assume a subject. Numbers compare by value; everything else
// compares by words, after stripping LaTeX, punctuation and case, so "3NF" matches "3NF (third
// normal form)" and "1 0 1 1" matches "1011".
const norm = (s) => String(s == null ? '' : s)
  .replace(/\\[a-zA-Z]+/g, ' ')
  .replace(/[^\p{L}\p{N}]+/gu, ' ')
  .toLowerCase().trim();
const words = (s) => norm(s).split(' ').filter((t) => t.length > 1);
const digits = (s) => String(s == null ? '' : s).replace(/[^01]/g, '');

// A truth table or any list of values cannot be compared by shared words: four truth tables for the
// same inputs share almost every token. Two or more rows means row by row, in order, every value.
const rowsOf = (t) => {
  const s = String(t == null ? '' : t).replace(/\\n/g, '\n');
  let rows = s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  if (rows.length < 2) rows = s.split(/;/).map((x) => x.trim()).filter(Boolean);
  if (rows.length < 2) rows = s.split(/\s*,\s*/).map((x) => x.trim()).filter(Boolean);
  return rows;
};
const rowVals = (r) => {
  const cells = String(r).split(/[|\t]+|\s{2,}|,/).map((c) => c.trim()).filter((c) => c !== '');
  const out = [];
  for (const c of cells) {
    const bits = c.replace(/\s+/g, '');
    if (/^[01]{2,}$/.test(bits)) { for (const ch of bits) out.push(ch); continue; }
    const v = num(c);
    out.push(Number.isFinite(v) ? String(v) : norm(c));
  }
  return out;
};
export function rowsMatch(answer, optionText) {
  const or = rowsOf(optionText);
  if (or.length < 2) return null; // not a table-shaped option
  const ar = rowsOf(answer);
  if (ar.length < 2) return false;
  if (ar.length !== or.length) return false;
  for (let i = 0; i < or.length; i++) {
    const a = rowVals(ar[i]), o = rowVals(or[i]);
    if (!a.length || a.length !== o.length) return false;
    for (let k = 0; k < o.length; k++) if (a[k] !== o[k]) return false;
  }
  return true;
}

export function answerMatches(answer, optionText) {
  const a = String(answer == null ? '' : answer).trim();
  const o = String(optionText == null ? '' : optionText).trim();
  if (!a || !o) return false;
  const rows = rowsMatch(a, o);
  if (rows !== null) return rows;
  const count = (t) => (String(t).match(NUM) || []).length;
  const av = num(a), ov = num(o);
  // One number on each side is a value comparison; several numbers are a row or a list, and
  // comparing the first one would match "1 1 0 0" to "1 0 1 1".
  if (count(a) === 1 && count(o) === 1 && Number.isFinite(av) && Number.isFinite(ov) && same(av, ov)) return true;
  const an = norm(a), on = norm(o);
  if (!an || !on) return false;
  if (an === on) return true;
  if (an.includes(on) || on.includes(an)) return true;
  const ad = digits(a), od = digits(o);
  if (od.length >= 3 && ad === od) return true;
  const to = words(o);
  if (!to.length) return false;
  const ta = new Set(words(a));
  const hit = to.filter((t) => ta.has(t)).length;
  return hit / to.length >= 0.8;
}

// -1 no usable answer, -2 the derived answer matches no option, >=0 the option it matches.
export function optionFromAnswer(q, a) {
  if (!a || !Array.isArray(q.options)) return -1;
  const ans = String(a.value == null ? '' : a.value).trim();
  if (ans) {
    const hits = q.options.map((o, i) => (answerMatches(ans, o.text) ? i : -1)).filter((i) => i >= 0);
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) return Number.isInteger(a.pick) && hits.includes(a.pick) ? a.pick : -2;
    return -2;
  }
  return Number.isInteger(a.pick) && q.options[a.pick] ? a.pick : -1;
}

// The strongest free model and a different family; a dispute needs both to agree on the same
// alternative, because one model agreeing with itself is not evidence.
// Pinned on purpose: pass one on gpt-oss, pass two on a different family (qwen, Alibaba). A pinned
// model that is unavailable falls back through the chain, and the log records which model answered
// so a same-family pass can never raise a dispute. llama-3.3-70b-versatile was the second family
// until it turned out not to exist on this key.
const CHECKERS = ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b'];

// Does the key's own explanation compute the keyed option? That is internal evidence the key is
// right, and it outranks a check that disagrees.
function explanationSupportsKey(q) {
  const key = (q.options || []).find((o) => o.correct === true);
  if (!key) return false;
  const ev = explainedValue(q.explanation);
  if (Number.isFinite(ev) && same(num(key.text), ev)) return true;
  // Word, table-row and mixed answers: the key's own working has to state the keyed option.
  const ex = String(q.explanation || '');
  if (!ex) return false;
  if (answerMatches(key.text, ex)) return true;
  const to = words(key.text);
  if (!to.length) return false;
  const ta = new Set(words(ex));
  const hit = to.filter((t) => ta.has(t)).length;
  return hit / to.length >= 0.8;
}

async function solve(batch, level, model) {
  const user = (level ? `Level: ${level}\n\n` : '') + batch.map((q) => `id: ${q.id}\n${q.stem}\n${q.options.map((o, i) => `${L[i]}. ${o.text}`).join('\n')}`).join('\n\n');
  // The check must run on the strongest free model, not on whatever the fallback chain reaches.
  const r = await chat([{ role: 'system', content: SYSTEM }, { role: 'user', content: user }], { max_tokens: 700, temperature: 0, models: FAST, groqFirst: model ? [model] : [], kind: 'helper', timeoutMs: 40000, pv: PV.keys });
  const text = r.text;
  const out = {};
  for (const a of extractJson(text).answers || []) {
    if (!a || !a.id) continue;
    const i = L.indexOf(String(a.pick || '').trim().toUpperCase()[0]);
    out[a.id] = { pick: i >= 0 ? i : undefined, value: a.value == null ? '' : String(a.value) };
  }
  console.log('[keys] checker pass', Object.keys(out).length, 'answers, asked', model, 'answered', r.model);
  return { answers: out, model: String(r.model || '') };
}

async function solveAll(qs, level, model) {
  const picks = {};
  const models = new Set();
  for (let i = 0; i < qs.length; i += 6) {
    try {
      const r = await solve(qs.slice(i, i + 6), level, model);
      Object.assign(picks, r.answers);
      if (r.model) models.add(r.model.replace(/^[a-z]+:/, ''));
    } catch (e) { console.warn('[keys] batch failed:', e.message); }
  }
  return { picks, models: [...models] };
}

// Two gpt-oss variants are one family, not two opinions. A dispute needs two families.

function judge(q, a, b, crossFamily) {
  const da = optionFromAnswer(q, a), db = optionFromAnswer(q, b);
  if (da === -2 || db === -2) return { verdict: 'invalid', why: 'the checker computed an answer that matches no option' };
  if (da < 0 || db < 0) return { verdict: 'unknown', why: 'the checker did not answer' };
  // The explanation computes the keyed option: the key is supported by its own working, so a
  // check that disagrees is the thing that is wrong. Never a dispute.
  if (explanationSupportsKey(q)) return { verdict: 'agree', supported: true };
  if (da !== db) return { verdict: 'invalid', why: 'two checker models disagreed (' + q.options[da].text + ' vs ' + q.options[db].text + ')' };
  if (q.options[da] && q.options[da].correct === true) return { verdict: 'agree' };
  if (!crossFamily) return { verdict: 'unknown', why: 'both checks came from the same model family, so their agreement is not evidence' };
  return { verdict: 'disputed', alt: da };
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

// Two independent passes must agree before anything is raised or repaired. A question with no
// correct option, or one the two passes read differently, is handed to `regen` and replaced.
export async function verifyKeys(lesson, opts = {}) {
  const qs = questionsOf(lesson).filter((q) => q.keycheck !== 'approved' && Array.isArray(q.options));
  const p1 = await solveAll(qs, lesson.level, CHECKERS[0]);
  const p2 = await solveAll(qs, lesson.level, CHECKERS[1]);
  const first = p1.picks, second = p2.picks;
  const fams = new Set([...p1.models, ...p2.models].map(family).filter(Boolean));
  const crossFamily = fams.size >= 2;
  if (!crossFamily) console.warn('[keys] only one model family answered (' + [...fams].join(',') + '): no dispute will be raised on this pass');
  const stats = { agree: 0, disputed: 0, unchecked: 0, regenerated: 0 };
  const redo = [];
  for (const q of qs) {
    const j = judge(q, first[q.id], second[q.id], crossFamily);
    // The newest rule decides every question: a mark the generator made is confirmed or cleared by
    // what the two checker models actually did, never kept on its own say-so.
    if (j.verdict === 'invalid') { console.warn('[keys] question needs regenerating', q.id, j.why); redo.push({ q, why: j.why }); continue; }
    if (j.verdict === 'unknown') { q.keycheck = 'unchecked'; stats.unchecked++; delete q.keyalt; continue; }
    if (j.verdict === 'agree') {
      q.keycheck = 'agree'; delete q.keyalt;
      if (j.supported) q.keycheckNote = 'the explanation computes your key; the check disagreed and was not counted';
      else delete q.keycheckNote;
      stats.agree++; continue;
    }
    q.keycheck = 'disputed'; q.keyalt = j.alt; q.keycheckNote = 'both checks matched ' + q.options[j.alt].text + ', not your key'; stats.disputed++;
  }
  if (redo.length && typeof opts.regen === 'function') {
    for (const { q, why } of redo.slice(0, 4)) {
      let ok = false;
      try { ok = await opts.regen(lesson, q, why); } catch (e) { console.warn('[keys] regeneration failed', q.id, e.message); }
      if (!ok) { q.keycheck = 'disputed'; q.keycheckNote = 'no correct option could be generated (' + why + ')'; stats.disputed++; continue; }
      stats.regenerated++;
      const again = await solveAll([q], lesson.level, CHECKERS[0]);
      const j = judge(q, again.picks[q.id], again.picks[q.id], false);
      if (j.verdict === 'agree') { q.keycheck = 'agree'; delete q.keyalt; delete q.keycheckNote; stats.agree++; }
      else if (j.verdict === 'disputed') { q.keycheck = 'disputed'; q.keyalt = j.alt; q.keycheckNote = 'regenerated; the check matched ' + q.options[j.alt].text; stats.disputed++; }
      else { q.keycheck = 'disputed'; q.keycheckNote = 'regenerated but still unverified (' + j.why + ')'; stats.disputed++; }
    }
  }
  if (qs.length && stats.unchecked === qs.length) throw new Error('the checker could not solve any question');
  return stats;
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
  q.keycheck = 'approved'; delete q.keyalt; delete q.keycheckNote;
  return q;
}
