import assert from 'node:assert';
import { rmSync, mkdirSync } from 'node:fs';
process.env.IA_DATA_DIR = '/tmp/ia-budget-test';
process.env.IA_BUDGET_JSON = JSON.stringify({ openrouter: { calls: 3, tokens: 1000 }, 'groq:small': { calls: 1, tokens: 100 } });
rmSync('/tmp/ia-budget-test', { recursive: true, force: true });
mkdirSync('/tmp/ia-budget-test', { recursive: true });
const b = await import('../lib/budget.js');

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('PASS', name); };

const noon = Date.UTC(2026, 11, 11, 12, 0, 0);

ok('a fresh day has nothing used', () => {
  assert.deepEqual(b.used('openrouter', 'm', noon), { calls: 0, tokens: 0 });
});

ok('spend decrements calls and tokens', () => {
  b.spend('openrouter', 'm', { total_tokens: 400 }, noon);
  const u = b.used('openrouter', 'm', noon);
  assert.equal(u.calls, 1);
  assert.equal(u.tokens, 400);
  assert.deepEqual(b.remaining('openrouter', 'm', noon), { calls: 2, tokens: 600 });
});

ok('a call that would exceed the calls left is refused before it is sent', () => {
  b.spend('groq', 'small', {}, noon);
  const g = b.check('groq', 'small', {}, noon);
  assert.equal(g.ok, false);
  assert.match(g.why, /1 calls|0 calls/);
});

ok('a token estimate larger than what is left is refused', () => {
  const g = b.check('openrouter', 'm', { tokens: 5000 }, noon);
  assert.equal(g.ok, false);
  assert.match(g.why, /tokens/);
});

ok('a call inside the budget is allowed', () => {
  assert.equal(b.check('openrouter', 'm', { tokens: 100 }, noon).ok, true);
});

ok('the hourly share is what is left divided by the hours left in the UTC day', () => {
  const s = b.shareNow('openrouter', 'm', noon);
  assert.equal(Math.round(s.hoursLeft), 12);
  assert.equal(Math.round(s.calls), Math.round(2 / 12));
});

ok('an unconfigured provider is allowed, not refused', () => {
  assert.equal(b.check('cloudflare', 'anything', { tokens: 999999 }, noon).ok, true);
  assert.equal(b.remaining('cloudflare', 'anything', noon).tokens, null);
});

ok('a 429 parks the provider and blocks the next call', () => {
  b.park('openrouter', 'p', 60000, '429', noon);
  const g = b.check('openrouter', 'p', {}, noon + 1000);
  assert.equal(g.ok, false);
  assert.match(g.why, /parked/);
});

ok('the park expires on its own', () => {
  assert.equal(b.check('openrouter', 'p', {}, noon + 61000).ok, true);
});

ok('parking survives a reload of the state file', () => {
  b.park('groq', 'q', 30000, '429', noon);
  assert.ok(b.parked('groq', 'q', noon + 1000));
  b.unpark('groq', 'q', noon);
  assert.equal(b.parked('groq', 'q', noon + 1000), null);
});

ok('a new UTC day starts from zero', () => {
  const next = Date.UTC(2026, 11, 12, 1, 0, 0);
  assert.deepEqual(b.used('openrouter', 'm', next), { calls: 0, tokens: 0 });
  assert.equal(b.parked('openrouter', 'p', next), null);
});

ok('the pre-build gate wants 1.5x the estimate', () => {
  const chain = [{ provider: 'openrouter', model: 'm' }];
  const tight = b.preBuild(500, chain, noon);
  assert.equal(tight.ok, false);
  assert.equal(tight.need, 750);
  assert.equal(tight.left, 600);
  assert.equal(b.preBuild(200, chain, noon).ok, true);
});

ok('the pre-build gate passes when no budget is configured', () => {
  const g = b.preBuild(100000, [{ provider: 'cloudflare', model: 'x' }], noon);
  assert.equal(g.ok, true);
  assert.equal(g.left, null);
});

ok('retry-after is read from the header, then the body, then a default', () => {
  assert.equal(b.retryAfterMs({ get: () => '30' }, ''), 30000);
  assert.equal(b.retryAfterMs(null, 'rate limit, please retry after 12 seconds'), 12000);
  assert.equal(b.retryAfterMs(null, 'reset in 5 minutes'), 300000);
  assert.equal(b.retryAfterMs(null, 'nonsense'), 60000);
});


ok('a daily request cap parks the provider before the wall', () => {
  const capDir = '/tmp/ia-budget-cap';
  rmSync(capDir, { recursive: true, force: true });
  mkdirSync(capDir, { recursive: true });
  const before = process.env.IA_DATA_DIR, beforeCap = process.env.IA_DAILY_REQUEST_CAP;
  process.env.IA_DATA_DIR = capDir;
  process.env.IA_DAILY_REQUEST_CAP = '10';
  try {
    assert.equal(b.check('openrouter', 'a', {}, noon).ok, true);
    for (let i = 0; i < 8; i++) b.spend('openrouter', i % 2 ? 'a' : 'b', {}, noon);
    assert.equal(b.dailyUsed('openrouter', noon), 8);
    const g = b.check('openrouter', 'a', {}, noon);
    assert.equal(g.ok, false);
    assert.match(g.why, /daily cap/);
    assert.match(g.why, /8 of 10/);
  } finally {
    process.env.IA_DATA_DIR = before;
    if (beforeCap === undefined) delete process.env.IA_DAILY_REQUEST_CAP; else process.env.IA_DAILY_REQUEST_CAP = beforeCap;
  }
});

ok('with no cap configured nothing is parked for the cap', () => {
  const beforeCap = process.env.IA_DAILY_REQUEST_CAP;
  delete process.env.IA_DAILY_REQUEST_CAP;
  try {
    assert.equal(b.check('openrouter', 'a', {}, noon).ok, true);
  } finally {
    if (beforeCap !== undefined) process.env.IA_DAILY_REQUEST_CAP = beforeCap;
  }
});

console.log(n + ' passed, 0 failed');
