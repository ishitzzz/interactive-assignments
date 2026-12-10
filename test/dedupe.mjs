import assert from 'node:assert';
import { dedupeBank, containment } from '../lib/dedupe.js';

const q = (id, concept, stem) => ({ id, concept, stem });

const CORE1 = 'Which process changes liquid water into water vapour?';
const BON1 = 'A puddle of water on a sunny day slowly disappears. Which process changes the liquid water into water vapour?';
const CORE2 = 'After rain falls on the ground, where does much of it collect?';
const BON2 = 'After rain falls onto a grassy field, where does much of the water collect?';
const TRANS = 'How does transpiration pull water up through a plant stem?';
const SAME_TOPIC_DIFF = 'A ray strikes a plane mirror at an angle of 30 degrees with the mirror surface. What is the angle of reflection?';
const ANGLE = 'The angle of incidence is measured between the incident ray and the normal.';

// containment sanity on the panel's verbatim strings
assert.ok(containment(CORE1, BON1) >= 0.99, 'case 1 verbatim is caught by overlap');
assert.ok(containment(CORE2, BON2) > 0.55 && containment(CORE2, BON2) < 0.85, 'case 2 lands in the model band');
assert.ok(containment(CORE2, TRANS) < 0.2, 'transpiration is nowhere near the rain question');

// case 1: exact overlap is dropped without asking the model at all
let asked = 0;
let r = await dedupeBank([q('a', 'c1', CORE1), q('b', 'c1', BON1)], { ask: async () => { asked++; return '1: dup'; } });
assert.deepStrictEqual(r.kept.map((x) => x.id), ['a'], 'case 1 bonus dropped');
assert.strictEqual(asked, 0, 'case 1 never reaches the model');

// case 2: in the band, the model says duplicate, so the bonus goes
r = await dedupeBank([q('a', 'c1', CORE2), q('b', 'c1', BON2)], { ask: async () => '1: dup' });
assert.deepStrictEqual(r.kept.map((x) => x.id), ['a'], 'case 2 bonus dropped on the model verdict');

// case 2 with the model saying different: both stay
r = await dedupeBank([q('a', 'c1', CORE2), q('b', 'c1', BON2)], { ask: async () => '1: different' });
assert.deepStrictEqual(r.kept.map((x) => x.id), ['a', 'b'], 'a different verdict keeps both');

// transpiration against the rain question: never asked, always kept
asked = 0;
r = await dedupeBank([q('a', 'c1', CORE2), q('b', 'c1', TRANS)], { ask: async () => { asked++; return '1: dup'; } });
assert.deepStrictEqual(r.kept.map((x) => x.id), ['a', 'b'], 'transpiration survives');
assert.strictEqual(asked, 0, 'transpiration is never sent to the model');

// fail open: the model throws, everything is kept
r = await dedupeBank([q('a', 'c1', CORE2), q('b', 'c1', BON2)], { ask: async () => { throw new Error('model down'); } });
assert.deepStrictEqual(r.kept.map((x) => x.id), ['a', 'b'], 'an error keeps every question');
assert.strictEqual(r.failed, true, 'the failure is reported');

// fail open: unparseable answer keeps the question
r = await dedupeBank([q('a', 'c1', CORE2), q('b', 'c1', BON2)], { ask: async () => 'I think these are quite similar, hard to say.' });
assert.deepStrictEqual(r.kept.map((x) => x.id), ['a', 'b'], 'a vague answer keeps the question');

// a stray number that is not a pair index is ignored
r = await dedupeBank([q('a', 'c1', CORE2), q('b', 'c1', BON2)], { ask: async () => '7: dup' });
assert.deepStrictEqual(r.kept.map((x) => x.id), ['a', 'b'], 'out of range verdict is ignored');

// bonus against bonus is compared too
r = await dedupeBank([q('a', 'c1', CORE2), q('b', 'c1', BON2), q('c', 'c1', 'Where does the rain water go after it falls on a grassy field?')], { ask: async () => '1: different\n2: dup' });
assert.ok(!r.kept.some((x) => x.id === 'c'), 'two bonus cards repeating each other are caught');

// different topics never compare
asked = 0;
r = await dedupeBank([q('a', 'c1', CORE2), q('b', 'c2', BON2)], { ask: async () => { asked++; return '1: dup'; } });
assert.deepStrictEqual(r.kept.map((x) => x.id), ['a', 'b'], 'different topics are left alone');
assert.strictEqual(asked, 0, 'no call across topics');

// same topic, genuinely different question at 0.80-ish overlap is kept when the model says different
r = await dedupeBank([q('a', 'c1', ANGLE), q('b', 'c1', SAME_TOPIC_DIFF)], { ask: async () => '1: different' });
assert.deepStrictEqual(r.kept.map((x) => x.id), ['a', 'b'], 'shared topic words alone do not drop a question');

console.log('dedupe: 17 assertions passed');
