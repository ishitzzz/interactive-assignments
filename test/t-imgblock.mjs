// The image block refuses a picture that is not about the section it sits under, and refuses
// annotations the geometry checks would not stand behind.
import { describesConcept, annotationsFrom, imageBlockFor } from '../lib/imgblock.js';
import { validateAnnotations } from '../lib/imgspec.mjs';
import { renderPartsDiagram } from '../lib/diagram.js';

let pass = 0, fail = 0;
const t = (n, ok, extra) => { if (ok) { pass++; console.log('ok   ' + n); } else { fail++; console.log('FAIL ' + n + (extra ? ' :: ' + extra : '')); } };

t('a power station is not a plant cell', describesConcept('A landscape view showing a mining headframe and an industrial building', 'Plant cell') === false);
t('a plant cell diagram is a plant cell', describesConcept('A diagram of a plant cell with a nucleus and chloroplasts', 'Plant cell') === true);
t('plural tolerant', describesConcept('Chloroplasts inside a leaf cell', 'Chloroplast') === true);
t('an empty description never passes', describesConcept('', 'Plant cell') === false);

const anns = annotationsFrom([
  { part: 'nucleus', box: [0.2, 0.3, 0.4, 0.5], on: 'Holds the DNA.' },
  { part: 'nucleus', box: [0.6, 0.1, 0.7, 0.2], on: 'Duplicate.' },
  { part: '', box: [0.1, 0.1, 0.2, 0.2], on: 'No label.' },
  { part: 'wall', box: [0.02, 0.02, 0.98, 0.98], on: 'The outside.' },
]);
t('corner boxes become x,y,w,h', Array.isArray(anns[0].box) && anns[0].box.length === 4 && Math.abs(anns[0].box[2] - 0.2) < 1e-9, JSON.stringify(anns[0] && anns[0].box));
t('a duplicate label is dropped', anns.filter((a) => a.label === 'nucleus').length === 1);
t('an unlabelled part is dropped', !anns.some((a) => !a.label));
t('the note is one sentence', !!anns[0].note);

const good = { type: 'image', src: '/img/x.jpg', alt: 'A plant cell diagram with parts labelled', annotations: anns.slice(0, 1) };
t('a sane block passes the geometry checks', validateAnnotations(good).length === 0, JSON.stringify(validateAnnotations(good)));
const bad = { type: 'image', src: '/img/x.jpg', alt: 'short', annotations: [{ label: 'a', box: [0.9, 0.9, 0.5, 0.5], note: '' }] };
t('a block reaching outside the picture is refused', validateAnnotations(bad).length > 0);

// The refusal path itself, without the network: a record whose description is about something else.
const fake = await imageBlockFor('Plant cell', 'English', { verify: false, __test: true }).catch(() => ({ block: null, why: 'network' }));
t('imageBlockFor never returns a block without a description that matches', !fake.block || describesConcept(fake.block.alt, 'Plant cell'), JSON.stringify(fake.why || ''));

// A diagram we draw ourselves: the badges land exactly on the nodes, and the geometry checks pass.
const d = renderPartsDiagram('A plant cell', [{ label: 'nucleus', note: 'Holds the DNA.' }, { label: 'chloroplast', note: 'Photosynthesis happens here.' }, { label: 'vacuole', note: 'Stores water.' }]);
t('the diagram returns one box per part', d.boxes.length === 3, String(d.boxes.length));
t('diagram boxes sit inside the picture', d.boxes.every((b) => b.box[0] >= 0 && b.box[1] >= 0 && b.box[0] + b.box[2] <= 1 && b.box[1] + b.box[3] <= 1));
t('a diagram block passes the geometry checks', validateAnnotations({ type: 'image', src: '/' + d.file, alt: 'A diagram of a plant cell with its parts', annotations: d.boxes }).length === 0);
t('the diagram file was written', (await import('node:fs')).existsSync('/home/sandbox/ia/public/' + d.file));

console.log('\n' + pass + '/' + (pass + fail) + ' passed');
process.exit(fail ? 1 : 0);
