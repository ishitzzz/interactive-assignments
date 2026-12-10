// The three ways a description could end up judging the wrong picture, each pinned by a test:
// 1. a description bound to bytes the caller did not ask about,
// 2. a cache entry written for one image handed out for another,
// 3. an empty description treated as no objection.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { hashOf, cacheHit, describesUsable, askMarks } from '../lib/marks.js';
import { storeKey } from '../lib/pictures.js';

let pass = 0;
const ok = (name, fn) => { fn(); pass++; console.log('ok -', name); };

ok('hashOf is the whole sha1 of the bytes, and two images differ', () => {
  const a = hashOf(Buffer.from('picture-one').toString('base64'));
  const b = hashOf(Buffer.from('picture-two').toString('base64'));
  assert.equal(a.length, 40);
  assert.notEqual(a, b);
});

ok('a cache entry recorded for other bytes is not a hit', () => {
  const mine = hashOf('AAA');
  const theirs = hashOf('BBB');
  // Same key, entry written against different bytes: this is the collision that would ship
  // another concept's picture. It must be ignored, not returned.
  const cache = { ['v3:' + mine]: { bytesHash: theirs, describes: 'a water cycle diagram', proseLang: 'english' } };
  assert.equal(cacheHit(cache, mine), null);
});

ok('an entry with no description is not a hit', () => {
  const h = hashOf('CCC');
  const cache = { ['v3:' + h]: { bytesHash: h, describes: '   ', proseLang: 'none' } };
  assert.equal(cacheHit(cache, h), null);
});

ok('a good entry for the same bytes is a hit', () => {
  const h = hashOf('DDD');
  const cache = { ['v3:' + h]: { bytesHash: h, describes: 'a labelled lever diagram', proseLang: 'english' } };
  assert.equal(cacheHit(cache, h).describes, 'a labelled lever diagram');
});

ok('empty descriptions are never usable', () => {
  for (const v of ['', '   ', null, undefined, '\n']) assert.equal(describesUsable(v), false, JSON.stringify(v));
  assert.equal(describesUsable('a microscope'), true);
});

ok('two long concepts sharing their first 60 characters get different store keys', () => {
  const base = 'the behaviour of an ideal gas in a sealed container under changing conditions ';
  const a = base + 'alpha';
  const b = base + 'beta';
  assert.equal(a.slice(0, 60), b.slice(0, 60));
  assert.notEqual(storeKey(a, 'English'), storeKey(b, 'English'));
  assert.equal(storeKey('Water cycle', 'English'), storeKey(' water  CYCLE ', 'English'));
});

ok('askMarks refuses to describe bytes that are not the ones it was asked about', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vbind-'));
  const f = path.join(dir, 'x.jpg');
  fs.writeFileSync(f, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]));
  const wrong = hashOf(Buffer.from('some other image').toString('base64'));
  const r = await askMarks(f, { expectHash: wrong });
  assert.ok(r.error, 'expected an error');
  assert.match(r.error, /different bytes|changed between fetch and describe/);
  assert.equal(r.describes, undefined);
});

console.log('\n' + pass + ' vision binding tests passed');
