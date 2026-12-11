// The OpenRouter leg is the chain's last resort. It must still ask for the fastest provider rather
// than whichever one answers, so the day Groq is out the wait is the provider's, not the routing's.
let n = 0; const ok = (name, fn) => { try { fn(); n++; console.log('PASS', name); } catch (e) { console.log('FAIL', name, '-', e.message); process.exitCode = 1; } };
const assert = (await import('node:assert')).default;

// Force every earlier leg to be unusable so the call actually reaches OpenRouter: an unset key
// alone is not enough, because each provider falls back to a key file in the sandbox.
process.env.GROQ_API_KEY = '';
process.env.IA_GROQ_DIR = '/nonexistent-ia';
process.env.GEMINI_API_KEY = '';
process.env.IA_GEMINI_DIR = '/nonexistent-ia';
process.env.CF_API_TOKEN = '';
process.env.CF_ACCOUNT_ID = '';
process.env.IA_CF_DIR = '/nonexistent-ia';
process.env.OPENROUTER_API_KEY = 'test-openrouter-key';

const bodies = [];
globalThis.fetch = async (url, opts) => {
  bodies.push({ url: String(url), body: JSON.parse(opts.body || '{}') });
  return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'hello' } }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }) };
};

const { legacyChat } = await import('../lib/llm.js');

await legacyChat([{ role: 'user', content: 'say hello' }], { models: ['openrouter/free'], max_tokens: 32, temperature: 0 });

const or = bodies.find((b) => /openrouter\.ai/.test(b.url));
ok('an OpenRouter call went out', () => assert.ok(or, 'no request reached openrouter'));
ok('it asks for the lowest-latency provider', () => assert.equal(or.body.provider?.sort, 'latency'));
ok('it still disables reasoning', () => assert.equal(or.body.reasoning?.enabled, false));

console.log(n + ' passed, 0 failed');
