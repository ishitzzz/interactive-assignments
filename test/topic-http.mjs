// End to end: the running server actually carries the topic flag to the editor
// and to the dashboard. Needs the test server from test/all.js (PORT 3400).
import { DatabaseSync } from 'node:sqlite';

const BASE = 'http://127.0.0.1:' + (process.env.PORT || '3400');
let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name); } };

const stack = {
  title: 'स्टैक और क्यू: क्रम में रखना',
  summary: 'इस पाठ के अंत तक आप स्टैक और क्यू में डेटा रखना समझा पाएँगे।',
  level: 'Class 8', language: 'Hindi', topic: 'स्टैक और क्यू',
  concepts: [{ id: 'c1', name: 'स्टैक' }, { id: 'c2', name: 'क्यू' }],
  blocks: [
    { id: 'b1', type: 'text', heading: 'स्टैक क्या है', body: 'स्टैक में अंतिम रखा हुआ डेटा सबसे पहले बाहर आता है। स्टैक में केवल ऊपर से ही डालते और निकालते हैं।' },
    { id: 'b2', type: 'viz', kind: 'structure', title: 'स्टैक', caption: 'स्टैक में डालें और निकालें।', data: { structure: 'stack', items: [4, 7, 9] }, concept: 'c1' },
    { id: 'b3', type: 'question', stem: 'स्टैक में सबसे पहले कौन सा तत्व निकलता है?', concept: 'c1', options: [{ text: 'अंतिम रखा तत्व', correct: true }, { text: 'पहला रखा तत्व' }] },
    { id: 'b4', type: 'question', stem: 'क्यू में सबसे पहले कौन सा तत्व निकलता है?', concept: 'c2', options: [{ text: 'पहला रखा तत्व', correct: true }, { text: 'अंतिम रखा तत्व' }] },
    { id: 'b5', type: 'question', stem: 'स्टैक और क्यू में क्या अंतर है?', concept: 'c1', options: [{ text: 'स्टैक में अंतिम पहले, क्यू में पहला पहले', correct: true }, { text: 'कोई अंतर नहीं' }] },
  ],
};
const drifted = JSON.parse(JSON.stringify(stack));
drifted.title = 'स्टैक और क्यू: क्रम में रखना';
drifted.summary = 'इस पाठ के अंत तक आप परावर्तन के नियम बता पाएँगे।';
drifted.concepts = [{ id: 'c1', name: 'परावर्तन के नियम' }, { id: 'c2', name: 'समतल दर्पण' }];
drifted.blocks = [
  { id: 'b1', type: 'text', heading: 'परावर्तन के नियम', body: 'जब प्रकाश दर्पण पर गिरता है तो आपतन कोण और परावर्तन कोण बराबर होते हैं।' },
  { id: 'b2', type: 'viz', kind: 'structure', title: 'स्टैक', caption: 'स्टैक में डालें और निकालें।', data: { structure: 'stack', items: [4, 7, 9] }, concept: 'c1' },
  { id: 'b3', type: 'question', stem: 'आपतन कोण 30 डिग्री है तो परावर्तन कोण क्या होगा?', concept: 'c1', options: [{ text: '30 डिग्री', correct: true }, { text: '60 डिग्री' }] },
  { id: 'b4', type: 'question', stem: 'समतल दर्पण में प्रतिबिंब कैसा बनता है?', concept: 'c2', options: [{ text: 'आभासी और सीधा', correct: true }, { text: 'वास्तविक' }] },
  { id: 'b5', type: 'question', stem: 'परावर्तन का नियम क्या कहता है?', concept: 'c1', options: [{ text: 'कोण बराबर होते हैं', correct: true }, { text: 'कोण दोगुने होते हैं' }] },
];

