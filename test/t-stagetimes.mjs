// Build timing is a measurement only if the build wrote the timestamps itself. This asserts the
// write path, the log line, and the arithmetic that turns the rows into the two numbers a teacher
// is shown: how long until the student link works, and how long the whole build took.
import fs from 'node:fs';
import assert from 'node:assert';
import { db } from '../lib/db.js';
import { buildTiming } from '../lib/stagetimes.js';

let pass = 0, fail = 0;
const t = (name, cond) => { if (cond) pass++; else fail++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`); };

const shared = fs.readFileSync(new URL('../lib/shared.js', import.meta.url), 'utf8');
t('setJob writes a start time', /INSERT OR REPLACE INTO jobs\(aid,stage,status,attempts,error,updated,started_at,finished_at\)/.test(shared));
t('a running row takes the current time as its start', /const started = status === 'running' \? now : Number\(r\?\.started_at \|\| now\);/.test(shared));
t('a finished row keeps the start it had', /const finished = status === 'running' \? null : now;/.test(shared));
t('every transition logs one line', /console\.log\(`\[stage\] \$\{aid\} \$\{stage\} \$\{status\} \$\{finished \? finished - started : 0\}ms`\)/.test(shared));

// The arithmetic, on rows written by hand, through the same function the API and dashboard use.
const AID = 't_stagetimes';
db.prepare("DELETE FROM jobs WHERE aid=?").run(AID);
db.prepare("DELETE FROM assignments WHERE id=?").run(AID);
db.prepare("INSERT INTO assignments(id,teacher_key,status,created_at,gen_started_at) VALUES(?,?,?,?,?)").run(AID, 'k', 'ready', 1000, 1000);
const put = (stage, status, s, f) => db.prepare('INSERT OR REPLACE INTO jobs(aid,stage,status,attempts,error,updated,started_at,finished_at) VALUES(?,?,?,?,?,?,?,?)').run(AID, stage, status, 1, '', f || s, s, f);
put('lesson', 'done', 1000, 41250);
put('bank', 'done', 41250, 70000);
put('sims', 'done', 70000, 154000);
put('keys', 'done', 154000, 158000);
const tm = buildTiming(db, AID);
t('the student link is live when the lesson text finished', tm.link_at === 41250);
t('that is 40.25 seconds from the start of the build', tm.link_ms === 40250);
t('the whole build is measured from the same start', tm.total_ms === 157000);
t('the sim stage is measured on its own', tm.stages.find((x) => x.stage === 'sims').ms === 84000);
t('stages are listed slowest first', tm.stages[0].stage === 'sims');

// A retry moves the start forward. Finished rows from the earlier run must not produce a negative
// time or an invented link time.
db.prepare('UPDATE assignments SET gen_started_at=? WHERE id=?').run(200000, AID);
put('sims', 'done', 200000, 210000);
const rt = buildTiming(db, AID);
t('a retry does not count the earlier run', rt.link_ms === null);
t('a retry measures its own stages', rt.stages.find((x) => x.stage === 'sims').ms === 10000);
t('a retry total starts at the retry', rt.total_ms === 10000);

// The dashboard reads it without a shell.
const dash = fs.readFileSync(new URL('../public/dashboard.html', import.meta.url), 'utf8');
t('the dashboard row shows a build time', /built in \$\{fmtMs\(x\.build\.total_ms\)\}/.test(dash));
t('the row also shows when the student link went live', /link live in '\+fmtMs\(x\.build\.link_ms\)/.test(dash));
const auth = fs.readFileSync(new URL('../routes/auth.js', import.meta.url), 'utf8');
t('the assignment list carries the timing', /const bt = buildTiming\(db, r\.id\);/.test(auth));

db.prepare("DELETE FROM jobs WHERE aid=?").run(AID);
db.prepare("DELETE FROM assignments WHERE id=?").run(AID);
console.log(`\n${pass}/${pass + fail} passed`);
if (fail) process.exit(1);
