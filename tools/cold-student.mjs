// Cold-student harness: can someone who never attended the class, and knows nothing about the
// topic, work through the lesson alone and then answer a question they have never seen?
//
// The lesson is given to a model with no context on the topic. It answers the lesson's own
// questions as a student would, with the app's feedback (right/wrong and the reteach text) but
// never the correct flags; then it answers a held-out set drawn from the same topic that the
// lesson does not contain, with no feedback. Only the held-out set is scored: the lesson's own
// questions were taught, so passing them proves nothing.
//
// Honesty rules for this harness:
// - The student prompt carries the lesson's teaching text and the question stems. It never sees
//   an option's correct flag, an answer key, or the held-out set before the last stage.
// - Scoring is exact match on a multiple-choice option. That is objective. Anything subjective
//   (is the explanation clear? did the reteach teach?) is reported as "not scored", never guessed.
import { chat } from '../lib/llm.js';

const STOP = new Set('the and for with that this from have what when which your you are was were will would can could about into their them they there here than then does did doing how why who whom whose not but all any each more most some such only also very just'.split(' '));
const words = (t) => (String(t || '').toLowerCase().match(/[a-z\u0900-\u097F]{4,}/g) || []).filter((w) => !STOP.has(w));

// The lesson as a student sees it: teaching content and the questions, never a correct flag.
export function studentView(lesson) {
  const out = [];
  out.push('LESSON: ' + lesson.title);
  if (lesson.summary) out.push(lesson.summary);
  for (const b of lesson.blocks || []) {
    if (b.type === 'text') out.push('SECTION ' + (b.heading || '') + '\n' + (b.body || ''));
    else if (b.type === 'viz') out.push('VISUAL: ' + (b.title || '') + (b.caption ? '\n' + b.caption : '') + (b.data ? '\n' + JSON.stringify(b.data).slice(0, 900) : ''));
    else if (b.type === 'sim') out.push('INTERACTIVE: ' + (b.title || '') + '\nGoal: ' + (b.goal || '') + '\nSpec: ' + (b.spec || '') + '\nTry: ' + (b.explore_prompt || ''));
    else if (b.type === 'table') out.push('TABLE: ' + JSON.stringify(b.data || b.rows || '').slice(0, 900));
    else if (b.type === 'question') {
      out.push('PRACTICE QUESTION (' + b.id + '): ' + b.stem + '\n' + (b.options || []).map((o, i) => '  ' + i + ') ' + o.text).join('\n'));
    }
  }
  return out.join('\n\n');
}

const STUDENT_SYSTEM = `You are a student in a school class. You missed the lecture and you know nothing about this topic beyond what the lesson in front of you says. You are not allowed to use outside knowledge, and nothing here tells you which answers are right: work it out from the lesson alone, the way a real student would.
Answer in JSON only: {"answer": <the number of the option you choose>, "why": "<one short sentence in your own words>"}. Choose exactly one option. If the lesson does not let you work it out, choose your best guess and say so in "why".`;

const askStudent = async (lessonText, question, extra = '') => {
  const user = 'Here is the lesson you are working through:\n\n' + lessonText + '\n\n' + extra + 'QUESTION: ' + question.stem + '\n' + (question.options || []).map((o, i) => i + ') ' + o.text).join('\n') + '\n\nAnswer with the option number only, as JSON.';
  const { text } = await chat([{ role: 'system', content: STUDENT_SYSTEM }, { role: 'user', content: user }], { max_tokens: 300, temperature: 0.2, models: ['openai/gpt-oss-20b', 'openai/gpt-oss-120b'] });
  const m = String(text).match(/\{[\s\S]*\}/);
  let j = {};
  try { j = m ? JSON.parse(m[0]) : {}; } catch {}
  const n = Number(j.answer);
  return { pick: Number.isInteger(n) ? n : null, why: String(j.why || '').slice(0, 200) };
};

