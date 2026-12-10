import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../lib/generate.js', import.meta.url), 'utf8');
assert.match(src, /slice\(0, 6000\)/, 'the previous sim sent back for a fix must be truncated');
assert.match(src, /it is truncated; write the whole document again/, 'the model must be told the reference copy is truncated');
console.log('Sim retry prompt: previous version is capped at 6000 characters');
