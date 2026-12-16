// The demo teacher page is public (the landing page links to it), so no real student name may
// survive there. This runs the scrub against a real database and checks the names, twice.
const { mkdtempSync } = await import('node:fs');
const { tmpdir } = await import('node:os');
const { join } = await import('node:path');
process.env.IA_DB = join(mkdtempSync(join(tmpdir(), 'ia-demo-')), 'd.sqlite');
const { db } = await import('../lib/db.js');
const { scrubDemoNames } = await import('../lib/seed.js');
let pass = 0, fail = 0;
const ok = (c, name, extra = '') => { if (c) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name, '-', extra); } };

const AID = 'demo0001';
db.prepare("INSERT INTO assignments(id,teacher_key,status,created_at) VALUES(?,?,?,?)").run(AID, 'k', 'ready', Date.now());
const names = ['Test Person', 'Utkarsh', 'Asha,Ben', 'Student 4'];
const ins = db.prepare('INSERT INTO events(aid,student,ts,type,block,data) VALUES(?,?,?,?,?,?)');
names.forEach((n, i) => { ins.run(AID, n, Date.now() + i, 'answer', 'q1', '{}'); ins.run(AID, n, Date.now() + i, 'join', null, '{}'); });
db.exec('CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY, aid TEXT, state TEXT)');
db.prepare('INSERT INTO rooms(id,aid,state) VALUES(?,?,?)').run('r1', AID, JSON.stringify({ members: { 'Test Person': 1, 'Asha,Ben': 2 } }));

scrubDemoNames([AID]);
const after = [...new Set(db.prepare('SELECT DISTINCT student FROM events WHERE aid=?').all(AID).map((r) => r.student))].sort();
ok(!after.some((n) => /test person|utkarsh|asha|ben/i.test(n)), 'no real name survives in the events', after.join(', '));
ok(after.every((n) => /^Student \d+$/.test(n)), 'every name is Student N', after.join(', '));
ok(new Set(after).size === after.length, 'the names are distinct', after.join(', '));
const members = Object.keys(JSON.parse(db.prepare('SELECT state FROM rooms WHERE id=?').get('r1').state).members);
ok(!members.some((n) => /test person|asha/i.test(n)), 'no real name survives in the room members', members.join(', '));
const snapshot = db.prepare('SELECT student FROM events WHERE aid=? ORDER BY id').all(AID).map((r) => r.student).join('|');
scrubDemoNames([AID]);
const again = db.prepare('SELECT student FROM events WHERE aid=? ORDER BY id').all(AID).map((r) => r.student).join('|');
ok(snapshot === again, 'a second boot changes nothing');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
