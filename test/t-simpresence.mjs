// Sim presence: a lesson the model returned without a sim block still gets one, built from the
// concept through the shape router. Live, an Ohm's law lesson shipped Ready with a clean row, a
// 10 ms sims stage and nothing for the student to touch.
import { ensureSimBlocks, specShape } from '../lib/generate.js';

let pass = 0, fail = 0;
const t = (name, ok, extra) => { if (ok) { pass++; console.log('ok   ' + name); } else { fail++; console.log('FAIL ' + name + (extra ? ' :: ' + extra : '')); } };

const bare = (title, names) => ({ title, concepts: names.map((n, i) => ({ id: 'c' + (i + 1), name: n })), blocks: names.map((n, i) => ({ type: 'text', concept: 'c' + (i + 1), body: 'x' })) });

const ohm = bare("Ohm's law: the relationship between voltage, current and resistance", ['Current and voltage', 'Resistance']);
ensureSimBlocks(ohm);
const osim = ohm.blocks.filter((b) => b.type === 'sim');
t('lesson with no sim gains exactly one', osim.length === 1, 'got ' + osim.length);
t('added sim points at a real concept', ohm.concepts.some((c) => c.id === osim[0].concept), osim[0] && osim[0].concept);
t('added sim has a title and a goal', !!(osim[0].title && osim[0].goal));
t('added sim is marked as added', osim[0].added_for_presence === true);
t('added sim routes to a shape, not freeform', specShape(osim[0], ohm) !== 'freeform', specShape(osim[0], ohm));

const sd = bare('Supply and demand: how price and quantity reach equilibrium', ['Price and quantity']);
ensureSimBlocks(sd);
t('supply and demand added sim routes to meet', specShape(sd.blocks.find((b) => b.type === 'sim'), sd) === 'meet');

const bst = bare('Binary search trees', ['Search depth']);
ensureSimBlocks(bst);
t('binary search tree added sim routes to grow', specShape(bst.blocks.find((b) => b.type === 'sim'), bst) === 'grow');

const kept = { title: 't', concepts: [{ id: 'c1', name: 'a' }], blocks: [{ type: 'sim', id: 'sim1', concept: 'c1' }, { type: 'text', concept: 'c1' }] };
ensureSimBlocks(kept);
t('a lesson that already has a sim keeps exactly one', kept.blocks.filter((b) => b.type === 'sim').length === 1);

const none = { title: 't', blocks: [{ type: 'text' }] };
ensureSimBlocks(none);
t('a lesson with no concepts is left alone', none.blocks.filter((b) => b.type === 'sim').length === 0);

console.log('\n' + pass + '/' + (pass + fail) + ' passed');
process.exit(fail ? 1 : 0);
