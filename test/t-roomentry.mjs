// Where a student lands when they open a lesson. The room keeps one cursor for the group, and that is
// correct for a group working together, but a newcomer must not inherit it: a student with no record
// for this room starts at block 1, a student who has been here resumes their own block, and joining
// never moves the room's cursor. This is the bug that cost every student the opening of any lesson
// somebody had already worked through, and it was invisible because the page looked normal.
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
const DB = '/tmp/t-roomentry.sqlite'; rmSync(DB, { force: true });
const B = 'http://localhost:3453';
const s = spawn('node', ['server.js'], { env: { ...process.env, IA_DB: DB, PORT: '3453', IA_SEED: '1', IA_NO_OTF: '1' }, stdio: 'ignore' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const j = async (m, u, b) => { const r = await fetch(B + u, { method: m, headers: { 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); return [r.status, await r.json().catch(() => null)]; };
let pass = 0, fail = 0; const ok = (n, c, x = '') => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + x)); };
try {
  await wait(2500);
  const sd = (await j('POST', '/api/dev/seed'))[1];
  const [, r] = await j('POST', `/api/assignments/${sd.id}/room`, { name: 'Ana' });
  const rid = r.room || r.id;
  ok('room created', !!rid, JSON.stringify(r));

  const state = async (name) => (await j('GET', `/api/room/${rid}/state?name=${encodeURIComponent(name)}&join=1`))[1];
  const next = async (name) => j('POST', `/api/room/${rid}/act`, { name, type: 'next', skip: true });

  // The order the room serves must be the lesson's order, by id and by heading. This is the other
  // half of the bug: a room built mid-build served the right lesson in the wrong order.
  const [, lesson] = await j('GET', `/api/assignments/${sd.id}`);
  const fresh = await state('Zoe');
  const want = lesson.blocks[0];
  const got = (fresh?.blocks || [])[0];
  const wantId = want.id || want.bid;
  ok('the first block a student sees is the lesson\'s first block', !!got && (!wantId || got.bid === wantId), 'got ' + (got && got.bid) + ' want ' + wantId);
  ok('and it carries the lesson\'s first heading', got && String(got.heading || got.title || '') === String(want.heading || want.title || ''), 'got ' + (got && (got.heading || got.title)) + ' want ' + (want.heading || want.title));

  // Ana walks to block 4 (index 3) and stops there. Her own position is now 3.
  let ana = await state('Ana');
  for (let i = 0; i < 3; i++) { await next('Ana'); ana = await state('Ana'); }
  ok('Ana walked to block 4', ana?.idx === 3, 'idx=' + ana?.idx);

  // Ben has never been in this room. He must land at the start, not where the room is.
  const ben = await state('Ben');
  ok('a newcomer lands on block 1 with the cursor at block 4', ben?.idx === 0, 'idx=' + ben?.idx);
  ok('joining did not move the room cursor', ben?.roomIdx === 3, 'roomIdx=' + ben?.roomIdx);

  // Ben is present and behind the room. Advancing brings him up to the room instead of refusing: the
  // room's block is a question he was never shown, and judging it left him with a page he could not
  // move off. This is the demo-room deadlock: idx 0, roomIdx 4, "answer the question first", nothing
  // on screen to answer.
  const benNext = await next('Ben');
  ok('a newcomer behind the room is not refused', benNext[0] === 200 && !benNext[1]?.error, JSON.stringify(benNext[1]));
  const ben2 = await state('Ben');
  ok('a student behind the room is brought up to it', ben2?.idx === 3, 'idx=' + ben2?.idx);

  // Ana was away while the room moved on. She comes back to her own block.
  const ana2 = await state('Ana');
  ok('a student who was away resumes their own block', ana2?.idx === 3, 'idx=' + ana2?.idx);

  // And a third student who has never been here still starts at the beginning.
  const carla = await state('Carla');
  ok('a second newcomer also starts at block 1', carla?.idx === 0, 'idx=' + carla?.idx);
  // The room's cursor is where the group left it: Ana walked it to 3, and Ben catching up did not
  // move it, because a student joining the room at the room's block is not the room advancing.
  ok('the room cursor is still where the group left it', carla?.roomIdx === 3, 'roomIdx=' + carla?.roomIdx);
} catch (e) {
  fail++; console.log('FAIL threw ' + e.message);
} finally {
  s.kill('SIGTERM');
}
console.log(`\n${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
