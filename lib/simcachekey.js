// The cache key for a generated sim, and for a prefetched one.
//
// Strict on purpose. Two requests share a sim only when every field that can change what the model
// is asked for is identical, byte for byte: topic, level, board, language, notes and source. No
// trimming, no case folding, no fuzzy matching, no partial reuse. A teacher who asks for something
// different always gets something different, and the only thing ever reused is a request that is
// identical to one already made.
import { createHash } from 'node:crypto';

// Field order is fixed here rather than taken from the caller's object, so the same request made
// through two code paths produces the same key. The values themselves are never normalised.
export const SIM_KEY_FIELDS = ['topic', 'level', 'board', 'language', 'notes', 'source'];

export function simCacheKey(input = {}) {
  const exact = {};
  for (const f of SIM_KEY_FIELDS) {
    const v = input[f];
    // undefined and '' are different requests: one was never said, the other was said empty.
    exact[f] = v === undefined || v === null ? null : String(v);
  }
  return 'sim-' + createHash('sha256').update(JSON.stringify(exact)).digest('hex').slice(0, 32);
}
