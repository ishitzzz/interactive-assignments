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

// The live server's failure: every model struck, so nothing could generate until a redeploy. The
// reset has to happen in the product path itself (generateLesson), not in a test-only helper, so
// this drives generateLesson with a deadline that has already passed and checks the strikes are gone.
{
  const { generateLesson } = await import('../lib/generate.js');
  strike('openai/gpt-oss-20b');
  strike('qwen/qwen3.8-27b');
  ok('a lesson run starts with no model struck', async () => {
    let threw = false;
    try { await generateLesson({ topic: 'fractions', level: 'class 6', deadline: Date.now() - 1 }); } catch { threw = true; }
    assert.equal(threw, true);
    assert.deepEqual(strikesList(), []);
  });
}

console.log(n + ' passed, 0 failed');
