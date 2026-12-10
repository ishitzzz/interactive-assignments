import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src=readFileSync(new URL('../lib/shared.js',import.meta.url),'utf8');
assert.match(src,/if \(j && j\.status !== 'done'\)/);
assert.match(src,/q\.keycheck = 'unchecked'/);
assert.match(src,/UPDATE assignments SET lesson=\? WHERE id=\?/);
console.log('Keys-unchecked fallback: 3 assertions passed');
