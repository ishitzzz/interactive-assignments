// A teacher must never read the lesson checks' internal shorthand. These are the exact strings the
// teacher panel showed on the "Heaps and priority queues" failures, plus the rest of the checks.
const { plainCheck, failureSentence } = await import('../lib/shared.js');
let pass = 0, fail = 0;
const ok = (c, name, extra = '') => { if (c) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name, '-', extra); } };
const shorthand = (s) => /\bc\d+\s*:/.test(s) || /[a-z]+_[a-z]+/.test(s) || /worked_example|teaching_mode|visual_reason|reteach/.test(s);

const seen = [
  'c1: classify the concept as visual, dynamic, or abstract.',
  'lesson text failed: c2: concept missing reteach',
  'c1: include one teaching text block with a structured worked_example.',
  'c2: teach the idea in at least three distinct explanatory paragraphs and 85 words, before the worked example.',
  'c1: worked_example needs a heading, a concrete setup, at least two reasoned steps, and a result that explains what it means.',
  'c2: add an interaction that shows what changes, before the questions.',
  'c1: explain why a visual would not teach this abstract concept; do not use this category to skip useful visuals.',
  'Teach at most 2 concepts. Keep each explanation and worked example complete.',
];
for (const s of seen) {
  const out = plainCheck(s);
  ok(!shorthand(out) && out.length > 10, 'plain words for: ' + s.slice(0, 48), out);
}
ok(/never marked as visual/.test(plainCheck('c1: classify the concept as visual, dynamic, or abstract.')), 'the classify check reads as a missing label, not a code');
ok(/second explanation/.test(plainCheck('c2: concept missing reteach')), 'the reteach check reads as a missing explanation');

const sentence = failureSentence('c1: classify the concept as visual, dynamic, or abstract. | c2: concept missing reteach');
ok(!shorthand(sentence), 'the sentence a teacher sees carries no shorthand', sentence);
ok(/failed our checks/.test(sentence) && /saved/.test(sentence), 'it still says what happened and that the inputs are kept', sentence);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
