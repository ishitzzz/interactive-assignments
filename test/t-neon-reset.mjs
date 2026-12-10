import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../lib/neon.js', import.meta.url), 'utf8');
assert.match(src, /if \(state\.failures\) \{ state\.failures = 0; state\.lastError = ''; \}/);
assert.match(src, /state\.failures\+\+; state\.lastErrorAt = Date\.now\(\); state\.lastError = String\(e\.message\)/);
const ok = src.indexOf('state.failures = 0');
const bad = src.indexOf('state.failures++');
assert.ok(ok > 0 && bad > ok, 'the reset must sit in the successful path');
console.log('Neon failure counter: reset on success, still counted on failure');
