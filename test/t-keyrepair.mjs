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

console.log((fail ? 'FAILED ' : '') + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
