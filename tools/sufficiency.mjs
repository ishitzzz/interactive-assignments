// Sufficiency of the reteach card, per concept, independent of any model.
// The card a student gets after missing an item is built from that item. The question that matters
// is whether it also covers the moves a HARDER item of the same concept needs, so the card is built
// from the easiest item of the concept and the required moves come from the hardest item's own
// solution path in the answer key. Deterministic: same lesson, same answer.
import { readFileSync } from 'node:fs';
import { coverage, gaps } from '../lib/sufficiency.js';
import { ladderText } from '../lib/ladder.js';

const f = process.argv[2];
if (!f) { console.log('usage: node tools/sufficiency.mjs <lesson.json>'); process.exit(2); }
const j = JSON.parse(readFileSync(f, 'utf8'));
const lesson = j.lesson || j;
const qs = (lesson.blocks || []).filter((b) => b.type === 'question' && b.concept && b.explanation);
const byConcept = new Map();
for (const q of qs) { const k = q.concept; if (!byConcept.has(k)) byConcept.set(k, []); byConcept.get(k).push(q); }
const name = (id) => ((lesson.concepts || []).find((c) => c.id === id) || {}).name || id;
let total = 0, sum = 0;
for (const [c, list] of byConcept) {
  list.sort((a, b) => (a.difficulty || 2) - (b.difficulty || 2));
  const easy = list[0], hard = list[list.length - 1];
  if (easy === hard) { console.log('CONCEPT ' + name(c) + ': one item only, nothing to compare against'); continue; }
  const card = ladderText(easy);
  const cov = coverage(card, hard);
  if (cov.score !== null) { total++; sum += cov.score; }
  console.log('CONCEPT ' + name(c) + ' | card from d' + (easy.difficulty || 2) + ' item, tested on d' + (hard.difficulty || 2) + ' item | moves ' + cov.present + '/' + cov.required + (cov.score !== null ? ' (' + cov.score.toFixed(2) + ')' : ''));
  for (const m of cov.missing) console.log('   MISSING: ' + m.move.slice(0, 120) + ' | terms absent: ' + m.missing.slice(0, 6).join(', '));
}
console.log('MEAN coverage ' + (total ? (sum / total).toFixed(2) : 'n/a') + ' over ' + total + ' concept(s)');
// The card a student actually sees is the concept's reteach text cut to two sentences, not the
// ladder built from the easy item. Report that too, because it is the text the top-up pass rewrites.
const g = gaps(lesson);
for (const x of g) console.log('CARD (reteach, two sentences) ' + x.name + ' | tested on d' + x.difficulty + ' item | moves ' + x.present + '/' + x.required + ' (' + x.score.toFixed(2) + ')');
if (g.length) console.log('MEAN card coverage ' + (g.reduce((a, x) => a + x.score, 0) / g.length).toFixed(2) + ' over ' + g.length + ' concept(s)');
process.exit(0);
