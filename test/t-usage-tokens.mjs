// The counter must record what a call actually cost: prompt and completion kept apart, the
// usage block from a 200 that returned no text kept (that call spent tokens and bought
// nothing), and the OpenRouter response-cache header asked for only on calls that are meant
// to be repeatable.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ia-usage-'));
process.env.IA_DATA_DIR = tmp;
process.env.OPENROUTER_API_KEY = 'test-key';
process.env.IA_GATEWAY = '0';
// This test is about the OpenRouter legacy path, so the other providers must not answer first.
// On a machine with the real keys in the vault they would, and they would eat the stubbed fetch.
process.env.IA_GROQ_DIR = '/nonexistent-groq';
process.env.IA_CF_DIR = '/nonexistent-cf';
process.env.IA_GEMINI_DIR = '/nonexistent-gemini';
delete process.env.GROQ_API_KEY; delete process.env.CF_API_TOKEN; delete process.env.CF_ACCOUNT_ID; delete process.env.GEMINI_API_KEY;

const calls = [];
global.fetch = async (url, init) => {
  calls.push({ headers: init.headers, body: JSON.parse(init.body) });
  if (calls.length === 1) {
    return { status: 200, json: async () => ({ choices: [{ message: { content: '{"ok":1}' } }], usage: { prompt_tokens: 4100, completion_tokens: 120, total_tokens: 4220, prompt_tokens_details: { cached_tokens: 3840 } } }) };
  }
  return { status: 200, json: async () => ({ choices: [{ message: { content: '' } }], usage: { prompt_tokens: 900, completion_tokens: 0, total_tokens: 900 } }) };
};

const { legacyChat } = await import('../lib/llm.js');
const { usageToday } = await import('../lib/usage.js');

const r = await legacyChat([{ role: 'system', content: 's' }, { role: 'user', content: 'u' }], { models: ['x/y:free'], temperature: 0, pv: 'test' });
assert.equal(r.text, '{"ok":1}');
await assert.rejects(
  () => legacyChat([{ role: 'system', content: 's' }], { models: ['x/y:free'], temperature: 0.6 }),
  /empty response/,
);

const u = usageToday();
// Other providers may also log a failed row on the way to OpenRouter, so the per-model bucket is
// what this test asserts on rather than the day total.
const b = u.by['llm/openrouter/x/y:free'];
assert.ok(b, 'the OpenRouter model has its own bucket');
assert.equal(b.n, 2, 'two calls recorded for this model');
assert.equal(b.prompt, 5000, 'prompt tokens summed');
assert.equal(b.completion, 120, 'completion tokens summed');
assert.equal(b.cached, 3840, 'cached tokens read from prompt_tokens_details');
assert.equal(b.hits, 1, 'one call reported a cache hit');
assert.equal(u.emptyPaid, 900, 'tokens spent on a 200 with no text are counted as spent on nothing');

assert.equal(calls[0].headers['X-OpenRouter-Cache'], 'true', 'temperature 0 asks for the response cache');
assert.equal(calls[1].headers['X-OpenRouter-Cache'], undefined, 'a sampling call must not be frozen by a cached reply');
assert.deepEqual(
  Object.keys(calls[0].body),
  ['model', 'messages', 'max_tokens', 'temperature', 'reasoning'],
  'body key order is part of the cache key, keep it fixed',
);
console.log('usage tokens: ok');
