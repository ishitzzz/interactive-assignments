import { generateLesson } from '../lib/generate.js';
import { writeFileSync } from 'node:fs';
const T = JSON.parse(process.env.TOPICS);
for (const [k, topic, level, board] of T) {
  const t0 = Date.now();
  try { const l = await generateLesson({ topic, level, board }); writeFileSync(`/tmp/gen-${k}.json`, JSON.stringify(l)); console.log(k, 'OK', Math.round((Date.now()-t0)/1000)+'s', l.blocks.map((b) => b.type + (b.kind ? ':' + b.kind + (b.data?.algorithm||b.data?.structure||b.data?.game||b.data?.experiment||'') : '')).join(' ')); }
  catch (e) { console.log(k, 'FAIL', e.message.slice(0, 150)); }
}
