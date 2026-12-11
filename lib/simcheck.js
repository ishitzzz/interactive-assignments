import { spawn } from 'node:child_process';
import { checkMode } from './simcheck-core.js';

export { checkMode };

const WORKER = new URL('./simcheck-worker.js', import.meta.url).pathname;
const limitMs = () => Number(process.env.IA_SIMCHECK_MS) || 25000;
const MAX_OUT = 200000;
let ready = null;
let chain = Promise.resolve();

async function probe() {
  try {
    await import.meta.resolve('jsdom');
    return true;
  } catch { return false; }
}

export function canCheck() { return ready !== false; }
probe().then((ok) => { ready = ok; if (!ok) console.error('[simcheck] jsdom is not installed: sims cannot be verified'); });

function runWorker(html) {
  return new Promise((resolve) => {
    const env = { PATH: process.env.PATH || '', NODE_PATH: process.env.NODE_PATH || '', CHROME_PATH: process.env.CHROME_PATH || '', IA_SIMCHECK: process.env.IA_SIMCHECK || '', IA_SIMCHECK_MS: String(limitMs()) };
    const child = spawn(process.execPath, ['--max-old-space-size=160', WORKER], { env, stdio: ['pipe', 'pipe', 'ignore'], detached: true });
    const kill = () => { try { process.kill(-child.pid, 'SIGKILL'); } catch { try { child.kill('SIGKILL'); } catch {} } };
    let out = '', done = false;
    const finish = (v) => { if (done) return; done = true; clearTimeout(timer); resolve(v); };
    const timer = setTimeout(() => { kill(); finish({ problems: ['the simulation never finished running (endless loop or very slow code); it was stopped'] }); }, limitMs());
    child.stdout.on('data', (d) => { out += d; if (out.length > MAX_OUT) { kill(); finish({ error: 'checker output too large' }); } });
    child.on('error', (e) => finish({ error: e.message }));
    child.on('close', () => { kill(); try { finish(JSON.parse(out)); } catch { finish({ error: 'checker crashed' }); } });
    child.stdin.on('error', () => {});
    child.stdin.end(html);
  });
}

// The answer-key check runs in the same worker so a hanging sim cannot hang the server.
export function checkSimKey(html, keyed) {
  if (!keyed) return Promise.resolve({ problems: [], notes: [] });
  const job = chain.then(() => runWorker(JSON.stringify({ html, keyed })));
  chain = job.catch(() => {});
  return job.then((r) => {
    if (r.error) throw new Error(r.error);
    return { problems: r.problems || [], notes: r.notes || [] };
  });
}

export function checkSim(html) {
  const job = chain.then(() => runWorker(html));
  chain = job.catch(() => {});
  return job.then((r) => {
    if (r.error) throw new Error(r.error);
    return r.problems || [];
  });
}
