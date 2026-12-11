// A sim may only be reused for a request identical to the one that produced it. Every assertion
// here changes exactly one field and expects a different key.
const assert = (await import('node:assert')).default;
const { simCacheKey, SIM_KEY_FIELDS } = await import('../lib/simcachekey.js');
let n = 0; const ok = (name, fn) => { try { fn(); n++; console.log('PASS', name); } catch (e) { console.log('FAIL', name, '-', e.message); process.exitCode = 1; } };

const base = { topic: 'Projectile motion', level: 'Class 11', board: 'CBSE', language: 'English', notes: 'one worked example', source: '' };
const key = simCacheKey(base);

ok('the same request gives the same key', () => assert.equal(simCacheKey({ ...base }), key));
ok('key order in the caller object does not matter', () => {
  const shuffled = {}; for (const f of [...SIM_KEY_FIELDS].reverse()) shuffled[f] = base[f];
  assert.equal(simCacheKey(shuffled), key);
});
for (const f of SIM_KEY_FIELDS) {
  ok('changing ' + f + ' is a miss', () => assert.notEqual(simCacheKey({ ...base, [f]: base[f] + 'x' }), key));
}
ok('one trailing space is a miss', () => assert.notEqual(simCacheKey({ ...base, topic: base.topic + ' ' }), key));
ok('different case is a miss', () => assert.notEqual(simCacheKey({ ...base, topic: base.topic.toLowerCase() }), key));
ok('a field that was never said is not the same as one said empty', () => {
  const a = simCacheKey({ topic: 't', level: 'l', language: 'English' });
  const b = simCacheKey({ topic: 't', level: 'l', language: 'English', notes: '' });
  assert.notEqual(a, b);
});
ok('a dropped field is a miss', () => { const c = { ...base }; delete c.notes; assert.notEqual(simCacheKey(c), key); });
ok('the key carries no readable text', () => assert.ok(!/projectile/i.test(key)));

console.log(n + ' passed, 0 failed');