// A held-out set from the same topic that the lesson does not contain. The lesson's own question
// stems are excluded by word overlap, so a passing score cannot come from having been taught it.
export async function heldOut(lesson, count = 6) {
  const lessonStems = (lesson.blocks || []).filter((b) => b.type === 'question').map((b) => b.stem);
  const concepts = (lesson.concepts || []).map((c) => c.name).join(', ');
  const { text } = await chat([
    { role: 'system', content: 'You write exam questions for a school topic. Return ONLY JSON {"questions":[{"stem":string,"options":[{"text":string,"correct":boolean}],"concept":string}]} with exactly ' + count + ' questions, four options each, exactly one correct. Test the idea, not the wording: a student who understood the topic but memorised nothing must be able to answer, and a student who memorised a phrase from a textbook must not. No question may repeat a question the student has already seen.' },
    { role: 'user', content: 'Topic: ' + lesson.title + '\nLevel: ' + (lesson.level || '') + '\nConcepts: ' + concepts + '\nLanguage: ' + (lesson.language || 'English') + '\n\nQuestions the student has already seen (do not reuse or paraphrase these):\n' + lessonStems.map((s) => '- ' + s).join('\n') },
  ], { max_tokens: 2200, temperature: 0.4, models: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'] });
  const m = String(text).match(/\{[\s\S]*\}/);
  let j = {};
  try { j = m ? JSON.parse(m[0]) : {}; } catch {}
  const qs = Array.isArray(j.questions) ? j.questions : [];
  const clean = [];
  for (const q of qs) {
    if (!q || !q.stem || !Array.isArray(q.options) || q.options.length < 2) continue;
    const ci = q.options.findIndex((o) => o && o.correct === true);
    if (ci < 0) continue;
    const seen = words(q.stem);
    const overlap = lessonStems.some((s) => { const sw = new Set(words(s)); const hit = seen.filter((w) => sw.has(w)).length; return seen.length && hit / seen.length > 0.5; });
    if (overlap) continue;
    clean.push({ stem: q.stem, options: q.options.map((o) => ({ text: String(o.text) })), correct: ci, concept: String(q.concept || '') });
  }
  return clean.slice(0, count);
}

// Run one lesson. The student works the lesson's questions in order with the app's feedback, then
// answers the held-out set cold. Score is held-out only.
export async function coldStudent(lesson, { count = 6, log = () => {} } = {}) {
  const view = studentView(lesson);
  const practice = (lesson.blocks || []).filter((b) => b.type === 'question');
  const taught = [];
  for (const q of practice) {
    const a = await askStudent(view, q, taught.length ? 'What you have seen so far in this lesson:\n' + taught.slice(-2).join('\n') + '\n\n' : '');
    const key = (q.options || []).findIndex((o) => o.correct === true);
    const right = a.pick === key;
    log('practice ' + q.id + ': ' + (right ? 'right' : 'wrong (picked ' + a.pick + ', key ' + key + ')'));
    // The app's own feedback: the reteach text of the option the student chose, never the key.
    const remedial = !right && (q.options || [])[a.pick] && q.options[a.pick].remedial;
    if (remedial) taught.push('Feedback on your last answer: ' + [remedial.title, remedial.body].filter(Boolean).join('. '));
    else if (!right && q.explanation) taught.push('Feedback on your last answer: ' + q.explanation);
  }
  const held = await heldOut(lesson, count);
  if (!held.length) return { lesson: lesson.title, held: 0, correct: 0, score: null, note: 'no usable held-out questions', fails: [] };
  const fails = [];
  let correct = 0;
  for (const q of held) {
    const a = await askStudent(view, q, taught.length ? 'What you have seen so far in this lesson:\n' + taught.slice(-3).join('\n') + '\n\n' : '');
    const ok = a.pick === q.correct;
    if (ok) correct++;
    else fails.push({ stem: q.stem, concept: q.concept, picked: a.pick, key: q.correct, why: a.why });
    log('held-out: ' + (ok ? 'right' : 'wrong') + ' | ' + q.stem.slice(0, 70));
  }
  return { lesson: lesson.title, held: held.length, correct, score: correct / held.length, fails, note: '' };
}

if (process.argv[1] && process.argv[1].endsWith('cold-student.mjs')) {
  const fs = await import('node:fs');
  const f = process.argv[2];
  if (!f) { console.log('usage: node tools/cold-student.mjs <lesson.json>'); process.exit(2); }
  const j = JSON.parse(fs.readFileSync(f, 'utf8'));
  const lesson = j.lesson || j;
  const r = await coldStudent(lesson, { count: Number(process.argv[3] || 6), log: (s) => console.log(s) });
  console.log(JSON.stringify(r, null, 1));
  process.exit(0);
}
