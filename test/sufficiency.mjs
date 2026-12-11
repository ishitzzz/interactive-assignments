// The sufficiency metric itself: a card is scored on the moves a harder item needs, rationale
// sentences are not moves, and a missing move is named. No model is called here: the same lesson
// must give the same number every time, which is the whole point of measuring this way.
import { coverage, moves, terms, cardText, gaps, better } from '../lib/sufficiency.js';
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

// The card a student sees is the first two sentences of the concept's reteach text. The top-up pass
// measures that text, not the whole paragraph, so a move buried in sentence four cannot count.
const lesson = {
  title: 'Determinants',
  concepts: [{ id: 'c1', name: 'Determinant by cofactor expansion', reteach: { body: partial + ' This is faster than expanding along a column.' } }],
  blocks: [
    { id: 'q1', type: 'question', concept: 'c1', difficulty: 1, stem: 'easy', explanation: 'Expand along the first row. Add the terms.' },
    { ...hard, id: 'q9', type: 'question', concept: 'c1', difficulty: 3 },
  ],
};
ok(cardText(lesson.concepts[0]).split(/(?<=[.!?])\s+/).length === 2, 'the card text is the first two sentences only');
const g = gaps(lesson);
ok(g.length === 1 && g[0].item === 'q9', 'the gap is measured on the harder item, not the easy one', JSON.stringify(g.map((x) => x.item)));
ok(g[0].required === 4 && g[0].present === 2, 'the card is scored against the hard item\'s four moves', g[0].present + '/' + g[0].required);
ok(g[0].missing.some((m) => /Add the three products/i.test(m)), 'the missing move is named for the rewrite', JSON.stringify(g[0].missing.map((m) => m.slice(0, 30))));
// The card shows two sentences, so a rewrite that only teaches the steps in its third and fourth
// sentence teaches the student nothing. Packing the moves into the two sentences that are shown is
// what the top-up asks for, and this is the case that proves it can be done.
const packed = 'Expand along the first row using the cofactor signs, and compute each 2x2 minor by multiplying the diagonal terms. Multiply each minor by its entry and its sign, then add the three products to get the determinant.';
ok(better(lesson, 'c1', packed) === true, 'a rewrite that packs the missing moves into the two shown sentences is accepted');
ok(better(lesson, 'c1', full) === false, 'a rewrite that buries the moves past the second sentence is rejected, because the card cuts it there');
ok(better(lesson, 'c1', partial) === false, 'a rewrite that covers no more moves is rejected');
ok(better(lesson, 'c1', 'A determinant is a number. It is useful.') === false, 'a rewrite that drops the moves is rejected');
const covered = { ...lesson, concepts: [{ id: 'c1', name: 'x', reteach: { body: packed } }] };
ok(gaps(covered)[0].score === 1, 'a card that already covers the hard item reports full marks, so no call is made', String(gaps(covered)[0].score));
const single = { ...lesson, blocks: [lesson.blocks[0]] };
ok(gaps(single).length === 0, 'a concept with one item has nothing to compare against');

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
