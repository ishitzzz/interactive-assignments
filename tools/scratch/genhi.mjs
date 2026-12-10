import { generateLesson } from './lib/generate.js';
import fs from 'fs';
const lesson = await generateLesson({ topic: 'प्रकाश का परावर्तन', level: 'Class 8', board: 'CBSE', language: 'Hindi' });
fs.writeFileSync('/tmp/genhi.json', JSON.stringify(lesson));
const dev = (s) => /[\u0900-\u097F]/.test(String(s || ''));
const qs = lesson.blocks.filter((b) => b.type === 'question');
const viz = lesson.blocks.filter((b) => ['graph', 'sim', 'viz'].includes(b.type));
console.log('LANG', JSON.stringify(lesson.language), '| TITLE', lesson.title, '| QS', qs.length, '| hindi questions', qs.filter((q) => dev(q.stem)).length);
for (const v of viz) console.log('WIDGET', v.type, '|', JSON.stringify(v.title), '| dev', dev(v.title), '| ylabel', JSON.stringify(v.ylabel || ''), dev(v.ylabel || ''));
