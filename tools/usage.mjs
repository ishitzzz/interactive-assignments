#!/usr/bin/env node
// Print the per-call counter for a day: node tools/usage.mjs [YYYY-MM-DD]
// The table is sorted by tokens spent, and prompt is kept apart from completion: on a
// free route the request cap is per call, so what a call cost is only readable as a split.
import { usageToday } from '../lib/usage.js';
const u = usageToday(process.argv[2]);
const rows = Object.entries(u.by).sort((a, b) => b[1].tokens - a[1].tokens);
const pct = (part, whole) => (whole ? Math.round((part / whole) * 100) + '%' : '-');
console.log(`day ${u.day}: ${u.total} calls, ${u.ok} ok, ${u.failed} failed, ${Math.round(u.ms / 1000)}s total`);
console.log(`tokens ${u.tokens} = prompt ${u.prompt} (${pct(u.prompt, u.tokens)}) + completion ${u.completion} (${pct(u.completion, u.tokens)})`);
console.log(`cached ${u.cached} on ${u.cacheHits} calls, thoughts ${u.thought}, spent on failures ${u.emptyPaid}`);
if (!rows.length) console.log('(no rows for this day)');
for (const [k, b] of rows) {
  console.log(`${String(b.n).padStart(4)} calls ${String(b.failed).padStart(3)} failed  tokens ${String(b.tokens).padStart(7)}  p ${String(b.prompt).padStart(7)}  c ${String(b.completion).padStart(7)}  cached ${String(b.cached).padStart(6)}  ${k}`);
}
