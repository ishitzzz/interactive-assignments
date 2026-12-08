import { readFileSync, writeFileSync } from 'node:fs';
import { checkViz } from '../lib/generate.js';
const l = JSON.parse(readFileSync('/tmp/lesson2b.json'));
l.title = 'Sorting and trees (fixture)';
const vz = [
  { type: 'viz', id: 'v1', concept: 'c1', kind: 'algo', title: 'Watch bubble sort', caption: 'Step through it.', data: { algorithm: 'bubble', array: [5, 2, 9, 1, 7, 3] } },
  { type: 'viz', id: 'v2', concept: 'c2', kind: 'games', title: 'Order the steps', data: { game: 'order', items: ['Compare', 'Swap', 'Repeat', 'Done'] } },
];
l.blocks = [l.blocks[0], vz[0], l.blocks[2], vz[1], ...l.blocks.slice(3)].map((b) => (b.type === 'viz' ? checkViz(b) : b));
writeFileSync('/tmp/lesson-viz.json', JSON.stringify(l));
