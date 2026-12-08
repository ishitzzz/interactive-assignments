import { generateLesson } from '../lib/generate.js';
import { writeFileSync } from 'node:fs';
const T = [['cs','Sorting algorithms: bubble sort and binary search','Class 11','CBSE'],['math','Probability with dice and coins','Class 10','CBSE'],['geo','Angle sum and area of triangles','Class 8','CBSE'],['bio','Cell organelles and their functions','Class 9','CBSE'],['chem','Classifying elements as metals and non-metals','Class 8','CBSE'],['hist','Order of events in the French Revolution','Class 9','CBSE']];
for (const [k, topic, level, board] of T) {
  const t0 = Date.now();
  try { const l = await generateLesson({ topic, level, board }); writeFileSync(`/tmp/gen-${k}.json`, JSON.stringify(l)); console.log(k, 'OK', Math.round((Date.now()-t0)/1000)+'s', l.blocks.map((b) => b.type + (b.kind ? ':' + b.kind + (b.data?.algorithm||b.data?.structure||b.data?.game||b.data?.experiment||'') : '')).join(' ')); }
  catch (e) { console.log(k, 'FAIL', e.message.slice(0, 150)); }
}
