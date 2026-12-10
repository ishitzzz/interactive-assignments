import assert from 'node:assert';
import { topicState, cardTopicState } from '../public/topic-state.js';
import { summarize } from '../lib/results.js';

const eq = (a, b, m) => assert.deepStrictEqual(a, b, m);

eq(topicState({ answered: 0, skipped: 0 }).kind, 'not_started', 'nobody has seen it');
eq(topicState({ answered: 0, skipped: 0 }).label, 'not started', 'not started wording');
eq(topicState({ answered: 0, skipped: 2, total: 2 }).label, 'skipped all 2', 'skipped all wording');
eq(topicState({ answered: 0, skipped: 1, total: 1 }).label, 'skipped', 'one skipped does not say all');
eq(topicState({ answered: 0, skipped: 1, total: 2 }).label, 'skipped 1 of 2', 'part skipped wording');
eq(topicState({ answered: 1, skipped: 1, total: 2 }).kind, 'scored', 'one answered is scored');
eq(topicState({ answered: 1, skipped: 1, total: 2 }).label, '', 'scored has no label');
eq(cardTopicState({ answered: 0, skipped: 0 }), null, 'card drops not started');
eq(cardTopicState({ answered: 0, skipped: 1, total: 1 }).label, 'skipped', 'card keeps skipped');

const lesson = (concepts, blocks) => ({ title: 'T', concepts, blocks, bank: [] });
const q = (id, concept) => ({ id, type: 'question', concept, stem: id, options: [{ text: 'a', correct: true }, { text: 'b' }] });
const ans = (student, block, correct = true) => ({ student, ts: 1, type: 'answer', block, data: JSON.stringify({ correct, ms: 500, room: 'r1' }) });
const skip = (student, block) => ({ student, ts: 2, type: 'skip', block, data: JSON.stringify({ room: 'r1' }) });

const one = lesson([{ id: 'c1', name: 'Topic A' }, { id: 'c2', name: 'Topic B' }], [q('q1', 'c1'), q('q2', 'c2')]);
let r = summarize(one, []);
eq(r.concept_stats.map((c) => c.state.label), ['not started', 'not started'], 'fresh lesson reads not started on both topics');
eq(r.students.length, 0, 'fresh lesson has no student rows');

r = summarize(one, [skip('Ana', 'q1'), skip('Ana', 'q2')]);
eq(r.concept_stats.map((c) => c.state.label), ['skipped', 'skipped'], 'one skipped topic reads skipped');
eq(r.concept_stats.map((c) => c.avg), [null, null], 'skipping leaves no average');
eq(r.students[0].concepts.map((c) => c.state.label), ['skipped', 'skipped'], 'student row says skipped too');

r = summarize(one, [ans('Ana', 'q1'), skip('Ana', 'q2')]);
eq(r.concept_stats[0].state.kind, 'scored', 'answered topic is scored');
eq(r.concept_stats[0].avg, 1, 'first try right is full marks');
eq(r.concept_stats[1].state.label, 'skipped', 'the skipped topic still says skipped');
eq(r.students[0].concepts[0].mastery, 1, 'student keeps full mastery on the answered topic');

const two = lesson([{ id: 'c1', name: 'Topic A' }], [q('q1', 'c1'), q('q2', 'c1')]);
r = summarize(two, [ans('Ana', 'q1'), skip('Ana', 'q2')]);
eq(r.concept_stats[0].avg, 1, 'a skip in the same topic does not lower the score');
eq(r.concept_stats[0].answered, 1, 'denominator counts answered only');
eq(r.concept_stats[0].skipped, 1, 'skip is counted separately');

console.log('three-state: 20 assertions passed');
