#!/usr/bin/env node
// Acceptance run for the picture pipeline. The only supported way to reproduce the numbers.
// Prints one line per concept: flag source, path taken, pick, the model's description, timings.
// A person or an agent judges right / none / wrong from those lines - the script does not
// grade itself, because "wrong subject" is a judgement about what the picture shows.
import fs from 'node:fs';
import { findPicture, conceptRecord } from '../lib/pictures.js';

const table = JSON.parse(fs.readFileSync(new URL('../data/concepts.json', import.meta.url), 'utf8'));
const only = process.argv[2] ? process.argv[2].split(',') : null;
const rows = [];
for (const [id, c] of Object.entries(table)) {
  if (only && !only.includes(id)) continue;
  const t0 = Date.now();
  const r = await findPicture(c.en, 'English', '', '', c.en, { conceptId: id, concept: c.en, subject: c.subject, quantitative: c.quantitative });
  rows.push({ id, en: c.en, flagsFrom: c.source || 'hand', quantitative: !!c.quantitative, schematic: !!c.schematic,
    pick: r ? r.title : null, describes: r ? r.visionReason : '', licence: r ? r.licence : '', model: r ? r.visionModel : '',
    ms: r ? r.ms : { total: Date.now() - t0 } });
  console.log(JSON.stringify(rows[rows.length - 1]));
}
fs.writeFileSync('/tmp/pictures-acceptance.json', JSON.stringify(rows, null, 1));
const byFlag = rows.reduce((a, r) => { a[r.flagsFrom] = (a[r.flagsFrom] || 0) + 1; return a; }, {});
const unverified = rows.filter((r) => !r.pick && /UNVERIFIED/.test(JSON.stringify(r))).length;
console.log('FLAG SOURCES', JSON.stringify(byFlag));
console.log('PICKED', rows.filter((r) => r.pick).length, 'of', rows.length);
console.log('UNVERIFIED_ROWS', unverified);
// A pass cannot be declared while any row is unverified: an unverified row is not a rejection.
console.log('PASS_ALLOWED', unverified === 0 ? 'yes-if-wrong-is-zero' : 'NO (unverified rows)');
