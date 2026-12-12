// A build that settles with a failed stage must say so on the page it finishes on. Before this,
// the panel switched to "Ready." and the failed simulation disappeared from the teacher's screen.
const { readFileSync } = await import('node:fs');
const { JSDOM } = await import('jsdom');
let pass = 0, fail = 0;
const ok = (c, name, extra = '') => { if (c) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name, '-', extra); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const page = readFileSync('public/new.html', 'utf8').replace(/<script src="[^"]*"><\/script>/g, '');

async function run(status) {
  const dom = new JSDOM(page, {
    url: 'https://x/new', runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse(w) {
      w.fetch = async (u, o) => {
        const p = String(u);
        let body = {};
        if (p === '/api/assignments') body = { id: 'aaa111', teacher_key: 'k' };
        else if (p.includes('/status')) {
          const st2 = JSON.parse(JSON.stringify(status));
          if (w.__swap) st2.stages = st2.stages.map((x) => x.stage === 'sims' ? { ...x, error: 'a later reason from the retry' } : x);
          body = st2;
        }
        return { ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) };
      };
      w.requestAnimationFrame = (f) => setTimeout(() => f(Date.now()), 0);
      w.HTMLElement.prototype.scrollIntoView = () => {};
    },
  });
  const w = dom.window, d = w.document;
  d.getElementById('topic').value = 'Transactions and concurrency';
  d.getElementById('level').value = 'B.Tech 2nd Year';
  d.getElementById('f').dispatchEvent(new w.Event('submit'));
  await sleep(400);
  return d;
}

const failedBuild = { status: 'ready', progress: 'Ready, but some steps failed', has_lesson: true, error: null,
  stages: [ { stage: 'lesson', status: 'done', attempts: 1, error: '' }, { stage: 'bank', status: 'done', attempts: 1, error: '4 questions by a-model:free' },
            { stage: 'keys', status: 'done', attempts: 1, error: '' }, { stage: 'resources', status: 'done', attempts: 1, error: '' },
            { stage: 'sims', status: 'failed', attempts: 1, error: 'no control changes anything; 9 controls' } ],
  sims: [ { sim_id: 'sim1', verdict: null } ], llm: { model: 'a-model:free' } };

const d1 = await run(failedBuild);
// A retry elsewhere changes the reason; the page must pick the newer one up on its slow look.
d1.defaultView.__swap = true;
const out = d1.getElementById('out').textContent;
ok(/some steps failed/.test(out), 'a settled build with a failed stage does not say a bare "Ready."', out.slice(0, 80));
ok(/Simulation: failed/.test(out), 'the failed stage is named in the stage list', out.slice(0, 300));
ok(/no control changes anything/.test(out), 'the reason the stage gave is on the page', out.slice(0, 300));
ok(/Simulation check: not checked yet/.test(out), 'the sim check state is still shown');
ok(/\/a\/aaa111/.test(d1.getElementById('out').innerHTML), 'the student link is still there');
await sleep(8600);
ok(/a later reason from the retry/.test(d1.getElementById('out').textContent), 'a settled failed build picks up a newer reason instead of keeping the first', d1.getElementById('out').textContent.slice(0, 200));

const done = JSON.parse(JSON.stringify(failedBuild));
done.stages = done.stages.map((x) => ({ ...x, status: 'done', error: '' }));
done.progress = 'Ready';
const d2 = await run(done);
const out2 = d2.getElementById('out').textContent;
ok(/^Ready\./.test(out2.trim()) && !/some steps failed/.test(out2), 'a clean build still reads Ready.', out2.slice(0, 60));
ok(!/Build/.test(out2), 'a clean build does not show the stage list');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
