// Before/after timing against the live OpenRouter, run from where the app runs (Render shell) or locally with the key.
//   OPENROUTER_API_KEY=... IA_DB=/tmp/t.sqlite node tools/live-timing.mjs          # runs both modes in sub-processes, prints a table
// Spends about 16 free calls per mode (roughly 32 of AssignLoop's 500/day).
import { spawnSync } from 'node:child_process';
if (process.argv[2] !== 'child') {
  const out = {}; for (const mode of ['legacy', 'gateway']) { const r = spawnSync(process.execPath, [new URL(import.meta.url).pathname, 'child'], { env: { ...process.env, IA_GATEWAY: mode === 'gateway' ? '1' : '' }, encoding: 'utf8', timeout: 900000 }); const line = r.stdout.trim().split('\n').pop(); try { out[mode] = JSON.parse(line); } catch { out[mode] = { error: (r.stderr || r.stdout).slice(-400) }; } }
  console.log(JSON.stringify(out, null, 1)); process.exit(0);
}
const { generateLesson, generateBank } = await import('../lib/generate.js'); const { chat, gateway } = await import('../lib/llm.js'); const { checkLesson, checkBank, checkHelper, GOLDEN } = await import('../golden/checks.mjs');
const ms = async (f) => { const t = Date.now(); try { const v = await f(); return { ms: Date.now() - t, v }; } catch (e) { return { ms: Date.now() - t, err: e.message.slice(0, 120) }; } };
const pct = (a, p) => { a = [...a].sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))] : null; };
const res = { mode: process.env.IA_GATEWAY === '1' ? 'gateway' : 'legacy', lessons: [], helpers: [], golden: {} };
for (const g of GOLDEN.filter((x) => x.kind === 'lesson').slice(0, 2)) {   // 2 lessons + their banks
  const L = await ms(() => generateLesson({ topic: g.topic, level: g.level })); const row = { id: g.id, lesson_ms: L.ms, lesson_err: L.err, lesson_problems: L.v ? checkLesson(L.v) : ['failed'], model: L.v?.model };
  if (L.v) { const B = await ms(() => generateBank(L.v)); row.bank_ms = B.ms; row.bank_problems = B.v ? checkBank(B.v) : ['failed']; } res.lessons.push(row);
}
// student helper: 8 concurrent questions (what a classroom does)
const sys = 'You are the study helper in a shared chat for school students. Reply in at most 5 short plain sentences. Never give the final answer, guide towards it.';
const qs = ['i dont get why the left child must be smaller', 'what does balanced mean', 'why is the sorted insert slow', 'can you give an example', 'what is the height of a tree', 'explain again simpler', 'why does search take log n', 'what do i notice in the graph'];
const H = await Promise.all(qs.map((q, i) => ms(() => chat([{ role: 'system', content: sys }, { role: 'user', content: q }], { max_tokens: 420, temperature: 0.5, timeoutMs: 40000, user: 'room' + (i % 3), fallback: 'Let us look at the idea again: re-read the example above, then try the question once more.' }))));
res.helpers = H.map((h) => h.ms); res.helper_p50_ms = pct(res.helpers, .5); res.helper_p95_ms = pct(res.helpers, .95); res.helper_failed = H.filter((h) => h.err).length; res.helper_canned = H.filter((h) => h.v?.fallback).length; res.helper_problems = H.flatMap((h) => (h.v ? checkHelper(h.v.text) : ['failed']));
// repeat of a deterministic call: response cache
const rq = [{ role: 'user', content: 'List three sorting algorithms, one per line, nothing else.' }]; const c1 = await ms(() => chat(rq, { max_tokens: 60, temperature: 0, cacheable: true })); const c2 = await ms(() => chat(rq, { max_tokens: 60, temperature: 0, cacheable: true })); res.repeat_call_ms = [c1.ms, c2.ms];
if (process.env.IA_GATEWAY === '1') res.gateway_stats = (await gateway()).stats(3600e3);
console.log(JSON.stringify(res));
