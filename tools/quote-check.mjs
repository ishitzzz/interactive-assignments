// Cross-check on sufficiency, from the student's side: given only the reteach card, can every step
// of the harder item be justified by a line of that card? The student must quote the line. A step
// with no quotable line is an unsupported step, which is a card failure, not a knowledge gap.
// Scored on support, never on whether the final answer is right.
import { readFileSync } from 'node:fs';
import { chat } from '../lib/llm.js';
import { ladderText } from '../lib/ladder.js';
import { moves } from '../lib/sufficiency.js';

const f = process.argv[2];
if (!f) { console.log('usage: node tools/quote-check.mjs <lesson.json>'); process.exit(2); }
const j = JSON.parse(readFileSync(f, 'utf8'));
const lesson = j.lesson || j;
const qs = (lesson.blocks || []).filter((b) => b.type === 'question' && b.concept && b.explanation);
const byConcept = new Map();
for (const q of qs) { if (!byConcept.has(q.concept)) byConcept.set(q.concept, []); byConcept.get(q.concept).push(q); }
for (const [c, list] of byConcept) {
  list.sort((a, b) => (a.difficulty || 2) - (b.difficulty || 2));
  const easy = list[0], hard = list[list.length - 1];
  const card = ladderText(easy);
  const steps = moves(hard).filter((m) => m.kind !== 'rationale').map((m) => m.text);
  if (!steps.length) { console.log('CONCEPT ' + c + ': no operation steps to check'); continue; }
  const { text } = await chat([
    { role: 'system', content: 'You are a student. You may use ONLY the card text given to you. For each step of the solution, quote the exact line of the card that justifies it. If no line justifies it, set quote to an empty string and say what is missing. Return ONLY JSON {"steps":[{"step":string,"quote":string,"missing":string}]}.' },
    { role: 'user', content: 'CARD:\n' + card + '\n\nITEM: ' + hard.stem + '\n\nSTEPS TO JUSTIFY:\n' + steps.map((s, i) => (i + 1) + '. ' + s).join('\n') },
  ], { max_tokens: 900, temperature: 0, models: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'] });
  const m = String(text).match(/\{[\s\S]*\}/);
  let out = {};
  try { out = m ? JSON.parse(m[0]) : {}; } catch {}
  const rows = Array.isArray(out.steps) ? out.steps : [];
  const unsupported = rows.filter((r) => !String(r.quote || '').trim());
  console.log('CONCEPT ' + c + ' | steps ' + steps.length + ' | supported ' + (rows.length - unsupported.length) + '/' + rows.length);
  for (const r of unsupported) console.log('   UNSUPPORTED: ' + String(r.step || '').slice(0, 100) + ' | missing: ' + String(r.missing || '').slice(0, 90));
}
process.exit(0);
