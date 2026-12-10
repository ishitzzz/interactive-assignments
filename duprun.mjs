import { dedupeBank } from './lib/dedupe.js';
import { readFileSync } from 'node:fs';

const main = JSON.parse(readFileSync('/tmp/genlesson.json', 'utf8'));
const bank = JSON.parse(readFileSync('/tmp/genbank.json', 'utf8'));
const core = main.blocks.filter((b) => b.type === 'question').map((b) => ({ id: b.id, concept: b.concept, stem: b.stem }));
const all = [...core, ...bank.map((b) => ({ id: b.id, concept: b.concept, stem: b.stem }))];

const run = async (ask, label) => {
  const r = await dedupeBank(all, { ask });
  const droppedBank = r.dropped.filter((d) => d.id.startsWith('b'));
  console.log(`${label}: kept ${r.kept.length}/${all.length}, dropped ${droppedBank.length} practice questions`, droppedBank.map((d) => d.id + '<' + (d.keep || '') + ':' + (d.why)).join(' '));
  return r;
};

await run(async () => { throw new Error('no model'); }, 'fast path only (model unavailable)');
await run(async (p) => p.split('\n').filter((l) => /^\d+\. A:/.test(l)).map((l, i) => `${i + 1}: different`).join('\n'), 'model says every band pair is different');

const panel = [
  ['case1', 'c1', 'Which process changes liquid water into water vapour?', 'c1b', 'A puddle of water on a sunny day slowly disappears. Which process changes the liquid water into water vapour?'],
  ['case2', 'c2', 'After rain falls on the ground, where does much of it collect?', 'c2b', 'After rain falls onto a grassy field, where does much of the water collect?'],
  ['transp', 'c2', 'After rain falls on the ground, where does much of it collect?', 'c2t', 'How does transpiration pull water up through a plant stem?'],
];
for (const [name, c1, s1, id2, s2] of panel) {
  const r = await dedupeBank([{ id: 'core', concept: c1, stem: s1 }, { id: id2, concept: c1, stem: s2 }], { ask: async () => { throw new Error('down'); } });
  console.log(`${name} without the model: ${r.kept.some((q) => q.id === id2) ? 'kept' : 'dropped'}`);
}
for (const [name, c1, s1, id2, s2] of panel) {
  const r = await dedupeBank([{ id: 'core', concept: c1, stem: s1 }, { id: id2, concept: c1, stem: s2 }], { ask: async (p) => p.split('\n').filter((l) => /^\d+\. A:/.test(l)).map((l, i) => `${i + 1}: dup`).join('\n') });
  console.log(`${name} with the model saying dup: ${r.kept.some((q) => q.id === id2) ? 'kept' : 'dropped'}`);
}
