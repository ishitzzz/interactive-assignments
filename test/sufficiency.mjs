// The sufficiency metric itself: a card is scored on the moves a harder item needs, rationale
// sentences are not moves, and a missing move is named. No model is called here: the same lesson
// must give the same number every time, which is the whole point of measuring this way.
import { coverage, moves, terms } from '../lib/sufficiency.js';
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' | ' + x : '')); } };

const hard = { stem: 'Find the determinant of a 3x3 matrix.', explanation: 'Expand along the first row using the cofactor signs. Compute each 2x2 minor by multiplying the diagonal terms. Multiply each minor by its entry and its sign. Add the three products to get the determinant. This is faster than expanding along a column because the first row has a zero.' };
const ms = moves(hard);
ok(ms.filter((m) => m.kind === 'rationale').length === 1, 'the sentence that explains why is classified as rationale', JSON.stringify(ms.map((m) => m.kind)));
ok(ms.filter((m) => m.kind === 'operation').length === 4, 'the four operations are counted as moves', String(ms.filter((m) => m.kind === 'operation').length));

const full = 'Expand along the first row using the cofactor signs. Compute each 2x2 minor by multiplying the diagonal terms. Multiply each minor by its entry and its sign. Add the three products to get the determinant.';
const partial = 'Expand along the first row using the cofactor signs. Compute each 2x2 minor by multiplying the diagonal terms.';
const cFull = coverage(full, hard);
const cPart = coverage(partial, hard);
ok(cFull.required === 4 && cFull.present === 4, 'a card carrying every move scores full coverage', cFull.present + '/' + cFull.required);
ok(cPart.required === 4 && cPart.present === 2, 'a card missing two moves scores two of four', cPart.present + '/' + cPart.required);
ok(Math.abs(cPart.score - 0.5) < 1e-9, 'the score is the fraction of moves present', String(cPart.score));
ok(cPart.missing.length === 2, 'the missing moves are listed', String(cPart.missing.length));
ok(cPart.missing.some((m) => /Add the three products/i.test(m.move)), 'the missing move is named', JSON.stringify(cPart.missing.map((m) => m.move.slice(0, 40))));
ok(coverage('', hard).present === 0, 'an empty card covers no moves');
ok(terms('Find the common denominator').includes('denominator') && !terms('the and for').length, 'generic words are not terms');
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
