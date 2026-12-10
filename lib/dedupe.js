const STOP = new Set(`a an the of in on at to for from by with and or but if then than that this these those is are was were be been being
what which who whom whose when where why how does do did will would can could should may might must it its as not no yes
into onto over under about after before between during above below up down out off again more most less least such same
you your they them their we our he she his her i me my mine one two three each other another there here also only just
student students answer question questions following correct best shows show shown given based much many way ways kind`.split(' '));

export const contentWords = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\u0900-\u097F ]+/g, ' ').split(/\s+/).filter((w) => w && w.length > 2 && !STOP.has(w));

export const containment = (a, b) => {
  const A = new Set(contentWords(a)), B = new Set(contentWords(b));
  if (!A.size || !B.size) return 0;
  let n = 0; for (const w of A) if (B.has(w)) n++;
  return n / Math.min(A.size, B.size);
};

export const normStem = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\u0900-\u097F ]+/g, ' ').replace(/\s+/g, ' ').trim();

const FAST = 0.85, BAND = 0.55;

const promptFor = (pairs) => `Two practice questions are duplicates when a student who can answer one has already shown they can answer the other: same idea, same reasoning, only the wording or the numbers change.
For each pair, answer "dup" when they are duplicates and "different" when they test genuinely different things. One line per pair, exactly "n: dup" or "n: different", nothing else.
${pairs.map((p, i) => `${i + 1}. A: ${p.a}\n   B: ${p.b}`).join('\n')}`;

const parse = (text, count) => {
  const out = new Map();
  for (const line of String(text || '').split('\n')) {
    const m = line.match(/^\s*(\d+)\s*[:.)-]\s*(dup|duplicate|same|different|diff)\b/i);
    if (!m) continue;
    const n = Number(m[1]);
    if (n < 1 || n > count || out.has(n)) continue;
    const w = m[2].toLowerCase();
    out.set(n, w === 'different' || w === 'diff' ? 'different' : 'dup');
  }
  return out;
};

export async function dedupeBank(questions, { ask, fast = FAST, band = BAND, log = () => {} } = {}) {
  const list = (questions || []).slice();
  const dropped = [];
  const kept = [];
  const pending = [];
  for (const q of list) {
    const clash = kept.find((k) => k.concept === q.concept && (normStem(k.stem) === normStem(q.stem) || containment(k.stem, q.stem) >= fast));
    if (clash) { dropped.push({ id: q.id, keep: clash.id, concept: q.concept, why: 'overlap', score: containment(clash.stem, q.stem), kept: clash.stem, dropped_stem: q.stem }); continue; }
    const near = kept.filter((k) => k.concept === q.concept && containment(k.stem, q.stem) >= band);
    if (near.length) pending.push({ q, near });
    kept.push(q);
  }
  if (!pending.length) return { kept, dropped };
  const pairs = [];
  for (const p of pending) for (const k of p.near) pairs.push({ a: k.stem, b: p.q.stem, q: p.q, keep: k });
  let verdicts;
  try {
    verdicts = parse(await ask(promptFor(pairs)), pairs.length);
  } catch (e) {
    log('duplicate check failed, keeping every question', e && e.message);
    return { kept, dropped, failed: true };
  }
  const kill = new Set();
  pairs.forEach((p, i) => { if (verdicts.get(i + 1) === 'dup') kill.add(p.q.id); });
  return { kept: kept.filter((q) => !kill.has(q.id)), dropped: dropped.concat([...kill].map((id) => ({ id, why: 'model' }))), failed: false, asked: pairs.length };
}
