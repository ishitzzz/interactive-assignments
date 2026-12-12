// What one build cost has to be a measured number, not a guess. This writes the same usage rows the
// gateway writes, then checks that the window total the admin view reads is exactly those rows.
const { mkdtempSync, mkdirSync, writeFileSync } = await import('node:fs');
const { tmpdir } = await import('node:os');
const { join } = await import('node:path');
const dir = mkdtempSync(join(tmpdir(), 'ia-use-'));
process.env.IA_DATA_DIR = dir;
const { usageWindow } = await import('../lib/usage.js');
let pass = 0, fail = 0;
const ok = (c, name, extra = '') => { if (c) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name, '-', extra); } };

const day = new Date().toISOString().slice(0, 10);
mkdirSync(join(dir, 'usage'), { recursive: true });
const rows = [
  { ts: new Date(Date.now() - 600000).toISOString(), kind: 'lesson', provider: 'openrouter', model: 'm-a:free', ok: true, ms: 21000, tokens: { p: 2878, c: 1583, t: 4461 } },
  { ts: new Date(Date.now() - 590000).toISOString(), kind: 'bank', provider: 'openrouter', model: 'm-a:free', ok: true, ms: 9000, tokens: { p: 1200, c: 700, t: 1900, cached: 64 } },
  { ts: new Date(Date.now() - 580000).toISOString(), kind: 'sim', provider: 'openrouter', model: 'm-b:free', ok: true, ms: 41000, tokens: { p: 5000, c: 2400, t: 7400 } },
  { ts: new Date(Date.now() - 570000).toISOString(), kind: 'sim', provider: 'openrouter', model: 'm-b:free', ok: false, ms: 900, tokens: { p: 900, c: 0, t: 900 } },
  { ts: new Date(Date.now() - 3600000).toISOString(), kind: 'lesson', provider: 'openrouter', model: 'm-a:free', ok: true, ms: 20000, tokens: { p: 9999, c: 9999, t: 19998 } },
];
writeFileSync(join(dir, 'usage', 'usage-' + day + '.jsonl'), rows.map((r) => JSON.stringify(r)).join('\n') + '\n');

const w = usageWindow(Date.now() - 700000, Date.now() - 500000);
ok(w.total === 4, 'four calls in the build window, not five', w.total);
ok(w.prompt === 2878 + 1200 + 5000 + 900, 'prompt tokens summed exactly', w.prompt);
ok(w.completion === 1583 + 700 + 2400 + 0, 'completion tokens summed exactly', w.completion);
ok(w.cached === 64, 'cached tokens carried through', w.cached);
ok(w.ok === 3 && w.failed === 1, 'the failed call is counted as failed', JSON.stringify([w.ok, w.failed]));
ok(w.by['sim/m-b:free'].n === 2 && w.by['sim/m-b:free'].failed === 1, 'per-stage, per-model rows are split', JSON.stringify(w.by['sim/m-b:free']));
ok(w.by['lesson/m-a:free'].prompt === 2878, 'the older build of the same model is excluded', w.by['lesson/m-a:free'].prompt);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
