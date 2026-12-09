import assert from 'node:assert';
import { applyPicks, review, questionsOf } from '../lib/keycheck.js';
const mk = (id, ci) => ({ id, type: 'question', stem: 's' + id, options: [0, 1, 2].map((i) => ({ text: 'o' + i, correct: i === ci, remedial: i === ci ? undefined : { title: 't', body: 'b' } })) });
const lesson = { blocks: [mk('q1', 0), mk('q2', 1), { type: 'text' }], bank: [mk('b1', 2), mk('b2', 0)] };
const qs = questionsOf(lesson); assert.equal(qs.length, 4);
const r = applyPicks(qs, { q1: 0, q2: 2, b1: 2 });
assert.deepEqual(r, { agree: 2, disputed: 1, unchecked: 1 });
assert.equal(lesson.blocks[1].keycheck, 'disputed'); assert.equal(lesson.blocks[1].keyalt, 2);
assert.equal(review(lesson, 'q1', 'switch'), null);
review(lesson, 'q2', 'keep'); assert.equal(lesson.blocks[1].keycheck, 'approved'); assert.equal(lesson.blocks[1].options[1].correct, true);
lesson.blocks[1].keycheck = 'disputed'; lesson.blocks[1].keyalt = 2;
review(lesson, 'q2', 'switch');
const o = lesson.blocks[1].options; assert.equal(o.filter((x) => x.correct).length, 1); assert.equal(o[2].correct, true); assert(o[1].remedial.body);
applyPicks(qs, { q2: 0 }); assert.equal(lesson.blocks[1].keycheck, 'approved');
assert.equal(review(lesson, 'nope', 'keep'), null);
console.log('keys ok');
const B = process.env.BASE;
if (B) {
  const sd = await (await fetch(B + '/api/dev/seed', { method: 'POST' })).json();
  let x = await fetch(B + `/api/assignments/${sd.id}/key-review?key=bad`); assert.equal(x.status, 403);
  x = await fetch(B + `/api/assignments/${sd.id}/key-review?key=${sd.key}`); const j = await x.json(); assert(j.total > 0); assert(Array.isArray(j.disputed));
  x = await fetch(B + `/api/assignments/${sd.id}/key-review`, { method: 'POST', body: JSON.stringify({ key: sd.key, qid: 'zzz', action: 'keep' }) }); assert.equal(x.status, 404);
  x = await fetch(B + `/api/assignments/${sd.id}/key-review`, { method: 'POST', body: JSON.stringify({ key: sd.key, qid: 'q1', action: 'bad' }) }); assert.equal(x.status, 400);
  console.log('keys api ok');
}
