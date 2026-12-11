// A verdict is believed only when it is about the bytes the server holds and carries a live nonce.
const assert = (await import('node:assert')).default;
const { simHash, issueNonce, readVerdict, consumeNonce } = await import('../lib/simverdict.js');
let n = 0; const ok = (name, fn) => { try { fn(); n++; console.log('PASS', name); } catch (e) { console.log('FAIL', name, '-', e.message); process.exitCode = 1; } };

const html = '<!doctype html><html><body><canvas></canvas><script>axes({xlabel:"t"})</script></body></html>';
const other = html.replace('xlabel:"t"', 'xlabel:"v"');

ok('the hash is of the exact bytes', () => {
  assert.equal(simHash(html), simHash(html));
  assert.notEqual(simHash(html), simHash(other));
  assert.notEqual(simHash(html), simHash(html + ' '));
});
ok('a clean verdict about the stored sim is a pass', () => {
  const nonce = issueNonce('a1', 's1');
  const v = readVerdict({ hash: simHash(html), nonce, problems: [] }, html, 'a1', 's1');
  assert.equal(v.ok, true); assert.equal(v.verdict, 'pass');
});
ok('any problem makes it a fail', () => {
  const nonce = issueNonce('a1', 's1');
  const v = readVerdict({ hash: simHash(html), nonce, problems: ['never called axes()'] }, html, 'a1', 's1');
  assert.equal(v.verdict, 'fail'); assert.deepEqual(v.problems, ['never called axes()']);
});
ok('a verdict about a different sim is refused', () => {
  const nonce = issueNonce('a1', 's1');
  assert.equal(readVerdict({ hash: simHash(other), nonce, problems: [] }, html, 'a1', 's1').ok, false);
});
ok('a verdict with no nonce is refused', () => assert.equal(readVerdict({ hash: simHash(html), problems: [] }, html, 'a1', 's1').ok, false));
ok('a nonce from another sim is refused', () => {
  const nonce = issueNonce('a1', 's2');
  assert.equal(readVerdict({ hash: simHash(html), nonce, problems: [] }, html, 'a1', 's1').ok, false);
});
ok('an expired nonce is refused', () => {
  const t0 = Date.now(); const nonce = issueNonce('a1', 's1', t0);
  assert.equal(readVerdict({ hash: simHash(html), nonce, problems: [] }, html, 'a1', 's1', t0 + 31 * 60e3).ok, false);
});
ok('a used nonce cannot be replayed', () => {
  const nonce = issueNonce('a1', 's1'); consumeNonce('a1', 's1');
  assert.equal(readVerdict({ hash: simHash(html), nonce, problems: [] }, html, 'a1', 's1').ok, false);
});
ok('a check that could not run is unknown, not a failed sim', () => {
  const nonce = issueNonce('a1', 's1');
  const v = readVerdict({ hash: simHash(html), nonce, problems: ['the check could not run in this browser'], couldNotRun: true }, html, 'a1', 's1');
  assert.equal(v.ok, true); assert.equal(v.verdict, 'unknown');
});
ok('a check that could not run is never recorded as a pass', () => {
  const nonce = issueNonce('a1', 's1');
  const v = readVerdict({ hash: simHash(html), nonce, problems: [], couldNotRun: true }, html, 'a1', 's1');
  assert.equal(v.verdict, 'unknown');
});
ok('a verdict with no problem list is refused', () => {
  const nonce = issueNonce('a1', 's1');
  assert.equal(readVerdict({ hash: simHash(html), nonce }, html, 'a1', 's1').ok, false);
});

console.log(n + ' passed, 0 failed');
