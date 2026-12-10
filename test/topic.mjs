// Topic drift: does a lesson still teach what its title says? Deterministic,
// no model call, no network. Run over every seeded lesson so a warning that
// cries wolf shows up here before a teacher sees it.
import { readFileSync } from 'node:fs';
import { topicDrift, blockOffTopic, blockOffTopicTeacher, topicChip, lessonSides } from '../lib/topic.js';

let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name); } };

const fixture = JSON.parse(readFileSync(new URL('../data/fixture.json', import.meta.url), 'utf8'));
const showcase = JSON.parse(readFileSync(new URL('../data/showcase.json', import.meta.url), 'utf8'));

// --- the real drifted lesson the live site served -------------------------
const hi = topicDrift(showcase.lesson, showcase.lesson.title);
ok(hi.drift === true, 'stackhi (title about stacks, text about reflection) is flagged');
ok(/स्टैक/.test(hi.message), 'the flag names the title side: ' + hi.message);
ok(/परावर्तन/.test(hi.message), 'the flag names the text side: ' + hi.message);
ok(/^शीर्षक और चित्र .+ के बारे में हैं; पाठ और प्रश्न .+ के बारे में हैं।$/.test(hi.message), 'a Hindi lesson gets a Hindi flag, one plain sentence: ' + hi.message);
ok(!/\babout\b|\btext and questions\b/.test(hi.message), 'no English words are dropped into the Hindi sentence');
ok(/[\u0900-\u097F]/.test(hi.message), 'the message names the topics in the lesson\'s own script');
ok(topicChip(showcase.lesson) === 'ध्यान दें', 'the chip label is Hindi on a Hindi lesson');

// --- no false positives on the healthy seeded lessons ---------------------
const healthy = [['demo0001', fixture.a.lesson], ...(fixture.more || []).map((m) => [m.id, m.lesson])];
for (const [id, l] of healthy) {
  const d = topicDrift(l, l.title || l.topic);
  ok(d.drift === false, 'seeded lesson ' + id + ' is not flagged');
}

// --- a Hindi lesson that is coherent is left alone -----------------------
const hindiGood = {
  title: 'स्टैक और क्यू: क्रम में रखना',
  language: 'Hindi',
  summary: 'इस पाठ के अंत तक आप स्टैक और क्यू में डेटा रखना समझा पाएँगे।',
  concepts: [{ id: 'c1', name: 'स्टैक' }, { id: 'c2', name: 'क्यू' }],
  blocks: [
    { id: 'b1', type: 'text', heading: 'स्टैक क्या है', body: 'स्टैक में अंतिम रखा हुआ डेटा सबसे पहले बाहर आता है। स्टैक में केवल ऊपर से ही डालते और निकालते हैं।' },
    { id: 'b2', type: 'viz', kind: 'structure', title: 'स्टैक', caption: 'स्टैक में डालें और निकालें।', data: { structure: 'stack', items: [4, 7, 9] } },
    { id: 'b3', type: 'question', stem: 'स्टैक में सबसे पहले कौन सा तत्व निकलता है?', options: [{ text: 'अंतिम रखा तत्व', correct: true }, { text: 'पहला रखा तत्व' }] },
  ],
};
ok(topicDrift(hindiGood).drift === false, 'a coherent Hindi stack lesson is not flagged');

// --- a coherent English lesson is left alone -----------------------------
const enGood = {
  title: 'Reflection of light',
  summary: 'By the end students can state the laws of reflection.',
  concepts: [{ id: 'c1', name: 'Laws of reflection' }],
  blocks: [
    { id: 'b1', type: 'text', heading: 'The law of reflection', body: 'The angle of incidence equals the angle of reflection, measured from the normal.' },
    { id: 'b2', type: 'question', stem: 'A ray hits a mirror at 30 degrees to the normal. What is the angle of reflection?', options: [{ text: '30 degrees', correct: true }, { text: '60 degrees' }] },
  ],
};
ok(topicDrift(enGood).drift === false, 'a coherent English reflection lesson is not flagged');
const enDrift = {
  title: 'Reflection of light',
  language: 'English',
  summary: 'By the end students can trace one pass of bubble sort.',
  concepts: [{ id: 'c1', name: 'Bubble sort' }],
  blocks: [
    { id: 'b1', type: 'text', heading: 'Bubble sort', body: 'Bubble sort swaps neighbouring items until the largest one floats to the end of the array.' },
    { id: 'b2', type: 'question', stem: 'Which item does bubble sort move to the end first?', options: [{ text: 'The largest', correct: true }, { text: 'The smallest' }] },
  ],
};
const enD = topicDrift(enDrift);
ok(enD.drift === true && /^The title and visuals are about /.test(enD.message), 'an English lesson keeps the English sentence: ' + enD.message);
ok(topicChip(enDrift) === 'Needs a look', 'the chip label stays English on an English lesson');

