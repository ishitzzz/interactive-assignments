import { generateLesson, buildSim } from './lib/generate.js';
import fs from 'node:fs';

const dev = (s) => /[\u0900-\u097F]/.test(String(s || ''));
const lesson = await generateLesson({ topic: 'सरल लोलक का दोलन', level: 'Class 8', board: 'CBSE', language: 'Hindi' });
fs.writeFileSync('/tmp/gensim.json', JSON.stringify(lesson));
const qs = lesson.blocks.filter((b) => b.type === 'question');
console.log('TITLE', JSON.stringify(lesson.title), '| lang', JSON.stringify(lesson.language), '| dev', dev(lesson.title));
console.log('SUMMARY', JSON.stringify(lesson.summary), '| dev', dev(lesson.summary));
console.log('QS', qs.length, 'hindi', qs.filter((q) => dev(q.stem)).length);
const widgets = lesson.blocks.filter((b) => ['sim', 'graph', 'viz'].includes(b.type));
console.log('WIDGETS', JSON.stringify(widgets.map((w) => ({ type: w.type, id: w.id }))));
const sim = widgets.find((w) => w.type === 'sim');
if (!sim) { console.log('NO SIM BLOCK — generator chose', JSON.stringify(widgets.map((w) => w.type))); process.exit(0); }
for (const k of ['title', 'goal', 'explore_prompt', 'spec']) console.log('SIM.' + k, JSON.stringify(String(sim[k] || '').slice(0, 180)), '| dev', dev(sim[k]));
const built = await buildSim(sim, lesson);
fs.writeFileSync('/tmp/gensim.html', built.html || '');
console.log('SIMBUILD verified', built.verified, 'rounds', built.rounds, 'note', JSON.stringify(built.note || ''), 'bytes', String(built.html || '').length);
const html = String(built.html || '');
const labels = [...html.matchAll(/>([^<>{}]{2,40})</g)].map((m) => m[1].trim()).filter((x) => x && !/^[\s\d.,%°:;+×÷=()\/-]*$/.test(x));
const devLabels = labels.filter(dev);
console.log('LABELS total', labels.length, 'devanagari', devLabels.length);
console.log('LABEL SAMPLE', JSON.stringify(labels.slice(0, 14)));
console.log('DEV SAMPLE', JSON.stringify(devLabels.slice(0, 10)));
