import { spawn, execFileSync } from 'node:child_process';
import { rmSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
const env = { ...process.env, IA_DB: '/tmp/ia-test.sqlite', PORT: '3400' };
rmSync('/tmp/ia-test.sqlite', { force: true });
// The packaging guard runs first: if a build could carry data or a credential,
// nothing below matters.
execFileSync('node', ['test/packguard.mjs'], { stdio: 'inherit', timeout: 120000 });
const seed = execFileSync('node', ['test/seed.js'], { env, encoding: 'utf8', timeout: 300000 });
const aid = seed.match(/ID (\w+)/)[1];
const srv = spawn('node', ['server.js'], { env, stdio: 'inherit' });
await new Promise((r) => setTimeout(r, 1500));
execFileSync('node', ['test/options.js'], { stdio: 'inherit' });
execFileSync('node', ['test/ladder.mjs'], { stdio: 'inherit', timeout: 60000 });
// The budget and the sufficiency metric are deterministic and need no model call: both must stay
// green offline.
execFileSync('node', ['test/budget.mjs'], { stdio: 'inherit', timeout: 60000 });
// Declared-line domains are pure arithmetic: the code owns where a straight-line curve ends.
execFileSync('node', ['test/linechart.mjs'], { stdio: 'inherit', timeout: 60000 });
execFileSync('node', ['test/strikes.mjs'], { stdio: 'inherit', timeout: 60000 });
// Build timing: the stage rows carry their own start and finish, and the numbers are read off them.
execFileSync('node', ['test/t-stagetimes.mjs'], { stdio: 'inherit', timeout: 60000 });
// A lesson is served concept by concept: the publisher hands over each finished concept.
execFileSync('node', ['test/t-partial.mjs'], { stdio: 'inherit', timeout: 60000 });
// The planner splits a topic into its real ideas, two to four, and writes them at once.
execFileSync('node', ['test/t-planner.mjs'], { stdio: 'inherit', timeout: 60000 });
// Questions are written one concept at a time when a lesson has more than one.
execFileSync('node', ['test/t-qsplit.mjs'], { stdio: 'inherit', timeout: 60000 });
// The reference sim for a two-things-meet topic: both curves, the intersection, a control that moves it.
execFileSync('node', ['test/t-simref.mjs'], { stdio: 'inherit', timeout: 90000 });
// Publishing a version re-runs the check on the new bytes.
execFileSync('node', ['test/t-simrecheck.mjs'], { stdio: 'inherit', timeout: 60000 });
// A sim may not shadow the page hooks with helpers of the same name.
execFileSync('node', ['test/t-simshadow.mjs'], { stdio: 'inherit', timeout: 60000 });
// Which lane a concept takes: a tested shape or freeform.
execFileSync('node', ['test/t-routing.mjs'], { stdio: 'inherit', timeout: 60000 });
// The worked-example verifier reads both block shapes a lesson can use.
execFileSync('node', ['test/t-workedshape.mjs'], { stdio: 'inherit', timeout: 60000 });
execFileSync('node', ['test/t-simpresence.mjs'], { stdio: 'inherit', timeout: 60000 });
execFileSync('node', ['test/t-closeitem.mjs'], { stdio: 'inherit', timeout: 60000 });
execFileSync('node', ['test/t-imgblock.mjs'], { stdio: 'inherit', timeout: 90000 });
// Source-level tests that existed but were never in the suite, so a regression in them would have
// shipped unnoticed. Each was run on its own before being added here.
execFileSync('node', ['test/t-copy.mjs'], { stdio: 'inherit', timeout: 60000 });
execFileSync('node', ['test/t-readonly.mjs'], { stdio: 'inherit', timeout: 60000 });
execFileSync('node', ['test/t-simstate.mjs'], { stdio: 'inherit', timeout: 60000 });
execFileSync('node', ['test/t-conceptsplit.mjs'], { stdio: 'inherit', timeout: 60000 });
execFileSync('node', ['test/t-lessonspecimen.mjs'], { stdio: 'inherit', timeout: 60000 });
execFileSync('node', ['test/t-lessonbudget.mjs'], { stdio: 'inherit', timeout: 60000 });
execFileSync('node', ['test/t-prompts.mjs'], { stdio: 'inherit', timeout: 60000 });
execFileSync('node', ['test/t-specimens.mjs'], { stdio: 'inherit', timeout: 60000 });
execFileSync('node', ['test/t-simloop.mjs'], { stdio: 'inherit', timeout: 60000 });
execFileSync('node', ['test/t-simloop2.mjs'], { stdio: 'inherit', timeout: 60000 });
execFileSync('node', ['test/t-plain.mjs'], { stdio: 'inherit', timeout: 60000 });
execFileSync('node', ['test/t-specsanity.mjs'], { stdio: 'inherit', timeout: 60000 });
execFileSync('node', ['test/t-demonames.mjs'], { stdio: 'inherit', timeout: 60000 });
execFileSync('node', ['test/t-lesson-depth.mjs'], { stdio: 'inherit', timeout: 60000 });

// A stage that failed is said out loud, so a lesson never looks finished without its questions.
execFileSync('node', ['test/t-incomplete.mjs'], { stdio: 'inherit', timeout: 60000 });
// The verdict is recorded, not obeyed: a failing sim is still served.
execFileSync('node', ['test/t-simserved.mjs'], { stdio: 'inherit', timeout: 60000 });
// The static sim gate is shape-aware: plots need axes, other drawings need readable output.
execFileSync('node', ['test/t-simshapes.mjs'], { stdio: 'inherit', timeout: 60000 });
// The watchdog stops a hung sim, not a slow one.
execFileSync('node', ['test/t-watchdog.mjs'], { stdio: 'inherit', timeout: 60000 });
// The sim beats and the page decides: a sim waiting for the student is never stopped.
execFileSync('node', ['test/t-heartbeat.mjs'], { stdio: 'inherit', timeout: 60000 });
// Slow on purpose: a sim that idles for a minute must still be running at the end of it.
execFileSync('node', ['test/t-simidle.mjs'], { stdio: 'inherit', timeout: 180000 });
// A sim that draws is kept even when the check never came back clean.
execFileSync('node', ['test/t-simkept.mjs'], { stdio: 'inherit', timeout: 60000 });
execFileSync('node', ['test/t-openrouter-speed.mjs'], { stdio: 'inherit', timeout: 60000 });
execFileSync('node', ['test/t-simkey.mjs'], { stdio: 'inherit', timeout: 60000 });
execFileSync('node', ['test/t-simedit.mjs'], { stdio: 'inherit', timeout: 60000 });
execFileSync('node', ['test/t-retryclock.mjs'], { stdio: 'inherit', timeout: 120000 });
execFileSync('node', ['test/t-simverdict.mjs'], { stdio: 'inherit', timeout: 60000 });
execFileSync('node', ['test/t-clientcheck.mjs'], { stdio: 'inherit', timeout: 180000 });
execFileSync('node', ['test/t-simgate.mjs'], { stdio: 'inherit', timeout: 120000 });
execFileSync('node', ['test/sufficiency.mjs'], { stdio: 'inherit', timeout: 60000 });
// The sim-versus-key check decides checkability without a browser, so it stays green offline too.
execFileSync('node', ['test/simkey.mjs'], { stdio: 'inherit', timeout: 60000 });
// The per-concept state fields are pure bookkeeping: no model, no browser, no scheduling.
execFileSync('node', ['test/concept-state.mjs'], { stdio: 'inherit', timeout: 60000 });
// The numeric check is pure arithmetic on text the lesson already has: no model, no key needed.
execFileSync('node', ['test/numcheck.mjs'], { stdio: 'inherit', timeout: 60000 });
let topicFail = 0;
try { execFileSync('node', ['test/topic.mjs'], { stdio: 'inherit', timeout: 60000 }); } catch { topicFail = 1; }
try { execFileSync('node', ['test/topic-http.mjs'], { env, stdio: 'inherit', timeout: 60000 }); } catch { topicFail = 1; }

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
  try { execFileSync('node', ['test/t-sim-liveness.mjs'], { stdio: 'inherit', timeout: 180000 }); } catch { simFail = 1; }
  try { execFileSync('node', ['test/room.js'], { env: { ...env, AID: aid }, stdio: 'inherit', timeout: 120000 }); code = 0; } catch {}
  // A reteach card has to be passable on a phone: the test walks two wrong tries and fails unless
  // the card's Continue is actually on screen.
  try { execFileSync('node', ['test/t-panel.mjs'], { env: { ...env, PN_PORT: '3495', PN_SHOT: '/tmp/shots/panel-phone-menu.png', PN_SHOT_RESULTS: '/tmp/shots/panel-demo-results.png' }, stdio: 'inherit', timeout: 120000 }); } catch { code = 1; }
  // A failed generation keeps its dashboard row and shows the provider's own words; the editor's
  // "Make it better" stays inert until there is something to act on.
  // The demo teacher link on the front page must work on a running install, not only after a fresh
  // seed, so the demo row's key is repaired at boot.
  try { execFileSync('node', ['test/t-demokey.mjs'], { env: { ...env, DK_PORT: '3491' }, stdio: 'inherit', timeout: 100000 }); } catch { code = 1; }
  // Token accounting: prompt and completion kept apart per call, including the usage from a 200
  // that returned no text, so the usage log can answer what a call actually cost.
  try { execFileSync('node', ['test/t-usage-tokens.mjs'], { env: { ...env }, stdio: 'inherit', timeout: 60000 }); } catch { code = 1; }
  try { execFileSync('node', ['test/t-panel2.mjs'], { env: { ...env, P2_PORT: '3494' }, stdio: 'inherit', timeout: 120000 }); } catch { code = 1; }
  try { execFileSync('node', ['test/t-panel3.mjs'], { env: { ...env, P3_PORT: '3493' }, stdio: 'inherit', timeout: 120000 }); } catch { code = 1; }
  try { execFileSync('node', ['test/t-simgate.mjs'], { env: { ...env, SG_PORT: '3498', SG_SHOT: '/tmp/shots/simgate-phone.png' }, stdio: 'inherit', timeout: 120000 }); } catch { code = 1; }
  try { execFileSync('node', ['test/t-reteach.mjs'], { env: { ...env, RT_PORT: '3496', RT_SHOT: '/tmp/shots/reteach-phone.png' }, stdio: 'inherit', timeout: 120000 }); } catch { code = 1; }
  if (simFail) code = 1;
}
srv.kill(); process.exit(code || topicFail);
