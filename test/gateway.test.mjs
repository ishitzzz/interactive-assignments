// node test/gateway.test.mjs  (uses node:sqlite and a mock; no network, no key)
import { DatabaseSync } from 'node:sqlite'; import assert from 'node:assert/strict';
import { Gateway } from '../lib/gateway.js'; import { startMock } from './mock-or.js';
const SC = 10; const msg = (s) => [{ role: 'system', content: 'S' }, { role: 'user', content: s }]; let pass = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log('ok  ', name); } catch (e) { console.log('FAIL', name, e.message); process.exitCode = 1; } };
const mk = async (models, o = {}) => { const m = await startMock({ scale: SC, seed: o.seed || 3, prof: o.prof }); const db = new DatabaseSync(':memory:'); return { m, db, gw: new Gateway({ url: m.url, key: 'x', models, scale: SC, db, ...o.gw }) }; };
await t('streams text and records metrics with model id', async () => { const { m, db, gw } = await mk(['m/fast']); const r = await gw.call(msg('a'), { kind: 'bank' }); assert.equal(r.text, '{"ok":true,"n":1}'); const row = db.prepare('SELECT * FROM llm_calls').get(); assert.equal(row.model, 'm/fast'); assert.ok(row.ttft_ms >= 0 && row.total_ms >= row.ttft_ms); assert.equal(row.ctok, 8); m.close(); });
await t('onToken receives deltas', async () => { const { m, gw } = await mk(['m/fast']); let n = 0; await gw.call(msg('b'), { kind: 'lesson', onToken: () => n++ }); assert.ok(n >= 2); m.close(); });
await t('11 identical cacheable calls = 1 upstream call', async () => { const { m, gw } = await mk(['m/fast']); const q = msg('same'); await Promise.all(Array.from({ length: 10 }, () => gw.call(q, { kind: 'bank', cacheable: true }))); await gw.call(q, { kind: 'bank', cacheable: true }); assert.equal(m.stats.total, 1); m.close(); });
await t('40-request burst: none fail, limiter keeps 429s near zero', async () => { const { m, gw } = await mk(['m/fast']); const r = await Promise.allSettled(Array.from({ length: 40 }, (_, i) => gw.call(msg('q' + i), { kind: 'bank', user: 'u' + (i % 8) }))); assert.equal(r.filter((x) => x.status === 'rejected').length, 0); assert.ok(m.stats.r429 <= 3, '429s ' + m.stats.r429); m.close(); });
await t('hung first model: helper answers via hedge in under 25s (real time)', async () => { const { m, gw } = await mk(['m/dead', 'm/fast']); const t0 = Date.now(); const r = await gw.call(msg('h'), { kind: 'helper', fallback: 'canned' }); assert.equal(r.model, 'm/fast'); assert.ok((Date.now() - t0) * SC < 12000); m.close(); });
await t('all models dead: helper gets the canned reply at budget', async () => { const { m, gw } = await mk(['m/dead'], { prof: { 'm/dead': { med: 150000, p: 0 } } }); const r = await gw.call(msg('h2'), { kind: 'helper', fallback: 'canned' }); assert.equal(r.text, 'canned'); assert.ok(r.fallback); m.close(); });
await t('daily cap sheds with a clear message and sends nothing', async () => { const { m, gw } = await mk(['m/fast'], { gw: { dailyCap: 2 } }); await gw.call(msg('1'), { kind: 'bank' }); await gw.call(msg('2'), { kind: 'bank' }); await assert.rejects(gw.call(msg('3'), { kind: 'bank' }), /daily free budget/); assert.equal(m.stats.total, 2); m.close(); });
await t('invalid model id (400) is parked and not retried', async () => { const { m, gw } = await mk(['m/fast']); gw.noteFail('m/fast', 400); assert.equal(gw.order()[0], undefined); m.close(); });
await t('fairness: a flood from room A does not starve room B', async () => { const { m, gw } = await mk(['m/fast'], { gw: { maxBg: 1 } }); const done = []; const A = Array.from({ length: 6 }, (_, i) => gw.call(msg('a' + i), { kind: 'bank', user: 'A' }).then(() => done.push('A'))); await new Promise((r) => setTimeout(r, 30)); const B = gw.call(msg('b'), { kind: 'bank', user: 'B' }).then(() => done.push('B')); await Promise.all([...A, B]); assert.ok(done.indexOf('B') <= 3, 'B finished at position ' + done.indexOf('B')); m.close(); });
await t('stats() reports percentiles per kind', async () => { const { m, gw } = await mk(['m/fast']); await gw.call(msg('s'), { kind: 'bank' }); const s = gw.stats(); assert.equal(s.kinds.bank.calls, 1); assert.ok(s.own_today >= 1); m.close(); });
const { firstJsonObject, parseJsonTolerant } = await import('../lib/llm.js');
await t('tolerant JSON: trailing text with braces, 2nd object, braces in strings, fences, escaped quotes', async () => {
  assert.deepEqual(parseJsonTolerant('{"a":1}\n\nNote: use {x} here }'), { a: 1 });
  assert.deepEqual(parseJsonTolerant('Here you go: {"a":{"b":"}{"}} {"a":2}'), { a: { b: '}{' } });
  assert.deepEqual(parseJsonTolerant('```json\n{"q":"say \\"hi\\" {"}\n```\nthanks'), { q: 'say "hi" {' });
  assert.deepEqual(parseJsonTolerant('{"a":[1,2,],}'), { a: [1, 2] });
  assert.throws(() => parseJsonTolerant('{"a":"unterminated'), /unbalanced/);
  assert.throws(() => parseJsonTolerant('no json here'), /no JSON/);
});
await t('8 simultaneous helper questions all start at once (no lane queueing)', async () => { const { m, gw } = await mk(['m/fast']); let maxC = 0, c = 0; const o = gw.attempt.bind(gw); gw.attempt = async (...a) => { c++; maxC = Math.max(maxC, c); try { return await o(...a); } finally { c--; } };
  await Promise.all(Array.from({ length: 8 }, (_, i) => gw.call(msg('h' + i), { kind: 'helper', user: 'r' + i, fallback: 'x' }))); assert.ok(maxC >= 7, 'max concurrent ' + maxC); m.close(); });
await t('raw text of a failed parse is saved and readable', async () => { const { m, db, gw } = await mk(['m/fast']); gw.saveRaw('lesson', 'm/x', 'bad JSON', '{"a":1} trailing'); const r = db.prepare('SELECT * FROM llm_raw').get(); assert.equal(r.text, '{"a":1} trailing'); assert.equal(r.kind, 'lesson'); m.close(); });
console.log(pass, 'passed'); process.exit(process.exitCode || 0);
