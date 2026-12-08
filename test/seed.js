import { db, newId } from '../lib/db.js';
import { generateBank } from '../lib/generate.js';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const f = '/tmp/lesson2b.json';
let l;
if (existsSync(f)) l = JSON.parse(readFileSync(f));
else { l = JSON.parse(readFileSync('/tmp/lesson2.json')); l.bank = await generateBank(l); writeFileSync(f, JSON.stringify(l)); }
console.log('bank', l.bank.length, l.bank.map((b) => b.concept + ':d' + b.difficulty).join(' '));
const id = newId(4);
db.prepare("INSERT INTO assignments(id,teacher_key,topic,level,status,created_at,progress,lesson,owner_id) VALUES(?,?,?,?,'ready',?,?,?,?)").run(id, 'k' + id, l.title, l.level, Date.now(), 'Ready', JSON.stringify(l), 'seed');
for (const c of l.concepts) db.prepare('INSERT OR REPLACE INTO resources(aid,qid,data) VALUES(?,?,?)').run(id, 'c:' + c.id, JSON.stringify({ items: [{ kind: 'link', title: 'Khan Academy: ' + c.name, channel: 'khanacademy.org', url: 'https://www.khanacademy.org/' }] }));
console.log('ID', id);
