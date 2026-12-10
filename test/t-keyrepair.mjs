// The repair must reverse exactly the moves the v2 answer-key fixer made, and nothing else.
import { DatabaseSync } from 'node:sqlite';
import { repairMovedKeys, auditMovedKeys } from '../lib/migrate.js';

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name); } };

const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE assignments (id TEXT PRIMARY KEY, lesson TEXT)');
const STAMP = 'Check the working';
const q = (id, opts, key) => ({ type: 'question', id, stem: 's ' + id, options: opts.map((o, i) => ({ ...o, correct: i === key })) });

// 1. multi-quantity, key moved by the fixer: repair must put it back
const multi = q('m1', [
  { text: 'gradient = 3, y-intercept = -4', remedial: { title: STAMP, body: 'the explanation' } },
  { text: 'gradient = -4, y-intercept = 3' },
], 1);
// 2. single-quantity with the same stamp: never touched
const single = q('s1', [
  { text: '5', remedial: { title: STAMP, body: 'x' } },
  { text: '7' },
], 1);
// 3. a teacher's own switch leaves a different stamp: never touched
const taught = q('t1', [
  { text: '2, then 4', remedial: { title: 'Look at this one again', body: 'y' } },
  { text: '4, then 2' },
], 1);
db.prepare('INSERT INTO assignments VALUES (?,?)').run('L1', JSON.stringify({ blocks: [multi, single, taught], bank: [], concepts: [] }));

const before = auditMovedKeys(db, { quiet: true });
ok('audit sees the two stamped questions', before.questions === 2);

const r = repairMovedKeys(db);
ok('one lesson repaired', r.lessons === 1);
ok('only the multi-quantity question was fixed', r.fixed === 1);
ok('the single-quantity one was skipped, not fixed', r.skipped === 1);

const out = JSON.parse(db.prepare('SELECT lesson FROM assignments').get().lesson);
const keyOf = (id) => out.blocks.find((b) => b.id === id).options.findIndex((o) => o.correct === true);
ok('multi-quantity key is back on the option the fixer demoted', keyOf('m1') === 0);
ok('the fixer stamp is gone from it', !out.blocks[0].options[0].remedial);
ok('single-quantity key untouched', keyOf('s1') === 1);
ok('teacher-switched key untouched', keyOf('t1') === 1);
ok('teacher stamp untouched', out.blocks[2].options[0].remedial.title === 'Look at this one again');

const again = repairMovedKeys(db);
ok('second run is a no-op', again.lessons === 0 && again.fixed === 0);


// --- targeted corrections from a reviewed list -------------------------------------------
import { applyKeyFixes } from '../lib/migrate.js';
const db2 = new DatabaseSync(':memory:');
db2.exec('CREATE TABLE assignments (id TEXT PRIMARY KEY, lesson TEXT)');
const qq = { type: 'question', id: 'q1', stem: 'A number increased by 7 gives 25. What is the number?',
  options: [{ text: '18' }, { text: '25', correct: true }, { text: '32' }] };
db2.prepare('INSERT INTO assignments VALUES (?,?)').run('L2', JSON.stringify({ blocks: [qq], bank: [], concepts: [] }));
const before2 = applyKeyFixes(db2, [{ aid: 'L2', qid: 'q1', from: '25', to: '18', why: 'x + 7 = 25 -> x = 18' }]);
const k2 = JSON.parse(db2.prepare('SELECT lesson FROM assignments').get().lesson).blocks[0].options.findIndex((o) => o.correct === true);
ok('a reviewed correction moves the key back', k2 === 0 && before2.applied.length === 1);
const again2 = applyKeyFixes(db2, [{ aid: 'L2', qid: 'q1', from: '25', to: '18' }]);
ok('the same correction twice is a no-op', again2.applied.length === 0 && again2.skipped[0].why === 'already correct');
const stale = applyKeyFixes(db2, [{ aid: 'L2', qid: 'q1', from: '25', to: '18' }, { aid: 'L2', qid: 'q1', from: '99', to: '32' }]);
ok('an entry whose "from" does not match is refused', stale.applied.length === 0 && /not where the list said/.test(stale.skipped.map((s) => s.why).join(' ')));
const missing = applyKeyFixes(db2, [{ aid: 'NOPE', qid: 'q1', to: '18' }]);
ok('an entry for a lesson that is not there is refused', missing.applied.length === 0 && missing.skipped[0].why === 'no such lesson');
console.log((fail ? 'FAILED ' : '') + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
