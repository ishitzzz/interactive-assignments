import assert from 'node:assert';
const { strike, struck, strikesList, clearStrikes } = await import('../lib/llm.js');
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('PASS', name); };

ok('a model starts unstruck', () => {
  clearStrikes();
  assert.equal(struck('nvidia/nemotron-3.5-super-vl:free'), false);
});

ok('a bad answer strikes that model for the run', () => {
  strike('nvidia/nemotron-3.5-super-vl:free');
  assert.equal(struck('nvidia/nemotron-3.5-super-vl:free'), true);
  assert.deepEqual(strikesList(), ['nvidia/nemotron-3.5-super-vl:free']);
});

ok('a strike on a prefixed name strikes the bare model too', () => {
  strike('groq:openai/gpt-oss-20b');
  assert.equal(struck('openai/gpt-oss-20b'), true);
});

ok('striking one model leaves the others alone', () => {
  assert.equal(struck('nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free'), false);
});

ok('a new run starts clean', () => {
  clearStrikes();
  assert.deepEqual(strikesList(), []);
  assert.equal(struck('openai/gpt-oss-20b'), false);
});

console.log(n + ' passed, 0 failed');
