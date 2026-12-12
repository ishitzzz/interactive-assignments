// A lesson whose questions stage failed must not look finished anywhere a person looks.
import fs from 'node:fs';
const shared = fs.readFileSync(new URL('../lib/shared.js', import.meta.url), 'utf8');
const page = fs.readFileSync(new URL('../public/a.html', import.meta.url), 'utf8');
const dash = fs.readFileSync(new URL('../public/dashboard.html', import.meta.url), 'utf8');
const auth = fs.readFileSync(new URL('../routes/auth.js', import.meta.url), 'utf8');
let pass = 0, fail = 0;
const t = (n, c) => { if (c) pass++; else fail++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}`); };
t('a failed questions stage marks the lesson', /lesson\.questionsFailed = plainCheck\(e\.message\) \|\| 'The questions did not finish\.'/.test(shared));
t('the mark is saved with the lesson', /lesson\.questionsFailed = plainCheck[\s\S]{0,220}?UPDATE assignments SET lesson=\? WHERE id=\?/.test(shared));
t('a successful questions stage clears the mark', /delete lesson\.questionsFailed;/.test(shared));
t('the student payload carries the mark', /questionsFailed: l\.questionsFailed \|\| '',/.test(shared));
t('the student page says it in words', /This lesson is missing its practice questions\./.test(page));
t('the dashboard row says it too', /No questions/.test(dash));
t('the assignment list computes it from the stage record', /const bj = db\.prepare\("SELECT status FROM jobs WHERE aid=\? AND stage='bank'"\)/.test(auth));
console.log(`\n${pass}/${pass + fail} passed`);
if (fail) process.exit(1);
