// A picture acceptance row is only evidence if the candidates it reports are the ones fetched
// for its own concept in its own run. This is the check that used to be missing: one row in the
// committed artifact carried the previous concept's whole checked ten and another concept's file.
import fs from 'node:fs';
import { rowProblems } from '../tools/picture-rows.mjs';

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name); } };
const cand = (concept, title) => ({ for: concept, title, score: 1, licence: 'x', via: 'commons' });

// The defect, reproduced: another concept's candidates in this row.
const leaked = { id: 'jal', shipped: 'The Water Cycle.png', shippedPos: 0, pickSource: 'ranked', checked: [cand('electrical field', 'Field lines.png')] };
ok('foreign candidates are rejected', rowProblems(leaked, 'jal').length > 0);
ok('the message names the concept rule', /not fetched for this concept/.test(rowProblems(leaked, 'jal').join(' ')));

// Shipped a picture that is not in its own list.
const outsider = { shipped: 'Other.png', shippedPos: 2, pickSource: 'ranked', checked: [cand('jal', 'A.png'), cand('jal', 'B.png')] };
ok('a pick outside its own candidates is rejected', rowProblems(outsider, 'jal').length > 0);

// Shipped with no candidates at all, without a cache reason.
const empty = { shipped: 'A.png', shippedPos: 1, pickSource: 'ranked', checked: [] };
ok('a pick with no candidates checked is rejected', rowProblems(empty, 'jal').length > 0);
// ...but a stored-picture hit legitimately checks nothing.
ok('a stored-picture hit with no candidates is accepted', rowProblems({ shipped: 'A.png', shippedPos: 1, pickSource: 'cache', checked: [] }, 'jal').length === 0);

// A clean row.
const clean = { shipped: 'B.png', shippedPos: 2, pickSource: 'ranked', checked: [cand('jal', 'A.png'), cand('jal', 'B.png')] };
ok('a clean row passes', rowProblems(clean, 'jal').length === 0);
// A row that shipped nothing is fine.
ok('a row with no pick passes', rowProblems({ shipped: null, checked: [cand('jal', 'A.png')] }, 'jal').length === 0);
// Position 0 means "not in the list" and must never be written.
ok('position 0 is rejected', rowProblems({ shipped: 'A.png', shippedPos: 0, pickSource: 'ranked', checked: [cand('jal', 'A.png')] }, 'jal').length > 0);

// The committed artifact: no two rows may report the same candidate list, and the known
// contaminated row must not be in it.
const art = JSON.parse(fs.readFileSync(new URL('../docs/acceptance/run.json', import.meta.url), 'utf8'));
const seen = new Map();
const dupes = [];
for (const r of art.rows) {
  const k = (r.checked || []).map((x) => x.title).join('|');
  if (seen.has(k)) dupes.push(seen.get(k) + '+' + r.id); else seen.set(k, r.id);
}
ok('no two artifact rows share a candidate list', dupes.length === 0);
ok('the contaminated jal row is not in the artifact', !art.rows.some((r) => r.id === 'jal'));
ok('the artifact records why the row was dropped', /harness|leak|state/i.test(JSON.stringify(art.dropped || '')));

console.log((fail ? 'FAILED ' : '') + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
