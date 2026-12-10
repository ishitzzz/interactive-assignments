// Wording-panel fixes: internal tokens never reach a human, no zero shown as a
// score, a caption that describes a different picture fails the validator.
import { readFileSync } from 'node:fs';
import { vizOffTopic } from '../lib/generate.js';

let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name); } };

const ed = readFileSync(new URL('../public/ed.html', import.meta.url), 'utf8');
const a = readFileSync(new URL('../public/a.html', import.meta.url), 'utf8');
const lang = readFileSync(new URL('../lib/lang.js', import.meta.url), 'utf8');
const gen = readFileSync(new URL('../lib/generate.js', import.meta.url), 'utf8');

// 1. the editor block header shows a human name, never a raw type/kind token
ok(/Mark a weak spot/.test(ed), 'editor pin button says "Mark a weak spot"');
ok(!/Students find this hard/.test(ed), 'editor pin button no longer claims what students find hard');
ok(!/text-transform:uppercase;letter-spacing:\.05em/.test(ed), 'block header is not blanket uppercased');
ok(/VIZ_NAMES/.test(ed) && /'Fraction bars'/.test(ed), 'viz kinds map to human names');
ok(!/\|\|'Interactive'/.test(ed), 'no raw "Interactive" fallback token');

// evaluate blockLabel straight out of the page
const src = ed.match(/const VIZ_NAMES=[\s\S]*?\nfunction blockLabel\(b\)\{[\s\S]*?\n\}/);
ok(!!src, 'blockLabel found in ed.html');
if (src) {
  const fn = new Function(src[0] + '; return blockLabel;')();
  ok(fn({ type: 'viz', kind: 'frac' }) === 'Fraction bars', 'frac block reads "Fraction bars"');
  ok(fn({ type: 'viz', kind: 'wat', title: 'Number line' }) === 'Number line', 'unknown kind falls back to the block title');
  ok(fn({ type: 'viz', kind: 'wat' }) === 'Visual', 'unknown kind with no title reads "Visual"');
  ok(fn({ type: 'question' }) === 'Question', 'question block still reads "Question"');
  const labels = ['viz', 'question', 'graph', 'table', 'text', 'sim'].map((t) => fn({ type: t, kind: 'frac' }));
  ok(!labels.some((l) => /INTERACTIVE|undefined|null|\bfrac\b|\bviz\b/i.test(l)), 'no block label leaks a token: ' + labels.join(', '));
}

// 2. finish screen never prints a zero score
ok(/first_try_none/.test(a) && /r\.ok===0/.test(a), 'finish screen branches at zero first-try');
const zeroLine = a.match(/r\.ok===0\?str\('first_try_none','([^']+)'\)/);
ok(!!zeroLine && !/\d/.test(zeroLine[1]), 'zero case says what to do next, with no number: ' + (zeroLine ? zeroLine[1] : 'missing'));
ok(/First try: \{ok\} of \{t\}/.test(lang), 'count kept for a non-zero first try');
ok((lang.match(/first_try_none:/g) || []).length === 2, 'first_try_none present in both language tables');

// 3. plain words before the term
ok(/called a common factor/.test(gen), 'prompt asks for plain words, then the term');

// 4. a caption about a different picture fails
ok(/caption describes something the picture does not show/.test(gen), 'caption-mismatch rule present');
const fracViz = {
  kind: 'frac',
  title: 'Sharing a pizza',
  caption: 'One half next to one quarter of the same whole.',
  data: { fractions: [[1, 2], [1, 4]], items: [{ s: 'label', t: 'one half' }, { s: 'label', t: 'one quarter' }] },
};
ok(vizOffTopic(fracViz, 'One half and one quarter', '') === '', 'matching caption passes: ' + JSON.stringify(vizOffTopic(fracViz, 'One half and one quarter', '')));
const badViz = {
  kind: 'frac',
  title: 'Sharing a pizza',
  caption: 'A car travels 60 km in one hour along a straight road.',
  data: { fractions: [[1, 2], [1, 4]], items: [{ s: 'label', t: 'one half' }, { s: 'label', t: 'one quarter' }] },
};
const bad = vizOffTopic(badViz, 'One half and one quarter', '');
ok(/caption describes something the picture does not show/.test(bad), 'off-picture caption fails: ' + bad);

// 5. a brand-new teacher sees the helper line and a button that agrees with it
const dash = readFileSync(new URL('../public/dashboard.html', import.meta.url), 'utf8');
const empty = dash.match(/if\(!a\.length\)\{l\.innerHTML=(arch\?'[^']*':'([^']*)')/);
ok(!!empty, 'empty dashboard branch exists');
if (empty) {
  ok(/No assignments yet/.test(empty[2]) && /Describe a topic/.test(empty[2]), 'helper line tells a new teacher what to do');
  ok(/href="\/new">Create your first assignment</.test(dash), 'button says "Create your first assignment" and opens /new');
  ok(!/<table/.test(dash), 'no empty table is rendered for a new teacher');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
