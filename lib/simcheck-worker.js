import { checkSim, checkSimKey, killBrowser } from './simcheck-core.js';

let html = '';
const wd = setTimeout(() => { killBrowser(); process.stdout.write(JSON.stringify({ problems: ['the simulation never finished running (endless loop or very slow code); it was stopped'] }), () => process.exit(0)); }, Math.max(1000, (Number(process.env.IA_SIMCHECK_MS) || 25000) - 500));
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
