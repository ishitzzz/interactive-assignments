// Questions are written one concept at a time when a lesson has more than one, so the clock covers a
// third of the writing instead of all of it. One concept failing does not cost the lesson its bank.
//
// This used to grep the source for the lines that do it. That passed whenever the text was still
// there, whether or not the behaviour worked. Now it runs the real function with its own bank in
// place of the model, so it fails if the calls, the order, the ids or the failure handling change.
import { generateQuestionsFor, QUESTIONS_ATTEMPT_MS } from '../lib/generate.js';
let pass = 0, fail = 0;
const t = (n, c) => { if (c) pass++; else fail++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}`); };

const q = (concept) => ({
  type: 'question', concept,
  stem: 'What happens to the value of ' + concept + ' when you double it?',
  options: [{ text: 'it doubles', correct: true, misconception: '', remedial: null },
            { text: 'it halves', correct: false, misconception: 'inverts the operation', remedial: { title: 'Try this', body: 'Double 3 and see.' } },
            { text: 'it stays the same', correct: false, misconception: 'treats it as fixed', remedial: { title: 'Try this', body: 'Double 3 and see.' } },
            { text: 'it becomes zero', correct: false, misconception: 'confuses doubling with clearing', remedial: { title: 'Try this', body: 'Double 3 and see.' } }],
});

const lesson = (names) => ({
  title: 'Doubling', level: 'University year 1', language: 'English',
  concepts: names.map((n, i) => ({ id: 'c' + (i + 1), name: n })),
  blocks: names.flatMap((n, i) => ([
    { type: 'text', concept: 'c' + (i + 1), heading: n, body: 'Text about ' + n + ' only.' },
  ])),
});

// 1. One call per concept, in plan order, each tagged with its own concept.
{
  const calls = [];
  const ask = async (user, deadline, concepts, attemptMs) => {
    calls.push({ user, ids: concepts.map((c) => c.id), attemptMs });
    return { blocks: [q(concepts[0].id), q(concepts[0].id)], model: 'm/' + concepts[0].id };
  };
  const out = await generateQuestionsFor(lesson(['Doubling', 'Halving', 'Zero']), { ask });
  t('a three-concept lesson makes three calls', calls.length === 3);
  t('each call carries exactly one concept', calls.every((c) => c.ids.length === 1));
  t('the concepts are asked in plan order', calls.map((c) => c.ids[0]).join(',') === 'c1,c2,c3');
  t('every question is tagged with its own concept', out.blocks.map((b) => b.concept).join(',') === 'c1,c1,c2,c2,c3,c3');
  t('question ids are namespaced per concept', out.blocks.map((b) => b.id).join(',') === 'c1-q1,c1-q2,c2-q1,c2-q2,c3-q1,c3-q2');
  t('the blocks come back in concept order', out.blocks.map((b) => b.stem.slice(-30)).join('|').includes('c3') && out.blocks[0].concept === 'c1');
  t('each concept gets less than the whole-lesson attempt', calls.every((c) => c.attemptMs > 0 && c.attemptMs < QUESTIONS_ATTEMPT_MS));
  t('a concept is only shown its own text', calls[0].user.includes('Text about Doubling') && !calls[0].user.includes('Text about Halving'));
  t('a model name comes back with the bank', ['m/c1', 'm/c2', 'm/c3'].includes(out.model));
}

// 2. A concept that fails costs only that concept.
{
  const ask = async (user, deadline, concepts) => {
    if (concepts[0].id === 'c2') throw new Error('lane returned nothing');
    return { blocks: [q(concepts[0].id), q(concepts[0].id)], model: 'm/fast' };
  };
  let out = { blocks: [] };
  try { out = await generateQuestionsFor(lesson(['A', 'B', 'C']), { ask }); } catch (e) { console.log('      threw: ' + e.message); }
  t('two of three concepts still produce a bank', out.blocks.length === 4);
  t('the surviving questions keep their own concepts', out.blocks.map((b) => b.concept).join(',') === 'c1,c1,c3,c3');
}

// 3. A single-concept lesson still takes one call for the whole lesson.
{
  const calls = [];
  const ask = async (user, deadline, concepts) => { calls.push(concepts.length); return { blocks: [q('c1'), q('c1')], model: 'm/fast' }; };
  const out = await generateQuestionsFor(lesson(['Only one idea']), { ask });
  t('a single-concept lesson makes one call', calls.length === 1);
  t('the single call carries the lesson, not a concept', calls[0] === 1);
  t('a single-concept bank is returned as written', out.blocks[0].id === undefined);
}

// 4. The floor still applies, and nothing hides an empty lesson.
{
  const ask = async (user, deadline, concepts) => ({ blocks: concepts[0].id === 'c1' ? [q('c1')] : [], model: 'm/fast' });
  let threw = '';
  try { await generateQuestionsFor(lesson(['A', 'B']), { ask }); } catch (e) { threw = e.message; }
  t('one usable question from the whole lesson is still a failure', /^questions: /.test(threw));
}
{
  const ask = async (user, deadline, concepts) => ({ blocks: [q(concepts[0].id)], model: 'm/fast' });
  const out = await generateQuestionsFor(lesson(['A', 'B']), { ask });
  t('one question from each of two concepts meets the floor', out.blocks.length === 2 && out.blocks.map((b) => b.concept).join(',') === 'c1,c2');
}
{
  const ask = async () => { throw new Error('lane down'); };
  let threw = '';
  try { await generateQuestionsFor(lesson(['A', 'B']), { ask }); } catch (e) { threw = e.message; }
  t('every concept failing is a failure, not an empty bank', /^questions: /.test(threw) && /lane down/.test(threw));
}

console.log(`\n${pass}/${pass + fail} passed`);
if (fail) process.exit(1);
