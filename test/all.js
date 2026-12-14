import { spawn, execFileSync } from 'node:child_process';
import { rmSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
const env = { ...process.env, IA_DB: '/tmp/ia-test.sqlite', PORT: '3400' };
rmSync('/tmp/ia-test.sqlite', { force: true });
// The packaging guard runs first: if a build could carry data or a credential,
// nothing below matters.
// A failing file must not hide the files after it. This runner used to throw on the first red file,
// so one stale test stopped the run and the last nineteen files were never executed - which is
// exactly how a stale watchdog test sat red for weeks while nobody could see the rest was green.
// Every file is run, every failure is recorded, and the run ends with one summary line.
// The whole suite does not fit in one shell call on this box: it was still running when a 112 s cap
// killed it, and a detached process does not survive the call. So the run splits in two halves by
// call order: IA_SUITE_PART=1 runs files 1-30, IA_SUITE_PART=2 runs the rest, and with no part set it
// runs everything (which needs a shell window longer than 120 s). Each half prints its own summary.
const PART = Number(process.env.IA_SUITE_PART || 0);
const HALF = 30;
let fileIndex = 0;
let filesRun = 0;
let filesSkipped = 0;
const failedFiles = [];
const run = (file, opts = {}) => {
  fileIndex++;
  if ((PART === 1 && fileIndex > HALF) || (PART === 2 && fileIndex <= HALF)) { filesSkipped++; return 'skipped'; }
  filesRun++;
  try { execFileSync('node', [file], { stdio: 'inherit', ...opts }); return true; }
  catch (e) {
    failedFiles.push(file + (e && e.status != null ? ' (exit ' + e.status + ')' : ''));
    console.error('FAILED ' + file);
    return false;
  }
};
run('test/packguard.mjs', { stdio: 'inherit' });
const seed = execFileSync('node', ['test/seed.js'], { env, encoding: 'utf8', timeout: 300000 });
const aid = seed.match(/ID (\w+)/)[1];
const srv = spawn('node', ['server.js'], { env, stdio: 'inherit' });
await new Promise((r) => setTimeout(r, 1500));
run('test/options.js', { stdio: 'inherit' });
run('test/ladder.mjs', { stdio: 'inherit' });
// The budget and the sufficiency metric are deterministic and need no model call: both must stay
// green offline.
run('test/budget.mjs', { stdio: 'inherit' });
// Declared-line domains are pure arithmetic: the code owns where a straight-line curve ends.
run('test/linechart.mjs', { stdio: 'inherit' });
run('test/strikes.mjs', { stdio: 'inherit' });
// Build timing: the stage rows carry their own start and finish, and the numbers are read off them.
run('test/t-stagetimes.mjs', { stdio: 'inherit' });
// A lesson is served concept by concept: the publisher hands over each finished concept.
run('test/t-partial.mjs', { stdio: 'inherit' });
// The planner splits a topic into its real ideas, two to four, and writes them at once.
run('test/t-planner.mjs', { stdio: 'inherit' });
// Questions are written one concept at a time when a lesson has more than one.
run('test/t-qsplit.mjs', { stdio: 'inherit' });
// The reference sim for a two-things-meet topic: both curves, the intersection, a control that moves it.
run('test/t-simref.mjs', { stdio: 'inherit' });
// Publishing a version re-runs the check on the new bytes.
run('test/t-simrecheck.mjs', { stdio: 'inherit' });
// A sim may not shadow the page hooks with helpers of the same name.
run('test/t-simshadow.mjs', { stdio: 'inherit' });
// Which lane a concept takes: a tested shape or freeform.
run('test/t-routing.mjs', { stdio: 'inherit' });
// The worked-example verifier reads both block shapes a lesson can use.
run('test/t-workedshape.mjs', { stdio: 'inherit' });
run('test/t-simpresence.mjs', { stdio: 'inherit' });
// Where a student lands on entry: a newcomer starts at the beginning, a returning student resumes.
run('test/t-roomentry.mjs', { stdio: 'inherit' });
// The room's order comes from the lesson, not from a copy taken when the room was created.
run('test/t-roomseq.mjs', { stdio: 'inherit' });
// One failing block must not take the lesson with it, and the fallback is never silent.
run('test/t-blockrepair.mjs', { stdio: 'inherit' });
// The lane says what the picture must be; the spec must be that kind of picture.
run('test/t-simshape.mjs', { stdio: 'inherit' });
// The prompt's worked example numbers must not be copied into a topic's market.
run('test/t-meetexample.mjs', { stdio: 'inherit' });
run('test/t-closeitem.mjs', { stdio: 'inherit' });
run('test/t-imgblock.mjs', { stdio: 'inherit' });
// Source-level tests that existed but were never in the suite, so a regression in them would have
// shipped unnoticed. Each was run on its own before being added here.
run('test/t-copy.mjs', { stdio: 'inherit' });
run('test/t-readonly.mjs', { stdio: 'inherit' });
run('test/t-simstate.mjs', { stdio: 'inherit' });
run('test/t-conceptsplit.mjs', { stdio: 'inherit' });
run('test/t-lessonspecimen.mjs', { stdio: 'inherit' });
run('test/t-lessonbudget.mjs', { stdio: 'inherit' });
run('test/t-prompts.mjs', { stdio: 'inherit' });
run('test/t-specimens.mjs', { stdio: 'inherit' });
run('test/t-simloop.mjs', { stdio: 'inherit' });
run('test/t-simloop2.mjs', { stdio: 'inherit' });
run('test/t-plain.mjs', { stdio: 'inherit' });
run('test/t-specsanity.mjs', { stdio: 'inherit' });
run('test/t-demonames.mjs', { stdio: 'inherit' });
run('test/t-lesson-depth.mjs', { stdio: 'inherit' });

// A stage that failed is said out loud, so a lesson never looks finished without its questions.
run('test/t-incomplete.mjs', { stdio: 'inherit' });
// The verdict is recorded, not obeyed: a failing sim is still served.
run('test/t-simserved.mjs', { stdio: 'inherit' });
// The static sim gate is shape-aware: plots need axes, other drawings need readable output.
run('test/t-simshapes.mjs', { stdio: 'inherit' });
// The watchdog stops a hung sim, not a slow one.
run('test/t-watchdog.mjs', { stdio: 'inherit' });
// The sim beats and the page decides: a sim waiting for the student is never stopped.
run('test/t-heartbeat.mjs', { stdio: 'inherit' });
// Slow on purpose: a sim that idles for a minute must still be running at the end of it.
run('test/t-simidle.mjs', { stdio: 'inherit' });
// A sim that draws is kept even when the check never came back clean.
run('test/t-simkept.mjs', { stdio: 'inherit' });
run('test/t-openrouter-speed.mjs', { stdio: 'inherit' });
run('test/t-simkey.mjs', { stdio: 'inherit' });
run('test/t-simedit.mjs', { stdio: 'inherit' });
run('test/t-retryclock.mjs', { stdio: 'inherit' });
run('test/t-simverdict.mjs', { stdio: 'inherit' });
run('test/t-clientcheck.mjs', { stdio: 'inherit' });
run('test/t-simgate.mjs', { stdio: 'inherit' });
run('test/sufficiency.mjs', { stdio: 'inherit' });
// The sim-versus-key check decides checkability without a browser, so it stays green offline too.
run('test/simkey.mjs', { stdio: 'inherit' });
// The per-concept state fields are pure bookkeeping: no model, no browser, no scheduling.
run('test/concept-state.mjs', { stdio: 'inherit' });
// The numeric check is pure arithmetic on text the lesson already has: no model, no key needed.
run('test/numcheck.mjs', { stdio: 'inherit' });
let topicFail = 0;
try { run('test/topic.mjs', { stdio: 'inherit' }); } catch { topicFail = 1; }
run('test/topic-http.mjs', { env, stdio: 'inherit', timeout: 60000 });

// The browser test needs a Chrome binary at a fixed path and a fixture lesson on disk. When
// either is absent it cannot mean anything, so it is skipped with a printed reason instead of
// failing: a red npm test has to mean a real regression, not a missing binary.
const browserTest = () => {
  const chrome = process.env.CHROME_PATH || '/usr/bin/google-chrome';
  if (!existsSync(chrome)) return 'no Chrome at ' + chrome + ' (set CHROME_PATH to override)';
  if (!existsSync('/tmp/lesson2b.json')) return 'no fixture at /tmp/lesson2b.json (run test/seed.js first)';
  try { createRequire(import.meta.url).resolve('puppeteer-core'); } catch { return 'puppeteer-core is not installed'; }
  return '';
};
const skipWhy = browserTest();
let code = 1;
if (skipWhy) {
  console.log('SKIP test/room.js: ' + skipWhy);
  code = 0;
} else {
  let simFail = 0;
  try { run('test/t-sim-liveness.mjs', { stdio: 'inherit' }); } catch { simFail = 1; }
  run('test/room.js', { env: { ...env, AID: aid }, stdio: 'inherit', timeout: 120000 }); code = 0;
  // A reteach card has to be passable on a phone: the test walks two wrong tries and fails unless
  // the card's Continue is actually on screen.
  run('test/t-panel.mjs', { env: { ...env, PN_PORT: '3495', PN_SHOT: '/tmp/shots/panel-phone-menu.png', PN_SHOT_RESULTS: '/tmp/shots/panel-demo-results.png' }, stdio: 'inherit', timeout: 120000 });
  // A failed generation keeps its dashboard row and shows the provider's own words; the editor's
  // "Make it better" stays inert until there is something to act on.
  // The demo teacher link on the front page must work on a running install, not only after a fresh
  // seed, so the demo row's key is repaired at boot.
  run('test/t-demokey.mjs', { env: { ...env, DK_PORT: '3491' }, stdio: 'inherit', timeout: 100000 });
  // Token accounting: prompt and completion kept apart per call, including the usage from a 200
  // that returned no text, so the usage log can answer what a call actually cost.
  run('test/t-usage-tokens.mjs', { env: { ...env }, stdio: 'inherit', timeout: 60000 });
  run('test/t-panel2.mjs', { env: { ...env, P2_PORT: '3494' }, stdio: 'inherit', timeout: 120000 });
  run('test/t-panel3.mjs', { env: { ...env, P3_PORT: '3493' }, stdio: 'inherit', timeout: 120000 });
  run('test/t-simgate.mjs', { env: { ...env, SG_PORT: '3498', SG_SHOT: '/tmp/shots/simgate-phone.png' }, stdio: 'inherit', timeout: 120000 });
  run('test/t-reteach.mjs', { env: { ...env, RT_PORT: '3496', RT_SHOT: '/tmp/shots/reteach-phone.png' }, stdio: 'inherit', timeout: 120000 });
  if (simFail) code = 1;
}
srv.kill();
// The one line that matters: how many files ran and how many failed. A red file is named above and
// again here, so a failure can never be missed by reading only the tail of the output.
console.log('');
console.log('SUITE' + (PART ? ' part ' + PART : '') + ': ' + filesRun + ' files run, ' + failedFiles.length + ' failed' + (filesSkipped ? ', ' + filesSkipped + ' skipped by the split' : '') + (failedFiles.length ? ': ' + failedFiles.join(', ') : ''));
process.exit((code || topicFail || failedFiles.length) ? 1 : 0);
