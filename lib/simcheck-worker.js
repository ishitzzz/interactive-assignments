import { checkSim } from './simcheck-core.js';

let html = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => { html += c; });
process.stdin.on('end', async () => {
  try {
    const problems = await checkSim(html);
    process.stdout.write(JSON.stringify({ problems }));
  } catch (e) {
    process.stdout.write(JSON.stringify({ error: String(e.message || e).slice(0, 200) }));
  }
  process.exit(0);
});
