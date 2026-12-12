import { checkSim, checkSimKey, killBrowser, phase } from './simcheck-core.js';

let html = '';
const T0 = Date.now();
const BUDGET = Math.max(1000, (Number(process.env.IA_SIMCHECK_MS) || 25000) - 500);
// The old wording said the simulation never finished running, which the check cannot know: it only
// knows its own clock ran out. Say what actually happened, where, and how long it took, so a slow
// box and a real hang are not reported as the same thing.
const wd = setTimeout(() => {
  killBrowser();
  const ms = Date.now() - T0;
  const why = 'the check ran out of time after ' + ms + ' ms of its ' + BUDGET + ' ms budget while ' + phase.at + '. The checker stopped itself; this is not a finding about the simulation, though an endless loop in the simulation is one possible cause.';
  process.stdout.write(JSON.stringify({ problems: [why] }), () => process.exit(0));
}, BUDGET);
wd.unref();
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => { html += c; });
process.stdin.on('end', async () => {
  try {
    let job = null;
    if (html.trim().startsWith('{')) { try { const j = JSON.parse(html); if (j && j.html && j.keyed) job = j; } catch (e) {} }
    if (job) {
      const r = await checkSimKey(job.html, job.keyed);
      process.stdout.write(JSON.stringify({ problems: r.problems || [], notes: r.notes || [] }));
      killBrowser();
      process.exit(0);
    }
    const problems = await checkSim(html);
    process.stdout.write(JSON.stringify({ problems }));
  } catch (e) {
    process.stdout.write(JSON.stringify({ error: String(e.message || e).slice(0, 200) }));
  }
  killBrowser();
  process.exit(0);
});
