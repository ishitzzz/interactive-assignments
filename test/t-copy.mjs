// Copy rules on the results page. Source-level: this asserts what the page will do, not what a
// browser showed. The browser walk of build 227 is the separate check.
import fs from 'node:fs';
const nav = fs.readFileSync(new URL('../public/nav.js', import.meta.url), 'utf8');
const t = fs.readFileSync(new URL('../public/t.html', import.meta.url), 'utf8');
let pass = 0, fail = 0;
const t1 = (name, cond) => { if (cond) pass++; else fail++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`); };
t1('a read-only key gets no "Do not share it"', /startsWith\('ro-'\)\) return `<a href="\/login">Log in<\/a>`/.test(nav));
t1('a teacher key still gets "Do not share it"', /Private teacher link\. Do not share it\./.test(nav));
t1('read-only visitors get no sim box at all', /async function checkUnverifiedSims\(\)\{\n[^}]*?if\(READONLY\) return;/.test(t));
t1('the "Sim check: N of M passed" line is gone', !/Sim check:/.test(t));
t1('one consequence sentence, one number', /The interactive simulation worked in \$\{passed\} of \$\{list\.length\} topics\. The questions and answers are unaffected\./.test(t));
t1('nothing is said before anything is checked', /const passed=list\.filter[\s\S]{0,200}?if\(checked\)\{/.test(t));
t1('the line sits at the bottom of the results', /m\.lastChild!==b\) m\.appendChild\(b\)/.test(t) && /main\.appendChild\(box\)/.test(t));
t1('the page explains one student in several pair rows', /A student who worked with different partners on different topics appears once in each of those rows\./.test(t));
t1('the read-only share blurb does not promise a sim check', /Anyone with this link can see the results and cannot change anything\./.test(t));
console.log(`\n${pass}/${pass + fail} passed`);
if (fail) process.exit(1);
