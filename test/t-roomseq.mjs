// The room's order must come from the lesson, not from a copy taken when the room was created. This
// is the unit half of the bug that put a student on the wrong block: a lesson that is still being
// written keeps changing, and a room made mid-build served the right lesson in the wrong order.
import { syncSeq } from '../lib/room.js';
let pass = 0, fail = 0; const ok = (n, c, x = '') => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + x)); };
const lesson = (ids) => ({ title: 'x', summary: '', concepts: [{ id: 'c1', name: 'One', reteach: { body: 'b' } }], language: 'English', blocks: ids.map((id) => ({ id, bid: id, type: 'text', heading: id, body: 'b', concept: 'c1' })) });
const st = { id: 'r1', aid: 'a1', seq: ['b1', 'b2', 'b3'], idx: 2, memberIdx: { Ana: 2 }, members: { Ana: {} }, answers: {}, mastery: {} };
ok('an old room is rewritten to the lesson order', syncSeq(st, lesson(['b3', 'b1', 'b2'])) === true);
ok('the sequence now matches the lesson', st.seq.join(',') === 'b3,b1,b2', st.seq.join(','));
ok('a version is recorded', typeof st.seqV === 'string' && st.seqV.length > 3, String(st.seqV));
ok('a second read changes nothing', syncSeq(st, lesson(['b3', 'b1', 'b2'])) === false);
const before = st.seq.slice();
ok('a lesson rewrite moves the room with it', syncSeq(st, lesson(['b2', 'b3', 'b1', 'b4'])) === true && st.seq.join(',') === 'b2,b3,b1,b4', st.seq.join(','));
ok('the sequence really changed', before.join(',') !== st.seq.join(','));
st.idx = 99; syncSeq(st, lesson(['b9']));
ok('a cursor past the end of a shorter lesson goes back to the start', st.idx === 0, 'idx=' + st.idx);
ok('a member position past the end is reset too', st.memberIdx.Ana === 0, 'Ana=' + st.memberIdx.Ana);
console.log(`\n${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
