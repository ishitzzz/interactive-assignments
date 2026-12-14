// One failing block must not take the whole lesson with it, and the fallback must never be silent.
// The order is: repair once, then replace the block in place with a line that says so, and mark the
// lesson degraded when more than one block had to go.
import { validateLesson, repairCheckedBlocks, noticeBlockFor } from '../lib/generate.js';
let pass = 0, fail = 0; const ok = (n, c, x = '') => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + x)); };
const lesson = () => ({
  title: 'Supply and demand for tea', summary: 's', language: 'English',
  concepts: [{ id: 'c1', name: 'Tea market', reteach: { body: 'b' } }],
  blocks: [
    { id: 't1', type: 'text', concept: 'c1', heading: 'Tea', body: 'A market.' },
    { id: 'g1', type: 'graph', concept: 'c1', title: 'Supply and demand for tea', xmin: 0, xmax: 10, ymin: -10, ymax: 10, params: [], series: [{ expr: '5 - x' }] },
    { id: 't2', type: 'text', concept: 'c1', heading: 'Price', body: 'Price clears the market.' },
  ],
});
const l1 = validateLesson(lesson(), { depth: false, allowNoQuestions: true });
ok('the check records the fault instead of throwing', Array.isArray(l1.blockProblems) && l1.blockProblems.length === 1 && /below zero/.test(l1.blockProblems[0].why), JSON.stringify(l1.blockProblems));
ok('the lesson still has all three blocks', l1.blocks.length === 3, 'n=' + l1.blocks.length);

const l2 = await repairCheckedBlocks(l1, { repair: async () => null });
const notice = l2.blocks.find((b) => b.id === 'g1');
ok('a block that cannot be repaired is replaced in place', notice && notice.notice === 'graph', JSON.stringify(notice && notice.type));
ok('the notice says so in words the student reads', /could not be built for this lesson/.test(String(notice && notice.body)), String(notice && notice.body));
ok('the rest of the lesson is untouched', l2.blocks.length === 3 && l2.blocks[0].type === 'text' && l2.blocks[2].type === 'text');
ok('one dropped block is recorded', l2.blocksDropped === 1, 'dropped=' + l2.blocksDropped);
ok('one dropped block does not mark the lesson degraded', !l2.degraded, String(l2.degraded));

const l3 = validateLesson({ ...lesson(), blocks: [lesson().blocks[1], { ...lesson().blocks[1], id: 'g2' }] }, { depth: false, allowNoQuestions: true });
const l4 = await repairCheckedBlocks(l3, { repair: async () => null });
ok('two dropped blocks mark the lesson degraded', /2 blocks/.test(String(l4.degraded)), String(l4.degraded));

const l5 = validateLesson(lesson(), { depth: false, allowNoQuestions: true });
const l6 = await repairCheckedBlocks(l5, { repair: async (b) => ({ ...b, xmax: 4 }) });
const fixed = l6.blocks.find((b) => b.id === 'g1');
ok('a repair that passes keeps the block', fixed && fixed.type === 'graph' && fixed.xmax === 4, JSON.stringify(fixed && fixed.xmax));
ok('a repaired lesson has nothing dropped', !l6.blocksDropped, String(l6.blocksDropped));
ok('the notice keeps the block id so nothing else moves', noticeBlockFor({ id: 'g9', type: 'graph', concept: 'c1', title: 'X' }, 'why').id === 'g9');
console.log(`\n${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
