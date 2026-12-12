// The teacher page has to keep saying what the sim check found after the results paint.
// This loads the real page script in jsdom and looks at the DOM it produces, twice: a sim with a
// passing verdict (the line must be there, and must not sit inside <main>, which the results
// render replaces) and a sim with no verdict (the check frame must be started).
const assert = (await import('node:assert')).default;
const { readFileSync } = await import('node:fs');
const { JSDOM } = await import('jsdom');
let pass = 0, fail = 0;
const ok = (c, name, extra = '') => { if (c) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name, '-', extra); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const page = readFileSync('public/t.html', 'utf8').replace(/<script src="[^"]*"><\/script>/g, '');
const AID = 'abc123';
const results = { title: 'Transactions', total_students: 0, completed: 0, questions: [], concept_stats: [], students: [], strong: [], needs_help: [] };

async function run(sims) {
  const dom = new JSDOM(page, {
    url: 'http://x/t/' + AID, runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse(w) {
      w.fetch = async (u) => {
        const p = String(u);
        let body = {};
        if (p.includes('/sims')) body = sims;
        else if (p.includes('/results')) body = results;
        else if (p.includes('/jobs') || p.includes('/key-review')) body = [];
        return { ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) };
      };
      w.requestAnimationFrame = (f) => setTimeout(() => f(Date.now()), 0);
    },
  });
  await sleep(300);
  return dom;
}

const d1 = await run([{ sim_id: 'sim1', verdict: 'pass' }]);
const doc = d1.window.document;
const box = doc.getElementById('simstate');
ok(!!box, 'a passing verdict shows a sim line on the teacher page');
ok(box && /The interactive simulation worked in 1 of 1 topics\. The questions and answers are unaffected\./.test(box.textContent), 'the line is one consequence sentence with one number', box && box.textContent.slice(0, 90));
ok(box && box.parentNode === doc.querySelector('main') && doc.querySelector('main').lastChild === box, 'the sim line sits at the bottom of <main>', box && box.parentNode && box.parentNode.tagName);
ok(/No students yet/.test(doc.querySelector('main').textContent), 'the results still rendered under it');
// A second render replaces main's contents; the line must come back, at the top, exactly once.
await d1.window.load();
await sleep(200);
const again = doc.getElementById('simstate');
ok(again && again === box && doc.querySelector('main').lastChild === again, 'the sim line survives a second render, once', again ? again.parentNode.tagName : 'gone');
ok(doc.querySelectorAll('#simstate').length === 1, 'only one sim line after two renders');
ok(doc.querySelectorAll('iframe').length === 0, 'a passing sim starts no check frame');

const d2 = await run([{ sim_id: 'sim1', verdict: null }]);
const doc2 = d2.window.document;
ok(!doc2.getElementById('simstate'), 'an unchecked sim says nothing until it has been checked');
const f = doc2.querySelector('iframe');
ok(!!f && /\/sim\/sim1\/checkpage/.test(f.src), 'an unchecked sim starts its check frame', f && f.src);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
