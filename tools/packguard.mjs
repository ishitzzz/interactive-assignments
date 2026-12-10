#!/usr/bin/env node
// Fail a build that carries data or credentials. Usage: tools/packguard.mjs ARCHIVE...
import { inspectArchive } from '../lib/packguard.js';

const files = process.argv.slice(2);
if (!files.length) {
  console.error('usage: tools/packguard.mjs ARCHIVE...');
  process.exit(2);
}
let bad = 0;
for (const f of files) {
  let r;
  try { r = inspectArchive(f); } catch (e) { console.error(`packguard: cannot read ${f}: ${e.message}`); process.exit(2); }
  if (r.ok) { console.log(`packguard: ${f} clean (${r.entries} entries)`); continue; }
  bad++;
  console.error(`packguard: ${f} REJECTED`);
  for (const p of r.problems) console.error(`  ${p.kind}: ${p.entry} - ${p.why}${p.at ? ' (' + p.at + ')' : ''}`);
}
process.exit(bad ? 1 : 0);