const db = new DatabaseSync(process.env.IA_DB || '/tmp/ia-test.sqlite');
const ins = db.prepare("INSERT OR REPLACE INTO assignments(id,teacher_key,topic,level,board,language,status,title,lesson,created_at,progress,owner_id) VALUES(?,?,?,?,?,?,'ready',?,?,?,'Ready',?)");
ins.run('topicok1', 'tk1', 'स्टैक और क्यू', 'Class 8', '', 'Hindi', stack.title, JSON.stringify(stack), Date.now(), null);
ins.run('topicdrift1', 'tk3', 'स्टैक और क्यू', 'Class 8', '', 'Hindi', drifted.title, JSON.stringify(drifted), Date.now(), null);

let r = await fetch(BASE + '/api/assignments/topicdrift1/lesson?key=tk3');
let j = await r.json();
ok(r.status === 200, 'editor lesson endpoint answers');
ok(typeof j.topic_flag === 'string' && j.topic_flag.length > 0, 'a drifted lesson comes back flagged: ' + j.topic_flag);
ok(/स्टैक/.test(j.topic_flag) && /परावर्तन/.test(j.topic_flag), 'the flag names both topics');
ok(/^शीर्षक और चित्र /.test(j.topic_flag), 'the editor sentence is in the lesson language: ' + j.topic_flag);
ok(j.topic_chip === 'ध्यान दें', 'the chip label is in the lesson language: ' + j.topic_chip);

// a healthy lesson on the same endpoint carries no flag
r = await fetch(BASE + '/api/assignments/topicok1/lesson?key=tk1');
j = await r.json();
ok(r.status === 200 && j.topic_flag === '', 'a healthy lesson comes back with an empty flag');

// a flagged lesson still serves to students, and its words are untouched
const page = await fetch(BASE + '/a/topicdrift1');
const html = await page.text();
ok(page.status === 200 && /<html/i.test(html), 'the flagged lesson still serves to students');
r = await fetch(BASE + '/api/assignments/topicdrift1/lesson?key=tk3');
j = await r.json();
ok(Array.isArray(j.blocks) && j.blocks.length === drifted.blocks.length, 'the editor gets the lesson back unchanged, ' + (j.blocks || []).length + ' blocks');
ok(j.blocks[0].body === drifted.blocks[0].body, 'the teacher\'s own words are not rewritten');

// the dashboard rows carry the flag, computed per row
const email = 'topic' + Date.now() + '@test.local';
r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, name: 'Topic Test', password: 'topicpass123' }) });
const cookie = (r.headers.get('set-cookie') || '').split(';')[0];
ok(r.status === 200 && cookie, 'signed up a teacher for the dashboard check');
const me = await (await fetch(BASE + '/api/me', { headers: { Cookie: cookie } })).json();
ins.run('topicok2', 'tk2', 'स्टैक और क्यू', 'Class 8', '', 'Hindi', drifted.title, JSON.stringify(drifted), Date.now(), me.id);
db.prepare('UPDATE assignments SET owner_id=? WHERE id=?').run(me.id, 'topicok1');
r = await fetch(BASE + '/api/my/assignments', { headers: { Cookie: cookie } });
const rows = await r.json();
const healthyRow = rows.find((x) => x.id === 'topicok1');
const driftedRow = rows.find((x) => x.id === 'topicok2');
ok(!!healthyRow && healthyRow.topic_flag === '', 'the dashboard row for a healthy lesson has no chip');
ok(!!driftedRow && driftedRow.topic_flag.length > 0, 'the dashboard row for a drifted lesson carries the flag: ' + (driftedRow && driftedRow.topic_flag));
ok(rows.every((x) => typeof x.topic_flag === 'string'), 'every dashboard row carries the field');
const ed = await (await fetch(BASE + '/api/assignments/topicok2/lesson?key=tk2')).json();
ok(driftedRow && ed.topic_flag === driftedRow.topic_flag, 'the editor line and the dashboard tooltip are the same sentence');
ok(driftedRow && ed.topic_chip === driftedRow.topic_chip, 'the chip label matches between the two surfaces');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
