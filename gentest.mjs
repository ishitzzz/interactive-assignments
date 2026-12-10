import { generateViz } from './lib/generate.js';
import { writeFileSync } from 'node:fs';
const lesson = { title: 'Water Cycle', level: 'Class 7', language: 'English',
  concepts: [{ id: 'c1', name: 'Evaporation and condensation' }],
  blocks: [{ type: 'question', concept: 'c1', stem: 'A wet cloth dries faster on a hot day. Why?', options: [{ text: 'Evaporation' }, { text: 'Condensation' }, { text: 'Precipitation' }, { text: 'Runoff' }], explanation: 'Warmer air gives water molecules the energy to leave the cloth as vapour.' }] };
const concept = lesson.concepts[0];
const t0 = Date.now();
try {
  const v = await generateViz(lesson, concept, 'A wet cloth dries faster on a hot day. Why?', 'Evaporation');
  const d = v.data || v; writeFileSync('/tmp/spec.json', JSON.stringify(v));
  if (d.parts) console.log('process parts', JSON.stringify(d.parts.map(p=>p.name)), 'changes', JSON.stringify(d.changes));
  console.log('ms', Date.now() - t0, 'kind', v.kind, 'title', d.title);
  console.log('labels', JSON.stringify((d.items || []).filter((i) => i.s === 'label').map((i) => i.t)));
  console.log('control', JSON.stringify(d.control || null));
  console.log('legend', JSON.stringify(d.legend || null));
  console.log('items', (d.items || []).length);
} catch (e) { console.log('FAILED', Date.now() - t0, e.message); }