// --- thin lessons are never accused -------------------------------------
ok(topicDrift({ title: 'Stacks', blocks: [{ id: 'b1', type: 'text', heading: 'Intro', body: 'We start here.' }] }).drift === false, 'a lesson with almost no content is not flagged');
ok(topicDrift({ title: 'Stacks and queues', blocks: [] }).drift === false, 'a lesson with no blocks is not flagged');
ok(topicDrift({}).drift === false, 'an empty lesson is not flagged');
ok(topicDrift(null).drift === false, 'a missing lesson is not flagged');

// --- shared generic words are not evidence of the same topic -------------
const genericOnly = {
  title: 'Stacks and queues',
  blocks: [
    { id: 'b1', type: 'text', heading: 'Lenses', body: 'A bigger lens bends light more. The value of the angle changes with the size of the lens.' },
    { id: 'b2', type: 'question', stem: 'Which value is bigger?', options: [{ text: 'the angle', correct: true }, { text: 'the size' }] },
  ],
};
ok(topicDrift(genericOnly).drift === true, 'quantity words alone (bigger, value, size) do not excuse a drifted lesson');

// --- the title can come from the assignment row --------------------------
const noTitle = { ...showcase.lesson, title: undefined };
const noTitleD = topicDrift(noTitle);
ok(noTitleD.drift === true && /^चित्र /.test(noTitleD.message), 'with no title the Hindi flag talks about the pictures, not a missing title');
ok(topicDrift(noTitle, showcase.lesson.title).drift === true, 'the row title is used when the lesson JSON has none');

// --- one block against its lesson (used to reject a drifting revision) ---
const stackLesson = hindiGood;
const offBlock = { type: 'text', heading: 'प्रकाश का परावर्तन', body: 'जब प्रकाश दर्पण पर गिरता है तो परावर्तन का नियम लागू होता है और कोण बराबर होते हैं।' };
const onBlock = { type: 'text', heading: 'स्टैक में डालना', body: 'स्टैक में नया तत्व सबसे ऊपर डालते हैं और सबसे ऊपर से ही निकालते हैं।' };
ok(blockOffTopic(offBlock, stackLesson).length > 0, 'a reflection block in a stack lesson is rejected: ' + blockOffTopic(offBlock, stackLesson));
ok(/^यह बदलाव /.test(blockOffTopicTeacher(offBlock, stackLesson)), 'the teacher sees the rejection in Hindi: ' + blockOffTopicTeacher(offBlock, stackLesson));
ok(/^This revision is about /.test(blockOffTopicTeacher(offBlock, { ...stackLesson, language: 'English' })), 'an English lesson gets the English rejection');
ok(blockOffTopicTeacher(onBlock, stackLesson) === '', 'an on-topic block has nothing to report');
ok(blockOffTopic(onBlock, stackLesson) === '', 'a stack block in a stack lesson passes');
ok(blockOffTopic(offBlock, { title: 'Stacks', blocks: [] }) === '', 'a thin lesson cannot reject a block');

// --- questions in the bank count as teaching text ------------------------
const withBank = { ...hindiGood, bank: [{ type: 'question', stem: 'दर्पण में परावर्तन कोण क्या होता है?', options: [{ text: 'बराबर', correct: true }] }] };
ok(lessonSides(withBank).questions.includes('दर्पण'), 'questions from the bank count as teaching text');
ok(topicDrift(withBank).drift === false, 'a lesson stays unflagged when most of it is still on topic');

// --- deterministic -------------------------------------------------------
ok(JSON.stringify(topicDrift(showcase.lesson)) === JSON.stringify(topicDrift(showcase.lesson)), 'two runs give the same answer');
const sides = lessonSides(showcase.lesson);
ok(sides.head.length > 0 && sides.text.length > 0, 'sides are split: title words ' + sides.head.length + ', text words ' + sides.text.length);

// --- the surfaces that carry the flag ------------------------------------
const ed = readFileSync(new URL('../public/ed.html', import.meta.url), 'utf8');
const dash = readFileSync(new URL('../public/dashboard.html', import.meta.url), 'utf8');
const editorRoute = readFileSync(new URL('../routes/editor.js', import.meta.url), 'utf8');
const authRoute = readFileSync(new URL('../routes/auth.js', import.meta.url), 'utf8');
const gen = readFileSync(new URL('../lib/generate.js', import.meta.url), 'utf8');
ok(/topic_flag/.test(editorRoute), 'the editor lesson endpoint returns topic_flag');
ok(/topic_flag/.test(authRoute), 'the dashboard rows carry topic_flag');
ok(/L\.topic_flag/.test(ed), 'the editor shows the flag');
ok(/title="'\+esc\(x\.topic_flag\)/.test(dash), 'the dashboard tooltip is the same sentence as the editor line');
ok(/x\.topic_chip/.test(dash), 'the dashboard chip label comes from the lesson language');
ok(/topic_drift:/.test(readFileSync(new URL('../lib/lang.js', import.meta.url), 'utf8')), 'the sentence lives in the language table');
ok(/Needs a look/.test(dash), 'the dashboard shows a "Needs a look" chip');
ok(/topicContext\(lesson\)/.test(gen) && /_topic_flag/.test(gen), 'per-block calls carry the lesson topic and can flag a drifting revision');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
