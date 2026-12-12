// A wrong answer closes the item, and the same question does not come back.
// Verified on the room state machine itself, not on the page: this is the rule the teacher sees.
import { db } from '../lib/db.js';
import { createRoom, join, act } from '../lib/room.js';

let pass = 0, fail = 0;
const t = (n, ok, extra) => { if (ok) { pass++; console.log('ok   ' + n); } else { fail++; console.log('FAIL ' + n + (extra ? ' :: ' + extra : '')); } };
const AID = 'testclose' + Date.now().toString(36);
const lesson = {
  title: 'Closing an item', summary: 'x', language: 'en',
  concepts: [{ id: 'c1', name: 'Adding', reteach: { title: 'r', body: 'Add the parts.' } }],
  blocks: [{ id: 'q1', type: 'question', concept: 'c1', stem: 'What is 2 + 2?', hint: 'Count on.', difficulty: 2, explanation: 'Two and two make four.',
    options: [{ text: '4', correct: true }, { text: '5', correct: false, misconception: 'counted past', remedial: { title: 'Not quite', body: 'You counted one past.' } }] }],
  bank: [],
};
db.prepare("INSERT INTO assignments(id,teacher_key,topic,level,board,language,status,lesson,created_at) VALUES(?,?,?,?,?,?,'ready',?,?)")
  .run(AID, 'k', 'closing', 'High school', 'CBSE', 'en', JSON.stringify(lesson), Date.now());

const st = createRoom(AID);
join(st, 'Asha');
const qid = st.seq[0];
const wrong = act(st, 'Asha', { type: 'answer', qid, option: 1, ms: 1200 }, () => {});
t('the wrong answer is accepted', !wrong.error, wrong.error);
const A = st.answers[qid];
t('the item is closed', A.closed === true);
t('the right option is recorded for showing', A.reveal === 0, String(A.reveal));
const rev = (A.feedback || []).find((f) => f.revealed);
t('the reason goes out with the answer', !!(rev && rev.explanation), JSON.stringify(rev || null));
t('the item is not marked correct', A.correct === false);
const again = act(st, 'Asha', { type: 'answer', qid, option: 0, ms: 500 }, () => {});
t('the same item cannot be answered again', !!again.error, JSON.stringify(again));
const next = act(st, 'Asha', { type: 'next' }, () => {});
t('the student can move on from a closed item', !next.error, next.error);
t('the next block is not the same question', st.seq[st.idx] !== qid, st.seq[st.idx]);

console.log('\n' + pass + '/' + (pass + fail) + ' passed');
process.exit(fail ? 1 : 0);
