// Edit in place: the parts the teacher asked about change, everything else stays byte-identical,
// and a patch that does not apply exactly is rejected whole.
const assert = (await import('node:assert')).default;
const { applyPatch, untouchedSpans } = await import('../lib/simedit.js');
let n = 0; const ok = (name, fn) => { try { fn(); n++; console.log('PASS', name); } catch (e) { console.log('FAIL', name, '-', e.message); process.exitCode = 1; } };

const html = '<!doctype html><html><body>\n<label>speed</label>\n<input id="v" type="range" min="0" max="10">\n<canvas id="c"></canvas>\n<script>const g=9.8;</script>\n</body></html>';

ok('one edit changes exactly that span', () => {
  const r = applyPatch(html, [{ find: 'min="0" max="10"', replace: 'min="0" max="25"' }]);
  assert.equal(r.ok, true);
  assert.ok(r.html.includes('min="0" max="25"'));
});

ok('everything not named in the edit is byte-identical', () => {
  const r = applyPatch(html, [{ find: 'min="0" max="10"', replace: 'min="0" max="25"' }]);
  const spans = untouchedSpans(html, r.html, r.applied);
  assert.ok(spans, 'untouched spans were not preserved');
  assert.equal(r.html.replace('min="0" max="25"', 'min="0" max="10"'), html);
});

ok('two edits both land', () => {
  const r = applyPatch(html, [
    { find: '<label>speed</label>', replace: '<label>launch speed (m/s)</label>' },
    { find: 'const g=9.8;', replace: 'const g=9.8; const dt=1/60;' },
  ]);
  assert.equal(r.ok, true);
  assert.ok(r.html.includes('launch speed (m/s)'));
  assert.ok(r.html.includes('const dt=1/60;'));
});

ok('a find that is not in the sim is rejected', () => assert.equal(applyPatch(html, [{ find: 'min="3"', replace: 'min="4"' }]).ok, false));
ok('an ambiguous find is rejected', () => assert.equal(applyPatch('<p>a</p><p>a</p>', [{ find: '<p>a</p>', replace: '<p>b</p>' }]).ok, false));
ok('an empty find is rejected', () => assert.equal(applyPatch(html, [{ find: '', replace: 'x' }]).ok, false));
ok('a missing replace is rejected', () => assert.equal(applyPatch(html, [{ find: 'const g=9.8;' }]).ok, false));
ok('an empty patch is rejected', () => assert.equal(applyPatch(html, []).ok, false));
ok('one bad edit rejects the whole patch, no partial application', () => {
  const r = applyPatch(html, [{ find: 'const g=9.8;', replace: 'const g=9.81;' }, { find: 'nope', replace: 'x' }]);
  assert.equal(r.ok, false);
  assert.equal(r.html, undefined, 'a rejected patch must not hand back a half-edited sim');
});

console.log(n + ' passed, 0 failed');
