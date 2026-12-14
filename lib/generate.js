import { checkWorkedExamples } from './worked-example-check.js';
import fs from 'node:fs';
import path from 'node:path';
import { canCheck, checkSim, checkSimKey, checkMode } from './simcheck.js';
import { keyedFromQuestion } from './simkey.js';
import { checkSpec } from './spec-sanity.js';
import { checkMeet, meetAt } from './meetspec.mjs';
import { checkPlot } from './plotgate.mjs';
import { checkUnits } from './units.mjs';
import { labelProblem } from './figcheck.mjs';
import { validateTable, checkTable as checkPayoffTable } from './tablespec.mjs';
import { validateExpr, compile } from '../public/expr.js';
import { applyDeclaredLines } from './linechart.js';
import { PV } from './prompts.js';
import { blockOffTopic, blockOffTopicTeacher } from './topic.js';
import { chat, extractJson, extractHtml, FAST, SIMM, strike, clearStrikes, allowanceRefusal } from './llm.js';
import { renderSim } from './simspec.mjs';
import { checkLessonDepth, putWorkedExamplesOnPage } from './lesson-depth.js';
import { normalizeLesson, normalizeQuestion } from './mathtext.js';
import { flagAnswerKey } from './keyfix.js';
import { dedupeBank, containment } from './dedupe.js';
import { gaps, better } from './sufficiency.js';
import { appendFile } from 'node:fs/promises';
import { join } from 'node:path';

const dataDir = () => process.env.IA_DATA_DIR || 'data';

const Q_SHAPE = `{"type":"question","id":"q1","concept":"<concept id>","difficulty":2,"stem":string,"options":[{"text":string,"correct":boolean,"misconception":string,"remedial":{"title":string,"body":string}}],"explanation":string,"hint_after_seconds":number,"hint":string}`;

// One complete lesson that passes checkLessonDepth and validateLesson, used in the prompt as a worked
// specimen rather than as more rules. The sim prompt had the same problem and the same fix: a specimen
// the model can copy beats a paragraph it has to interpret.
export const LESSON_SPECIMEN = {
  title: 'Reaction rate against temperature',
  summary: 'How a small rise in temperature makes a reaction much faster, and why the rate doubles for every ten degrees in many reactions.',
  concepts: [{
    id: 'c1',
    name: 'Why a warmer mixture reacts faster',
    teaching_mode: 'visual',
    reteach: { title: 'Temperature and collisions', body: 'At a higher temperature the particles move faster, so they collide more often and more of those collisions carry enough energy to break the bonds that must break.' },
  }],
  blocks: [
    { type: 'text', concept: 'c1', heading: 'What temperature changes',
      body: 'A reaction happens when particles collide with enough energy to break the bonds that have to break. Temperature measures the average kinetic energy of those particles, so warming a mixture makes every particle move faster on average. Faster particles collide more often, and a larger share of those collisions carry the activation energy the reaction needs.\n\nBoth effects point the same way, which is why a small rise in temperature changes the rate so much more than a small rise in concentration does. The number of collisions rises roughly with the speed of the particles, but the share that clear the activation barrier rises far faster than that.\n\nA useful rule of thumb for many reactions near room temperature is that the rate doubles for every rise of about ten degrees Celsius. The rule is an approximation, not a law, and it fails far from room temperature or when the reaction has a very small activation energy.',
      },
    { type: 'worked_example', concept: 'c1',
      heading: 'Doubling the rate twice',
      setup: 'A reaction takes 80 seconds to finish at 20 degrees Celsius, and its rate doubles for every 10 degree rise.',
      steps: [
        { text: 'Warm the mixture from 20 to 30 degrees.', reasoning: 'That is one rise of ten degrees, so the rate doubles once and the time halves from 80 seconds to 40 seconds.' },
        { text: 'Warm it again from 30 to 40 degrees.', reasoning: 'That is a second rise of ten degrees, so the rate doubles again and the time halves from 40 seconds to 20 seconds.' },
      ],
      result: 'At 40 degrees the reaction finishes in 20 seconds, four times faster than at 20 degrees, because the doubling happened twice.' },
    { type: 'table', concept: 'c1', title: 'Time to finish as the mixture warms',
      head: ['Temperature', 'Time to finish'],
      rows: [['20 °C', '80 s'], ['30 °C', '40 s'], ['40 °C', '20 s']] },
    { type: 'question', concept: 'c1', stem: 'A reaction takes 60 seconds at 25 degrees and its rate doubles every 10 degrees. Roughly how long does it take at 45 degrees?',
      options: [
        { text: '15 seconds', correct: true },
        { text: '30 seconds', correct: false, remedial: { title: 'That is one doubling', body: 'Thirty seconds is one halving, which is a rise of only 10 degrees. From 25 to 45 degrees the rate doubles twice, so the time halves twice.' } },
        { text: '60 seconds', correct: false, remedial: { title: 'That is no change', body: 'The rate does change with temperature: each rise of 10 degrees doubles it, so the time must fall.' } },
      ],
      explanation: 'From 25 to 45 degrees is two steps of 10 degrees, so the rate doubles twice and the time quarters: 60 to 30 to 15 seconds.' },
    { type: 'question', concept: 'c1', stem: 'Why does a ten degree rise change the rate far more than a small rise in concentration?',
      options: [
        { text: 'It raises both how often particles collide and how many clear the activation barrier', correct: true },
        { text: 'It only raises how often particles collide', correct: false, remedial: { title: 'Collisions are only half of it', body: 'Warmer particles also carry more energy each, so a much larger share of collisions clear the activation barrier, and that share grows faster than the collision count.' } },
        { text: 'It lowers the activation energy of the reaction', correct: false, remedial: { title: 'Temperature does not change the barrier', body: 'The activation energy is a property of the reaction. Temperature changes how many particles have enough energy to clear it, not the height of the barrier.' } },
      ],
      explanation: 'Temperature raises the average kinetic energy, so collisions are more frequent and a much larger share of them carry enough energy to react.' },

  ],
};;

const LESSON_SYSTEM = `You design interactive assignments for teachers. An assignment is ONE shareable lesson that teaches, tests, and diagnoses, and adapts to each student.
Return ONLY a JSON object, no commentary:
{
  "title": string,
  "summary": string (one line addressed to the student, written entirely in the lesson language, starting with that language's natural "By the end you will be able to" lead-in, never mixing languages),
  "concepts": [ {"id":"c1","name":string,"teaching_mode":"visual|dynamic|abstract","visual_reason":string,"reteach":{"title":string,"body":string},"parts":[{"label":string,"note":string}]?} ],   // "parts" only when this concept is a thing with visible parts a student could point at (a cell, an organ, a circuit, a labelled structure): 2 to 6 entries, each label a short noun phrase of one to four words that names something drawn or visible, each note one sentence saying what that part does. Omit "parts" entirely for an idea that is not a structure; a wrong parts list is worse than none.   // 1 or 2 concepts. Use abstract only when a visual genuinely adds nothing; explain why in visual_reason. "reteach" is a DIFFERENT explanation of the concept from the main text (new angle, concrete everyday example), 3-5 sentences, plain text. Shown to students who have not understood it.
  "blocks": [ ordered. Block types:
    {"type":"text","concept":"c1","heading":string,"body":string,"worked_example":{"heading":string,"setup":string,"steps":[string,string],"result":string}}   // One per concept. Body has at least three distinct developed paragraphs with blank lines, at least 85 words total before the example.
    {"type":"graph","id":"g1","concept":"c1","title":string,"caption":string,"xlabel":string,"ylabel":string,"xmin":number,"xmax":number,"ymin":number,"ymax":number,"params":[{"name":"m","label":string,"min":number,"max":number,"step":number,"value":number}],"series":[{"label":string,"expr":string}]}
        // a live plot with sliders. expr uses ONLY x, the param names, numbers, + - * / ^ ( ) and sin cos tan sqrt abs exp ln log pi e. Use "x^2" not "x**2". Max 3 params, max 3 series. Example: {"label":"y = m x + c","expr":"m*x+c"}.
    {"type":"sim","id":"sim1","concept":"c1","title":string,"goal":string,"spec":string,"explore_prompt":string}
        // optional interactive simulation, only for topics with a real moving/physical/visual process. "spec" is a precise description for a programmer: what is drawn, the controls, exact formulas, units, ranges, what to observe.
    {"type":"viz","id":"v1","concept":"c1","kind":"algo|structure|prob|geo|frac|scatter|games","title":string,"caption":string,"data":object}
        // a ready-made interactive visualization. Use kind graph whenever a formula relates quantities (physics, maths, economics, chemistry rates): then also give caption, xlabel, ylabel, xmin, xmax, ymin, ymax, params [{name,label,min,max,step,value}] (max 3) and series [{label,expr}] (max 3) where expr uses ONLY x, the param names, numbers, + - * / ^ ( ) sin cos tan sqrt abs exp ln log pi e, with angles in radians; plot the quantity the student got wrong against the variable that changes it, with sliders for the others. For a straight-line relationship (a demand or supply curve, a cost or revenue line, a linear trend) do not hand-write the expression and the axis limits: declare the line itself, series[].line = {intercept, slope} for y = intercept + slope * x, and leave xmin, xmax and ymin to the code, which ends the curve exactly where the quantity reaches zero. Use a freehand expr only for a curve that is not a straight line. Give the axes the domain the quantity itself has, whatever the subject: a quantity that cannot be negative (a height, a distance, a time, a mass, a volume, a concentration, an amount of money, a probability) gets ymin = 0, and its curve stops at the point where the quantity reaches its floor or its physical end (the ground, the boundary, the moment it stops, the point where it runs out), worked out from this topic's own formula. Set the x domain to that end point with a small margin, and never let the curve run past it or dip below the floor. A quantity that can be negative (a displacement, a velocity, a balance, a gradient) keeps a domain that shows the negative part honestly. A student must never see a curve in a region the quantity cannot reach. Do not use geo or scatter for physics processes. The kind MUST fit the topic: algo and structure ONLY for computer science; prob for chance and statistics; geo for geometry and coordinates; frac for fractions and ratios; scatter for data and correlation; games (match, order, bucket) for biology, chemistry, history, languages, civics, anything that is sorting, sequencing or labelling facts. Never force a kind that does not teach the idea. For step-by-step maths topics (solving equations, worked procedures) do not emit any viz; a text block with the worked steps is the right block, and shipping no viz is better than an off-topic one. data by kind:
        // algo: {"algorithm":"bubble|insertion|selection|merge|quick|binary_search|linear_search","array":[3 to 12 numbers],"target":number (searches only)}
        // structure: {"structure":"stack|queue|bst|heap|list","items":[up to 8 numbers],"prompt":string}
        // prob: {"experiment":"coin|die|two_dice"} or {"outcomes":["Red","Blue"],"probs":[0.3,0.7]} (probs sum to 1)
        // geo: {"points":[{"name":"A","x":1,"y":1},{"name":"B","x":7,"y":1},{"name":"C","x":4,"y":6}],"show":["sides","angles","area","perimeter"],"view":[-1,10,-1,8]} or {"shape":"circle","points":[centre,point on circle]}
        // frac: {"mode":"bar|pie","fractions":[[1,2],[2,4]],"note":"one line stating the lesson point for the starting fractions, e.g. 2/6 + 3/6 = 5/6 for an adding lesson","detail":false} (set detail true only for older students who have met decimals and simplest form)
        // scatter: {"points":[[x,y],...5 to 12],"xlabel":string,"prompt":string}
        // games: {"game":"match","pairs":[[term,meaning],...3 to 5]} or {"game":"order","items":[in correct order, 4 to 6]} or {"game":"bucket","categories":[names],"items":[[item,categoryIndex],...6 to 8]}
    {"type":"table","id":"t1","concept":"c1","title":string,"caption":string,"head":[string,...],"rows":[[string,...],...]}
        // a real table with a header row, drawn as a table for the student. Use it for a truth table (one column per input, then the output column, one row per input combination), a Boolean expression table, a state or transition table, or a side-by-side comparison of terms. 2 to 6 columns, 1 to 20 rows, short cells. Example for AND: {"head":["A","B","A AND B"],"rows":[["0","0","0"],["0","1","0"],["1","0","0"],["1","1","1"]]}.
    ${Q_SHAPE}
  ]
}
Rules:
- Use words a student of the stated class already knows: no terms from a later class (for example no "common factor" or "GCF" for a Class 5 fractions lesson; say "a number that divides both"). When a technical term is the right word for the class, give the plain-words meaning first and then the term, in the same sentence: "a number that divides both, called a common factor".
- A truth table, a Boolean expression table or any grid of values is a table block, never a graph: a graph plots a formula over a range, a table lists rows. Never write AND, OR, NOT or XOR logic as a graph expression, and never put a truth table inside a text paragraph: emit the table block.
- For every concept, teach what the idea means and why it works, how to use it, and a common boundary or mistake. Follow that with a concrete worked example with at least two reasoned steps and an explained result. For a visual concept, include a relevant visual (an appropriate table, graph, or visualization). For a dynamic concept (something that moves, flows or responds to a control), include the sim block: a graph or viz does NOT stand in for it. A lesson about a process with no sim block is incomplete. Only use one custom sim per lesson. Put teaching, example, and visual before the relevant questions. Keep the same depth if you cover fewer concepts. A graph is ONLY for a real numeric relationship with a formula, never a made-up one; use a viz for computer science, probability, geometry, fractions (kind frac ONLY when the lesson itself is about fractions, ratios or parts of a whole; never for physics, motion or other formula topics), statistics or sorting/classifying topics, a graph when the topic is a relationship between quantities; a sim when it is a process.
- 4 to 6 questions in total, spread over the concepts, with a real difficulty spread: at least one difficulty 1 question (one idea, scaffolded, a gentle hint) and at least one difficulty 3 question (multi-step, or a twist on the same idea), and the rest at difficulty 2. Every concept that carries a question carries at least one question that is not difficulty 2. Set "difficulty" on every question to 1, 2 or 3; a lesson where every question is difficulty 2 is wrong, because the adaptive path has no gradient to move along. The extra questions must not thin out the teaching: every concept's teaching text block MUST carry a worked_example object with a heading, a concrete setup, two or more reasoned steps and a result that says what it means, and a concept whose questions have no worked_example block above them is invalid. Each question has 4 options with exactly one correct and three that are FALSE, not merely incomplete: a wrong option must be wrong on its own terms, so two options can never both be true. If the honest answer is a set of cases, make the question ask for the set (or for the one case that is not in it) and give exactly one option that states it fully. For every WRONG option, "misconception" names the specific wrong idea (short phrase) and "remedial" is a 2-4 sentence targeted mini-lesson with a concrete example. For the correct option set misconception to "" and remedial to null.
- "hint" nudges without giving the answer, shown after hint_after_seconds (30-90).
- Match grade level, board/curriculum, language. Write every student-facing word (title, summary, explanations, questions, options, hints, remedial text) in the stated language, in its own script; keep only JSON keys and formula symbols as they are. Be factually exact; use correct formulas and units.
- Every "misconception" phrase is read by the teacher, never the student: write it in English even when the lesson itself is in another language.
- Questions test understanding, not recall of wording.
- Write real equations and symbols in LaTeX between \\\\( and \\\\) so they render as maths, for example \\\\(v = u + at\\\\) or \\\\(\\\\frac{a}{b}\\\\). Use it only for formulas, never for money or ordinary words, and keep plain text outside the delimiters. Inside JSON every backslash is doubled.
- A concept that is a structure with visible parts - a cell, an organ, a circuit, a labelled diagram, the parts of a flower - carries "parts": 2 to 6 entries of {label, note}. Each label is a short noun phrase of one to four words naming something a student could point at in a picture; each note is one sentence saying what that part does. A concept that is not a structure carries no parts at all: an invented parts list is worse than none, because it becomes a picture.
- If the teacher supplied their own assignment text, build the lesson around exactly those questions and topics: keep their questions (rewritten as multiple choice where needed) and do not drop any.\n- Here is one complete lesson that passes every structural check this app applies: at most two concepts, each classified, each with three explanatory paragraphs, a visual before its questions, a worked example with a heading, a setup, at least two reasoned steps and a result, a reteach, and questions after the teaching. Copy its structure exactly and write your own subject and content.\n- Every concept is a set of blocks, and each block has a type. A concept needs a \"text\" block with the teaching paragraphs, a visual block (\"table\", \"graph\" or \"viz\") before its questions, a \"worked_example\" block, and its questions. The worked example is its own block with its own fields: heading, setup (the problem statement), steps (an ordered list, each step carrying its text and its reasoning), and result. It is not prose inside the text block, and writing the words \"for example\" in a paragraph does not create one. The reasoning in the steps must agree with the answer the lesson gives later.\n${JSON.stringify(LESSON_SPECIMEN, null, 1)}\n`;

// The first stage writes only the teaching text. It is the same lesson, with the questions and the
// simulation left for their own calls: one giant JSON object made the free lanes spend their whole
// budget on the shape of the answer and truncate the parts a student reads first.
const stripForTextStage = (sys) => {
  let out = String(sys);
  out = out.replace(/^\s*\{"type":"question".*$/m, '');                     // the question shape line
  out = out.replace(/^\s*\{"type":"sim".*$/m, '');                          // the sim shape line and its note
  out = out.replace(/- 4 to 6 questions in total[\s\S]*?- "hint" nudges[^\n]*\n/, ''); // question-count rules
  out = out.replace(/For a dynamic concept[^\n]*?Only use one custom sim per lesson\./, 'Write no sim block in this step: the simulation is built in a later step from this text.');
  out += '\n\nA table block holds at most 6 columns and at most 20 rows, so a truth table gets at most 3 inputs (3 input columns plus one output column); for anything wider, teach it with a small table of the key rows and put the rest in the text. If the table you want does not fit, use a labelled diagram described in the text or a graph instead of an over-wide table, because an over-wide table is dropped and the concept is then left with no visual at all.\n\nEvery teaching text block MUST carry worked_example as an object with these exact keys: heading (2+ words), setup (a concrete situation, 10+ words), steps (an array of 2 or more strings, each 7+ words of reasoning), result (8+ words saying what it means). A worked_example written as a single string is invalid.\n\nA concept that is a structure with visible parts carries a parts array: 2 to 6 entries of {label, note}, label a short noun phrase of one to four words, note one sentence on what that part does; a concept that is not a structure carries none. THIS STEP: return only the lesson text - title, summary, concepts with their reteach, and the teaching blocks (text with worked examples, tables, graphs, viz). Write no question blocks and no sim block; both are written in later steps from this text.';
  return out;
};
export const LESSON_TEXT_SYSTEM = stripForTextStage(LESSON_SYSTEM);
// A prompt change must not silently leave the question or sim instructions in the text stage: if it
// does, the free lane spends its budget on blocks this stage is meant to leave out.
if (/\{"type":"question"/.test(LESSON_TEXT_SYSTEM) || /\{"type":"sim"/.test(LESSON_TEXT_SYSTEM)) {
  console.warn('[generate] text-stage prompt still asks for question or sim blocks');
}

const QUESTIONS_SYSTEM = `You write the questions for a lesson whose teaching text is already written. You are given the lesson text and its concepts.
Return ONLY valid JSON: {"blocks":[question,question]} with 4 to 6 questions, ordered by concept.
${Q_SHAPE}
Rules:
- Every question is answerable from the teaching text you are given, and tests understanding rather than recall of wording.
- Spread the questions over the concepts. At least one difficulty 1 question (one idea, scaffolded) and at least one difficulty 3 question (multi-step or a twist); the rest difficulty 2. Set "difficulty" on every question. A lesson where every question is difficulty 2 is wrong.
- Every question has 4 options with exactly one correct and three that are FALSE, not merely incomplete: a wrong option must be wrong on its own terms, so two options can never both be true.
- For every WRONG option, "misconception" names the specific wrong idea (short phrase, in English even when the lesson is in another language) and "remedial" is a 2-4 sentence targeted mini-lesson with a concrete example. For the correct option set misconception to "" and remedial to null.
- "hint" nudges without giving the answer.
- Write every student-facing word (stems, options, hints, remedial text) in the lesson language, in its own script; keep only JSON keys as they are.
- Write real equations in LaTeX between \\( and \\) as in the lesson text. Inside JSON every backslash is doubled.`;

// Stage two: the questions, from the text that already exists. Its own call, its own budget, its own
// failure: a lesson with no questions yet is still a lesson, and a bad question costs only this stage.
// Two attempts, each capped at 32s, so the budget below covers both with room for the parse and the
// repairs: a questions stage that runs out of clock leaves a lesson with no questions at all, which is
// how the biology build ended on 235.
export const QUESTIONS_ATTEMPT_MS = 32000;
export const QUESTIONS_BUDGET_MS = 2 * QUESTIONS_ATTEMPT_MS + 20000;
async function askBank(user, deadline, concepts, attemptMs = QUESTIONS_ATTEMPT_MS) {
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    const left = deadline - Date.now();
    if (left < 5000) break;
    try {
      const { text, model } = await chat(
        [{ role: 'system', content: QUESTIONS_SYSTEM }, { role: 'user', content: user + (attempt ? `\nYour previous answer was rejected: ${lastErr.message}. Fix that.` : '') }],
        { max_tokens: 6000, temperature: 0.2, models: FAST, pv: PV.bank, deadline: Math.min(deadline, Date.now() + attemptMs) },
      );
      const j = extractJson(text);
      // The free lanes answer in whatever key they like: blocks, bank or questions. A stage that
      // finds none of them throws away a whole call, which is what happened on the router lane.
      const list = Array.isArray(j.blocks) ? j.blocks : Array.isArray(j.bank) ? j.bank : Array.isArray(j.questions) ? j.questions : [];
      const cid = new Set((concepts || []).map((c) => c.id));
      const kept = []; const why = [];
      list.forEach((q, i) => {
        if (!q || typeof q !== 'object') return;
        q.type = 'question';
        q.id = q.id || 'q' + (i + 1);
        if (!cid.has(q.concept)) q.concept = ((concepts || [])[0] || {}).id;
        // A free lane often writes the options as plain strings. That is the model's own answer in a
        // different shape, not a wrong answer: the correct one is whichever it marked, so it is
        // carried over rather than thrown away.
        if (Array.isArray(q.options) && q.options.length && q.options.every((o) => typeof o === 'string')) {
          const at = Number.isInteger(q.answer) ? q.answer : Number.isInteger(q.correct) ? q.correct : -1;
          if (at >= 0 && at < q.options.length) {
            q.options = q.options.map((t, k) => (k === at ? { text: t, correct: true, misconception: '', remedial: null } : { text: t, correct: false, misconception: q.misconceptions && q.misconceptions[k] ? String(q.misconceptions[k]) : 'a wrong idea about this step', remedial: { title: 'Try this', body: String((q.remedials && q.remedials[k]) || q.explanation || 'Work through the example again, one step at a time.').slice(0, 400) } }));
          }
        }
        // The same for a remedial: a free lane writes it as a sentence, or as {text}. Both are the
        // model's own teaching text in a different shape, so they are carried into the shape the
        // question validator and the student page use instead of losing the question.
        if (Array.isArray(q.options)) {
          q.options.forEach((o) => {
            if (!o || typeof o !== 'object') return;
            if (typeof o.remedial === 'string' && o.remedial.trim()) o.remedial = { title: 'Try this', body: o.remedial };
            else if (o.remedial && typeof o.remedial === 'object' && !o.remedial.body && (o.remedial.text || o.remedial.body_text)) o.remedial = { title: o.remedial.title || 'Try this', body: String(o.remedial.text || o.remedial.body_text) };
            if (o.misconception && typeof o.misconception === 'object') o.misconception = String(o.misconception.name || o.misconception.text || '').slice(0, 120);
          });
        }
        try { checkQuestion(q); kept.push(q); } catch (e) { why.push(e.message); console.warn('[questions] dropped:', e.message); }
      });
      if (kept.length < 2) throw new Error('only ' + kept.length + ' usable question(s) from ' + String(model || 'a free model') + (list.length ? ' (' + list.length + ' came back; first reason: ' + String(why[0] || 'none').slice(0, 120) + ')' : ' (no question list came back)'));
      return { blocks: kept, model };
    } catch (e) {
      lastErr = e;
      console.warn('[questions] attempt failed:', e.message);
    }
  }
  throw new Error('questions: ' + (lastErr?.message || 'no questions came back'));
}

// The questions for one concept, or for the whole lesson when it is a single concept. A lesson with
// two to four concepts gets one call per concept: the same clock then covers a third of the writing,
// which is the shape that failed on biology when all of it went into one call.
// `ask` is the one place a model is called, so a test can drive this function with its own bank
// instead of a network. The default is the real writer and nothing else changes.
export async function generateQuestionsFor(lesson, { deadline = Date.now() + QUESTIONS_BUDGET_MS, ask = askBank } = {}) {
  const all = lesson.concepts || [];
  const textOf = (cid) => (lesson.blocks || [])
    .filter((b) => b && (b.type === 'text' || b.type === 'table') && (!cid || b.concept === cid))
    .map((b) => '## ' + (b.heading || b.title || '') + '\n' + String(b.body || '')).join('\n\n').slice(0, 5000);
  const userFor = (cs) => `Lesson: ${lesson.title}\nLanguage: ${lessonLanguage(lesson)}\nLevel: ${lesson.level || ''}\nConcepts:\n${cs.map((c) => `- ${c.id}: ${c.name}`).join('\n')}\n\nThe lesson text:\n${cs.map((c) => textOf(c.id)).join('\n\n')}\n\nWrite the questions for ${cs.length > 1 ? 'these concepts' : 'this lesson'}.`;
  if (all.length < 2) return ask(userFor(all), deadline, all);
  const got = await Promise.all(all.map((c) => ask(userFor([c]), deadline, [c], Math.round(QUESTIONS_ATTEMPT_MS * 0.62)).then((r) => ({ c, r }), (err) => ({ c, err }))));
  const blocks = []; let model = ''; const errs = [];
  for (const g of got) {
    if (g.err) { errs.push(String(g.err.message || g.err)); console.warn('[questions] concept', g.c.id, 'produced nothing:', g.err.message); continue; }
    model = g.r.model || model;
    g.r.blocks.forEach((q, i) => { q.id = `${g.c.id}-q${i + 1}`; q.concept = g.c.id; blocks.push(q); });
  }
  // One concept failing does not cost the lesson its questions. Two usable questions is still the
  // floor, the same floor the single call has.
  if (blocks.length < 2) throw new Error('questions: ' + (errs[0] || 'no questions came back'));
  return { blocks, model };
}



const BANK_SYSTEM = `You write extra practice questions for an adaptive assignment. Return ONLY valid JSON: {"bank":[question,question]} with exactly 2 questions of this shape (difficulty is the number 1 or 3):
${Q_SHAPE}
Question 1 has "difficulty":1 (easier, scaffolded, one idea, a gentle hint). Question 2 has "difficulty":3 (harder, multi-step or a twist). The two questions must not be the same question at two difficulties: change the setup, the numbers and the form of what is asked, so a student who answered the lesson's questions has something genuinely new to do. Do not repeat or rephrase the existing questions. 4 options, exactly one correct and three false on their own terms (never merely incomplete, never two true options); every wrong option has "misconception" and a 2-4 sentence "remedial" object with "title" and "body" and a concrete example. The correct option has "misconception":"" and "remedial":null. Write the stem, options, hints and remedial text in the language named in the request, in its own script, and match its level and board. Be factually exact. Every "misconception" phrase is teacher-facing and always in English. Double quotes only, no comments.`;

const SCRIPTS = [[/[\u0900-\u097F]/, 'Hindi'], [/[\u0980-\u09FF]/, 'Bengali'], [/[\u0A00-\u0A7F]/, 'Punjabi'], [/[\u0A80-\u0AFF]/, 'Gujarati'], [/[\u0B80-\u0BFF]/, 'Tamil'], [/[\u0C00-\u0C7F]/, 'Telugu'], [/[\u0C80-\u0CFF]/, 'Kannada'], [/[\u0D00-\u0D7F]/, 'Malayalam'], [/[\u0600-\u06FF]/, 'Urdu']];
export function pickLanguage(language, ...texts) {
  const l = String(language || '').trim();
  if (l && !/^english$/i.test(l)) return l;
  const t = texts.join(' ');
  for (const [re, name] of SCRIPTS) if (re.test(t)) return name;
  return l || 'English';
}
// The reteach card is what a student who missed an item actually gets. It used to be written with no
// idea what the harder item of the same concept asks, so it could explain the idea without ever
// mentioning the step the hard item turns on. Measure the card's own two sentences against the moves
// the hardest item of that concept requires, and rewrite only the concepts that fall short. A
// rewrite is kept only when it covers more of those moves than the text it replaces.
async function reteachTopUp(lesson, { deadline } = {}) {
  const short = gaps(lesson).filter((g) => g.missing.length && g.score < 1);
  if (!short.length) return;
  console.log('[generate] reteach: card short on moves for', short.map((g) => g.concept).join(', '), '- rewriting');
  for (const g of short) {
    if (deadline && deadline - Date.now() < 12000) { console.warn('[generate] reteach: out of time for', g.concept); return; }
    const c = lesson.concepts.find((x) => x.id === g.concept);
    const hard = lesson.blocks.find((b) => b.type === 'question' && (b.id || b.bid) === g.item);
    const user = `Lesson: ${lesson.title}\nLanguage: ${lesson.language || 'English'}\nConcept: ${c.name}\n`
      + `The card students see after missing an item is the first two sentences of this explanation:\n${String(c.reteach.body || '')}\n\n`
      + 'The hardest question on this concept needs these steps, and the card does not teach them:\n'
      + g.missing.map((m) => '- ' + m).join('\n')
      + `\n\nThat question: ${String((hard && hard.stem) || '').slice(0, 300)}\n`
      + `Rewrite the explanation in ${lesson.language || 'English'} as 3-5 sentences, plain text, a different angle from the lesson's main text. Its FIRST TWO sentences must already name and teach the steps listed above, because those two are all the card shows. Do not state the answer to that question. Return ONLY valid JSON: {"body": string}`;
    let lastErr;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const { text } = await chat([
          { role: 'system', content: 'You rewrite one explanation so that it teaches the specific steps a harder question needs. Return only valid JSON.' },
          { role: 'user', content: user + (attempt ? `\nYour previous answer was rejected: ${lastErr.message}.` : '') },
        ], { max_tokens: 700, temperature: 0.2, models: FAST, pv: PV.lesson });
        const body = String((extractJson(text) || {}).body || '').trim();
        if (body.length < 40) throw new Error('rewrite too short');
        if (!better(lesson, g.concept, body)) throw new Error('rewrite covers no more moves than the current card');
        c.reteach = { ...c.reteach, body };
        const after = gaps(lesson).find((x) => x.concept === g.concept);
        console.log('[generate] reteach: rewrote', g.concept, 'card', g.present + '/' + g.required, '->', (after ? after.present : '?') + '/' + g.required);
        break;
      } catch (e) { lastErr = e; console.warn('[generate] reteach', g.concept, 'attempt failed:', e.message); }
    }
  }
}

// The sim stage builds from a block on the lesson, so a lesson whose text describes a process but
// came back without a sim block gets one made here from what the lesson actually says. That keeps the
// lesson (the expensive call) and lets the sim be built from it, instead of throwing the lesson away.
export function simBlockFor(lesson) {
  const cs = Array.isArray(lesson.concepts) ? lesson.concepts.filter(Boolean) : [];
  const c = cs.find((x) => x && x.reteach && x.reteach.body) || cs[0];
  if (!c) return null;
  const body = String((c.reteach && c.reteach.body) || '').replace(/\s+/g, ' ').slice(0, 700);
  const name = String(c.name || lesson.title || 'this process');
  // A concept with states and actions needs buttons and a state line, not sliders: asked for "a
  // control for each quantity", the free lanes wrote a slider sim for a locking topic and the check
  // failed it for changing nothing visible.
  const statish = STATE_SIGNAL.test([lesson.title, lesson.summary, c.name, body].filter(Boolean).join(' '));
  // The concept decides the shape, not the prose. Every reteach paragraph a student reads says "step"
  // or "state" somewhere, so a state-machine brief was written for an equilibrium concept and the
  // build shipped a click-through where a crossing belonged. An axis relation wins over a sequence
  // word, and its brief asks for the picture the meet renderer draws.
  const axisRelation = MEET_SIGNAL.test([c.name, lesson.title, lesson.summary].filter(Boolean).join(' '));
  if (axisRelation) {
    return {
      type: 'sim', id: 'sim1', concept: c.id,
      title: name.slice(0, 80),
      goal: 'Let the student move one side of the market and watch where the two curves meet.',
      spec: 'Two curves on a price-against-quantity picture for ' + name + ', from this part of the lesson: ' + body
        + ' Demand falls as quantity rises and supply rises with it, and the crossing is the equilibrium. Give the student one slider that shifts one of the curves, and label both curves, the crossing, the equilibrium price and the equilibrium quantity.',
      explore_prompt: 'Move the slider and describe how the crossing and the equilibrium price change.',
    };
  }
  if (statish) {
    return {
      type: 'sim', id: 'sim1', concept: c.id,
      title: name.slice(0, 80),
      goal: 'Let the student perform the actions in order and watch the state change at each step.',
      spec: 'A step-by-step state machine for ' + name + ', drawn from this part of the lesson: ' + body
        + ' Draw the current state as labelled boxes or a short timeline. Give the student BUTTONS, one per action the process allows (for example request, grant, release, retry), and NO sliders. Keep a single line of text that names the current state and the owner of each resource, and update that line every time a button is pressed. Pressing a button that the process would refuse must show the refusal in that same line.',
      explore_prompt: 'Press the buttons in different orders and describe what the state line shows and why.',
    };
  }
  return {
    type: 'sim', id: 'sim1', concept: c.id,
    title: name.slice(0, 80),
    goal: 'Let the student change one thing at a time and watch how ' + name + ' responds.',
    spec: 'A labelled diagram of ' + name + ', drawn from this part of the lesson: ' + body + ' Give the student one control for each quantity it names, and redraw the diagram as the control moves.',
    explore_prompt: 'Move the controls and describe what changes and why.',
  };
}

// Stage one of a build: the teaching text, and nothing else. The questions and the simulation have
// their own calls and their own budgets, so a free lane that runs short cannot take the text with it.
// Three full attempts, not two and a half. The per-attempt cap is 40s, and the budget below is that cap
// times three plus room for the worked-example reader: a build that dies on "time budget expired" ends
// with no reason a teacher can act on, and the biology topic did exactly that on its third attempt.
export const LESSON_ATTEMPT_MS = 40000;
// Each attempt is the 40s call AND the worked-example reader that follows it, which is capped at 18s.
// The first version of this budget counted only the call, so the third attempt started with no room for
// its reader and the build died on "time budget expired" with the lesson already written.
export const LESSON_READER_MS = 18000;
export const LESSON_TEXT_BUDGET_MS = 3 * (LESSON_ATTEMPT_MS + LESSON_READER_MS) + 20000;

// ---- One concept per call -----------------------------------------------------------------------
// A single call had to produce every concept, each with prose, a visual, a worked example with
// reasoned steps and a reteach, and one miss anywhere threw the whole lesson away. That is a size
// problem, not a wording problem. The build now plans the concepts in one small call, then asks for
// one concept's blocks at a time and runs the same validator on that one concept, so a miss costs a
// concept and a retry instead of the build.
const OUTLINE_SYSTEM = `You plan one school lesson. Return ONLY JSON, no prose:
{"title":string,"summary":one sentence,"concepts":[{"id":"c1","name":string,"teaching_mode":"visual"|"dynamic"|"abstract","visual_reason":string,"reteach":{"title":string,"body":string},"parts":[{"label":string,"note":string}]?}]}
Rules: plan between two and four concepts, one for each distinct idea in the topic - a title that names two or more things gets one concept for each of them, and only a topic that is genuinely one idea may be planned as a single concept; each id is c1, c2 and so on in order; teaching_mode is "visual" when a labelled table or diagram helps, "dynamic" when something changes and a graph or interaction shows it, and "abstract" only when a visual would not teach it, in which case visual_reason explains why in at least eight words; reteach is a second explanation for a student who missed it, in plain words.`;

const CONCEPT_SYSTEM = `You write ONE concept of a school lesson as typed blocks. Return ONLY JSON, no prose:
{"blocks":[
 {"type":"text","heading":string,"body":string},
 {"type":"table","title":string,"head":[string,string],"rows":[[string,string]]},
 {"type":"worked_example","heading":string,"setup":string,"steps":[{"text":string,"reasoning":string}],"result":string}
]}
Rules: the "text" block teaches the idea in at least three paragraphs, each at least eighteen words, separated by a blank line. The visual block comes before the worked example: a "table" with at least two columns and one row of real numbers or terms from this concept. The "worked_example" block is its own block with its own fields: a heading, the problem statement in setup, at least two steps each carrying its own reasoning, and a result that says what it means. Do not write the worked example inside the text paragraph, and do not write questions: they are written in a separate call.`;

const conceptUser = (meta, c) => `Lesson: ${meta.title}\nSummary: ${meta.summary}\nLanguage: ${meta.language}\nStudent level: ${meta.level}\nConcept ${c.id}: ${c.name}\nTeaching mode: ${c.teaching_mode}\nThe second explanation already written for this concept: ${c.reteach.title}. ${c.reteach.body}\nWrite this one concept's blocks now.`;

async function generateConceptBlocks(meta, concept, { deadline, onRetry }) {
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (deadline - Date.now() < 8000) break;
    let answeredBy = '';
    try {
      const { text, model } = await chat(
        [{ role: 'system', content: CONCEPT_SYSTEM }, { role: 'user', content: conceptUser(meta, concept) + (attempt ? `\nYour previous answer was rejected: ${lastErr.message}. Fix exactly that and return the blocks again.` + (/bad JSON|Unexpected|Expected .* in JSON/i.test(String(lastErr.message)) ? ' The answer must be one complete JSON object: if it was cut off, keep every paragraph and step shorter rather than dropping a block.' : '') : '') }],
        // 3000 cut answers off mid-JSON: "Expected double-quoted property name in JSON at position
        // 3845" is a response that ran out of room, not a model that cannot write JSON, and it cost
        // the whole concept on a topic that had already written three good blocks.
        { max_tokens: 4200, temperature: 0.2, models: FAST, pv: PV.lesson, deadline: Math.min(deadline, Date.now() + LESSON_ATTEMPT_MS) },
      );
      answeredBy = model;
      const j = extractJson(text);
      const raw = Array.isArray(j.blocks) ? j.blocks : [];
      if (!raw.length) throw new Error(`${concept.id}: the answer carried no blocks`);
      const mini = { title: meta.title, summary: meta.summary, concepts: [concept], blocks: raw.map((b) => ({ ...b, concept: concept.id })) };
      const v = validateLesson(JSON.parse(JSON.stringify(mini)), { depth: true, allowNoQuestions: true });
      checkLessonDepth(v, { maxConcepts: 1, stagedText: true });
      return { blocks: v.blocks, model };
    } catch (e) {
      lastErr = e;
      if (answeredBy) strike(answeredBy);
      console.warn('[generate] concept', concept.id, 'attempt failed:', String(e.message).slice(0, 200));
      try { if (onRetry && attempt < 1) onRetry(attempt + 2, 2, e.message); } catch {}
    }
  }
  throw new Error(String((lastErr && lastErr.message) || 'no answer').slice(0, 220));
}

async function generateLessonSplit({ topic, level, board, language, notes, source, deadline, onRetry, onConcept }) {
  const base = `Topic: ${topic || '(derive from the teacher text)'}\nStudent level: ${level}\nBoard/curriculum: ${board || 'not specified'}\nLanguage: ${language}\nTeacher notes: ${notes || 'none'}` + (source ? `\n\nTeacher's own assignment text (build from this):\n${source.slice(0, 6000)}` : '');
  const { text, model } = await chat(
    [{ role: 'system', content: OUTLINE_SYSTEM }, { role: 'user', content: base + '\nPlan the concepts this topic actually holds: between 2 and 4, one per distinct idea, and one for each thing the title names. Cap at 4.' }],
    { max_tokens: 1200, temperature: 0.2, models: FAST, pv: PV.lesson, deadline: Math.min(deadline, Date.now() + 30000) },
  );
  const plan = extractJson(text);
  const concepts = (Array.isArray(plan.concepts) ? plan.concepts : []).slice(0, 4).map((c, i) => ({
    id: c.id || 'c' + (i + 1),
    name: String(c.name || '').trim(),
    teaching_mode: ['visual', 'dynamic', 'abstract'].includes(c.teaching_mode) ? c.teaching_mode : 'visual',
    visual_reason: String(c.visual_reason || ''),
    reteach: { title: String((c.reteach && c.reteach.title) || 'A second way to see it'), body: String((c.reteach && c.reteach.body) || '') },
  })).filter((c) => c.name);
  if (!concepts.length) throw new Error('the plan carried no concepts');
  const meta = { title: String(plan.title || topic || 'Lesson'), summary: String(plan.summary || ''), language, level };
  const blocks = [];
  const models = [model];
  // The concepts do not depend on each other, so they are written at the same time: the student's
  // first page then costs one concept's wait instead of the whole lesson's. They are still published
  // in plan order, so page two never appears above page one.
  const pending = concepts.map((c) => generateConceptBlocks(meta, c, { deadline, onRetry }).then((r) => ({ r }), (err) => ({ err })));
  for (let i = 0; i < concepts.length; i++) {
    const c = concepts[i];
    const got = await pending[i];
    if (got.err) throw got.err;
    const r = got.r;
    blocks.push(...r.blocks);
    models.push(r.model);
    // Each concept is already validated on its own, to the same standard as the whole lesson, so a
    // finished concept is publishable the moment it exists. Nobody waits for the last page.
    if (onConcept) {
      try {
        onConcept({ title: meta.title, summary: meta.summary, concepts, blocks: blocks.slice(), partial: concepts.length > 1 && concepts.indexOf(c) < concepts.length - 1 }, c);
      } catch (e) { console.warn('[generate] publish of concept', c.id, 'failed:', e.message); }
    }
  }
  return { title: meta.title, summary: meta.summary, concepts, blocks, model: models.filter(Boolean).slice(-1)[0] || model };
}

export async function generateLessonText({ topic, level, board = '', language = 'English', notes = '', source = '', deadline = Date.now() + LESSON_TEXT_BUDGET_MS, onRetry = null, onConcept = null }) {
  clearStrikes();
  const refused = allowanceRefusal();
  if (refused) throw new Error(refused);
  language = pickLanguage(language, topic, level, notes, source.slice(0, 500));
  const user = `Topic: ${topic || '(derive from the teacher text)'}\nStudent level: ${level}\nBoard/curriculum: ${board || 'not specified'}\nLanguage: ${language}\nTeacher notes: ${notes || 'none'}` + (source ? `\n\nTeacher's own assignment text (build from this):\n${source.slice(0, 6000)}` : '');
  // The split path first: plan, then one concept per call. The single call below stays as the fallback
  // for a lane that cannot plan, because a template must never be the only road.
  const opts = { onConcept };
  if (process.env.IA_SPLIT !== '0') {
    try {
      const built = await generateLessonSplit({ topic, level, board, language, notes, source, deadline, onRetry, onConcept: opts.onConcept });
      const lesson = await repairCheckedBlocks(await ensureConceptParts(validateLesson(normalizeLesson(built), { depth: true, allowNoQuestions: true })));
      checkLessonDepth(lesson, { maxConcepts: 4, stagedText: true });
      for (const b of lesson.blocks.filter((x) => x.type === 'worked_example')) {
        const host = lesson.blocks.find((x) => x.type === 'text' && x.concept === b.concept);
        if (host && !host.worked_example) host.worked_example = { heading: b.heading || b.title || '', setup: b.setup || b.problem || '', steps: (b.steps || []).map((st) => (st && typeof st === 'object' ? [st.text, st.reasoning].filter(Boolean).join(' ') : String(st))), result: b.result || '' };
      }
      lesson.workedExampleReader = await checkWorkedExamples(lesson, lesson.model || '', { deadline: Math.min(deadline, Date.now() + LESSON_READER_MS) });
      putWorkedExamplesOnPage(lesson);
      normalizeLesson(lesson);
      dropDuplicateSections(lesson);
      lesson.model = lesson.model || ''; lesson.level = level; lesson.language = language; lesson.board = board; lesson.pv = { ...PV }; lesson.schema_v = 1;
      ensureSimBlocks(lesson);
      return lesson;
    } catch (e) {
      console.warn('[generate] split path failed, trying one call:', String(e.message).slice(0, 200));
    }
  }
  let lastErr; const reasons = [];
  for (let attempt = 0; attempt < 3; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining < 8000) break;
    const maxConcepts = !source && (attempt === 2 || remaining < 40000) ? 1 : 2;
    let answeredBy = '';
    try {
      const { text, model } = await chat(
        [{ role: 'system', content: LESSON_TEXT_SYSTEM }, { role: 'user', content: user + `\nTeach at most ${maxConcepts} concept(s); retain full depth.` + (attempt ? `\nYour previous answer was rejected: ${lastErr.message}. Fix that. Return strictly valid JSON.` : '') }],
        { max_tokens: 9000, temperature: 0.2, models: FAST, pv: PV.lesson, deadline: Math.min(deadline, Date.now() + LESSON_ATTEMPT_MS) },
      );
      answeredBy = model;
      const lesson = await repairCheckedBlocks(validateLesson(normalizeLesson(extractJson(text)), { depth: true, allowNoQuestions: true }));
      checkLessonDepth(lesson, { maxConcepts, stagedText: true });
      for (const b of lesson.blocks.filter((x) => x.type === 'worked_example')) {
        const host = lesson.blocks.find((x) => x.type === 'text' && x.concept === b.concept);
        if (host && !host.worked_example) host.worked_example = { heading: b.heading || b.title || '', setup: b.setup || b.problem || '', steps: (b.steps || []).map((st) => (st && typeof st === 'object' ? [st.text, st.reasoning].filter(Boolean).join(' ') : String(st))), result: b.result || '' };
      }
      lesson.workedExampleReader = await checkWorkedExamples(lesson, model, { deadline: Math.min(deadline, Date.now() + LESSON_READER_MS) });
      putWorkedExamplesOnPage(lesson);
      normalizeLesson(lesson);
      dropDuplicateSections(lesson);
      lesson.model = model; lesson.level = level; lesson.language = language; lesson.board = board; lesson.pv = { ...PV }; lesson.schema_v = 1;
      ensureSimBlocks(lesson);
      return lesson;
    } catch (e) {
      lastErr = e;
      const why = String((e && e.message) || '').slice(0, 200);
      if (why && !/time budget expired/i.test(why)) reasons.push(why);
      if (answeredBy && !/time budget expired/i.test(why)) strike(answeredBy);
      console.warn('[generate] lesson text attempt failed:', why);
      // Say it on the page while there is still an attempt left, so a retry is visible progress and
      // not a silent second of nothing. The words are the caller's, because it owns the page.
      try { if (onRetry && attempt < 2 && !/time budget expired/i.test(why)) onRetry(attempt + 2, 3, why); } catch {}
    }
  }
  throw new Error('lesson text failed: ' + ([...new Set(reasons)].join(' | ') || lastErr?.message || 'time budget expired'));
}

export async function generateLesson({ topic, level, board = '', language = 'English', notes = '', source = '', deadline = Date.now() + 110000 }) {
  // A strike means "this model gave a bad answer in this run". The run is one lesson, not one
  // server boot: without this reset, a boot that sees a few bad answers ends up with every model
  // struck and cannot generate again until a redeploy. That is exactly what the live server did
  // (all models struck, then the unconfigured providers reported "gemini key missing").
  clearStrikes();
  language = pickLanguage(language, topic, level, notes, source.slice(0, 500));
  const user = `Topic: ${topic || '(derive from the teacher text)'}\nStudent level: ${level}\nBoard/curriculum: ${board || 'not specified'}\nLanguage: ${language}\nTeacher notes: ${notes || 'none'}` + (source ? `\n\nTeacher's own assignment text (build from this):\n${source.slice(0, 6000)}` : '');
  let lastErr; const reasons = [];
  // Nothing to call: say so now rather than spending the build's deadline walking every lane.
  const refused = allowanceRefusal();
  if (refused) throw new Error(refused);
  for (let attempt = 0; attempt < 3; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining < 8000) break;
    const maxConcepts = !source && (attempt === 2 || remaining < 45000) ? 1 : 2;
    let answeredBy = '';
    try {
      const { text, model } = await chat(
        [{ role: 'system', content: LESSON_SYSTEM }, { role: 'user', content: user + `\nTeach at most ${maxConcepts} concept(s); retain full depth.` + (attempt ? `\nYour previous answer was rejected: ${lastErr.message}. Fix that. Every wrong option MUST have a remedial object with title and body. Return strictly valid JSON.` : '') }],
        { max_tokens: 12000, temperature: 0.2, models: FAST, pv: PV.lesson, deadline: Math.min(deadline, Date.now() + (attempt === 2 ? remaining : 35000)) },
      );
      answeredBy = model;
      const lesson = await repairCheckedBlocks(validateLesson(normalizeLesson(extractJson(text)), { depth: true }));
      checkLessonDepth(lesson, { maxConcepts });
      // A lesson that came back is kept. A missing sim block never rejects it and never buys another
      // lesson call: the sim is built from the finished lesson in its own stage, and if that stage
      // fails the lesson still ships with a plain note saying this topic has no simulation yet.
      if (needsSim(lesson) && !(lesson.blocks || []).some((b) => b && b.type === 'sim')) {
        const simb = simBlockFor(lesson);
        if (simb) { lesson.blocks.push(simb); console.warn('[generate] added a sim block from the lesson for:', String(lesson.title || '').slice(0, 60)); }
        else { lesson.noSimNote = 'No simulation for this topic yet.'; console.warn('[generate] process topic with no sim block, shipped without one:', String(lesson.title || '').slice(0, 80)); }
      }
      lesson.workedExampleReader = await checkWorkedExamples(lesson, model, { deadline: Math.min(deadline, Date.now() + 22000) });
      putWorkedExamplesOnPage(lesson);
      await reteachTopUp(lesson, { deadline });
      normalizeLesson(lesson);
      for (const q of lesson.blocks.filter((b) => b.type === 'question' && b.keycheckNote).slice(0, 2)) await repairQuestion(lesson, q);
      lesson.model = model; lesson.level = level; lesson.language = language; lesson.board = board; lesson.pv = { ...PV }; lesson.schema_v = 1;
      return lesson;
    } catch (e) {
      lastErr = e;
      const why = String((e && e.message) || '').slice(0, 200);
      // Every rejection is kept, so the page can say what happened twice instead of only the last.
      if (why && !/time budget expired/i.test(why)) reasons.push(why);
      // A bad answer costs that model the rest of the run, so the retry spends a different provider
      // instead of buying the same mistake twice. A time-budget stop is not the model's fault.
      if (answeredBy && !/time budget expired/i.test(why)) strike(answeredBy);
      console.warn('[generate] lesson attempt failed:', why);
    }
  }
  throw new Error('lesson generation failed: ' + ([...new Set(reasons)].join(' | ') || lastErr?.message || 'lesson generation time budget expired'));
}

async function bankFor(lesson, c, offset) {
  const existing = lesson.blocks.filter((b) => b.type === 'question' && b.concept === c.id).map((q) => `- ${q.stem}`).join('\n');
  const user = `Lesson: ${lesson.title}\nLevel: ${lesson.level}\nBoard: ${lesson.board || 'not specified'}\nLanguage: ${lesson.language || 'English'}\nConcept id: ${c.id}\nConcept: ${c.name}\nExisting questions on this concept (do not repeat):\n${existing}`;
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const { text } = await chat([{ role: 'system', content: BANK_SYSTEM }, { role: 'user', content: user + (attempt ? `\nRejected before: ${lastErr.message}. Return strictly valid JSON.` : '') }], { max_tokens: 4000, temperature: 0.2, models: FAST, cacheable: true, pv: PV.bank });
      const out = [];
      (extractJson(text).bank || []).forEach((q, i) => { try { q.id = 'b' + (offset + i + 1); q.type = 'question'; q.concept = c.id; normalizeQuestion(q); checkQuestion(q); out.push(q); } catch (e) { console.warn('[bank] dropped', e.message); } });
      if (!out.length) throw new Error('no usable questions');
      return out;
    } catch (e) { lastErr = e; console.warn('[generate] bank', c.id, 'attempt failed:', e.message); }
  }
  return [];
}

// One bank call for the whole lesson instead of one call per concept. A two-concept lesson used to
// cost two bank calls before the dedupe pass; the same questions arrive in one call here, which is
// the cheapest saving available on a free tier. If the batched answer is missing a concept or comes
// back unusable, the per-concept path below still runs, so this can only ever save calls.
const BANK_ALL_SYSTEM_NEW = `You write extra practice questions for an adaptive assignment. Return ONLY valid JSON: {"bank":[question,...]} with exactly 4 questions for EVERY concept in the request: two with "difficulty":1 (easier, scaffolded, one idea, a gentle hint) and two with "difficulty":3 (harder, multi-step or a twist), and set "concept" to that concept's own id. Four, not two: a concept with only two has no slack, and the duplicate check will empty it. Question shape:
${Q_SHAPE}
Each concept comes with the misconceptions this lesson already exposes, taken from its own wrong options. Aim each question at one of those misconceptions, and make the option that the misconception predicts a WRONG option, so a student holding that idea gets it wrong and the remedial speaks to that idea. Write TRANSFER items: the teaching text below is the scenario and the examples the lesson already uses, so every practice question must use a different scenario, different objects and different numbers, where the student has to apply the idea rather than recognise the lesson's own example. Do not repeat or rephrase the existing questions listed for a concept, and do not offer the same question at another difficulty. Change the FORM as well as the numbers: if the lesson asks for a value, ask the student to spot the error in a worked line, or to predict an output, or to work backwards from a stated result, or to choose which of two representations is right. A student who answered every lesson question must have something genuinely new to do. Both questions must be answerable from the concept as the lesson teaches it. 4 options, exactly one correct and three false on their own terms (never merely incomplete, never two true options); every wrong option has "misconception" and a 2-4 sentence "remedial" object with "title" and "body" and a concrete example. The correct option has "misconception":"" and "remedial":null. Write the stem, options, hints and remedial text in the language named in the request, in its own script, and match its level and board. Be factually exact. Every "misconception" phrase is teacher-facing and always in English. Double quotes only, no comments.`;
// The wording before the change, kept only so the two can be measured on the same lesson.
const BANK_ALL_SYSTEM_OLD = BANK_ALL_SYSTEM_NEW.replace("Do not repeat or rephrase the existing questions listed for a concept, and do not offer the same question at another difficulty: change the setup, the numbers and the form of what is asked, so a student who answered the lesson's questions has something genuinely new to do.", "Do not repeat or rephrase the existing questions listed for a concept.");
const BANK_ALL_SYSTEM = process.env.IA_BANK_PROMPT === 'old' ? BANK_ALL_SYSTEM_OLD : BANK_ALL_SYSTEM_NEW;

// The per-concept payload the bank prompt needs: the concept's own questions, the misconceptions
// its wrong options name, and the teaching text so the practice item can be a transfer item.
function bankConceptPayload(lesson, c) {
  {
    const own = lesson.blocks.filter((b) => b.type === 'question' && b.concept === c.id);
    const misconceptions = [];
    for (const q of own) for (const o of q.options || []) if (!o.correct && o.misconception) misconceptions.push(String(o.misconception).slice(0, 160));
    // The teaching text goes in too: the bank needs to know what the lesson already uses as its
    // scenario, so the practice item can be a transfer item in a new one rather than the same story
    // with different numbers.
    const teaching = lesson.blocks
      .filter((b) => b.type === 'text' && (!b.concept || b.concept === c.id))
      .map((b) => String(b.body || b.heading || ''))
      .join(' ')
      .slice(0, 700);
    return {
      id: c.id, name: c.name,
      existing: own.map((q) => q.stem),
      misconceptions: [...new Set(misconceptions)].slice(0, 4),
      teaching,
    };
  }
}

async function bankAll(lesson) {
  // The bank is aimed at the ideas students actually get wrong in this lesson, not at "another
  // question on the concept": the wrong options of the lesson's own questions already name the
  // misconceptions, so each practice item targets one of them. An item built against a named
  // misconception is a different item by construction, which is what the duplicate check was
  // telling us it was not.
  const concepts = lesson.concepts.map((c) => bankConceptPayload(lesson, c));
  const user = `Lesson: ${lesson.title}\nLevel: ${lesson.level}\nBoard: ${lesson.board || 'not specified'}\nLanguage: ${lesson.language || 'English'}\nConcepts (2 questions each, one difficulty 1 and one difficulty 3, each aimed at one of that concept's listed misconceptions):\n` + JSON.stringify(concepts);
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { text } = await chat([{ role: 'system', content: BANK_ALL_SYSTEM }, { role: 'user', content: user + (attempt ? `\nRejected before: ${lastErr.message}. Return strictly valid JSON.` : '') }], { max_tokens: 8000, temperature: 0.2, models: FAST, cacheable: true, pv: PV.bank });
      const byConcept = new Map();
      let n = 0;
      (extractJson(text).bank || []).forEach((q) => {
        try {
          if (!lesson.concepts.some((c) => c.id === q.concept)) throw new Error('unknown concept ' + q.concept);
          q.id = 'b' + (++n);
          q.type = 'question';
          normalizeQuestion(q);
          checkQuestion(q);
          if (!byConcept.has(q.concept)) byConcept.set(q.concept, []);
          byConcept.get(q.concept).push(q);
        } catch (e) { console.warn('[bank] dropped', e.message); }
      });
      const missing = lesson.concepts.filter((c) => !(byConcept.get(c.id) || []).length).map((c) => c.id);
      if (missing.length) throw new Error('no usable question for ' + missing.join(', '));
      return [...byConcept.values()].flat();
    } catch (e) { lastErr = e; console.warn('[generate] batched bank attempt failed:', e.message); }
  }
  return null;
}

// The same bank prompt, one concept per call, all in flight together. The single batched call has to
// write every concept's four questions before it can answer at all, so its wall time is the whole
// bank; split, the wall time is the slowest one concept. The content each call is given is exactly
// what the batched call was given for that concept, so the questions are aimed the same way. If any
// concept comes back with nothing usable the batched call still runs for the lesson, so this can
// only ever cost the same questions, never fewer.
const BANK_ONE_SYSTEM = BANK_ALL_SYSTEM_NEW
  .replace("with exactly 4 questions for EVERY concept in the request: two with", "with exactly 4 questions for the ONE concept in the request: two with")
  .replace("Each concept comes with the misconceptions this lesson already exposes", "The concept comes with the misconceptions this lesson already exposes")
  .replace("Do not repeat or rephrase the existing questions listed for a concept", "Do not repeat or rephrase the existing questions listed for the concept");

async function bankOne(lesson, c, n) {
  const payload = bankConceptPayload(lesson, c);
  const user = `Lesson: ${lesson.title}\nLevel: ${lesson.level}\nBoard: ${lesson.board || 'not specified'}\nLanguage: ${lesson.language || 'English'}\nConcept (4 questions, two difficulty 1 and two difficulty 3, each aimed at one of the misconceptions listed):\n` + JSON.stringify(payload);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { text } = await chat([{ role: 'system', content: BANK_ONE_SYSTEM }, { role: 'user', content: user + (attempt ? '\nRejected before: return strictly valid JSON.' : '') }], { max_tokens: 4000, temperature: 0.2, models: FAST, cacheable: true, pv: PV.bank });
      const out = [];
      (extractJson(text).bank || []).forEach((q) => {
        try {
          if (q.concept !== c.id) q.concept = c.id;
          q.id = 'b' + (n.next++);
          q.type = 'question';
          normalizeQuestion(q);
          checkQuestion(q);
          out.push(q);
        } catch (e) { console.warn('[bank] dropped', e.message); }
      });
      if (!out.length) throw new Error('no usable questions');
      return out;
    } catch (e) { console.warn('[generate] split bank', c.id, 'attempt failed:', e.message); }
  }
  return [];
}

async function bankAllSplit(lesson) {
  const n = { next: 1 };
  const got = await Promise.all(lesson.concepts.map((c) => bankOne(lesson, c, n).then((qs) => ({ c, qs }), (e) => ({ c, qs: [], err: e }))));
  const empty = got.filter((g) => !g.qs.length).map((g) => g.c.id);
  if (empty.length) { console.warn('[generate] split bank had nothing for', empty.join(', '), '- falling back to one call'); return null; }
  return got.flatMap((g) => g.qs);
}

const scriptOf = (t) => { for (const [re, name] of SCRIPTS) if (re.test(String(t))) return name; return 'Latin'; };
const latinWords = (t) => (String(t).match(/[A-Za-z]{2,}/g) || []).length;
const scriptOk = (q, language) => {
  const want = SCRIPTS.find(([, n]) => n.toLowerCase() === String(language || '').trim().toLowerCase());
  const text = [q.stem, ...(q.options || []).map((o) => o.text), ...(q.options || []).map((o) => (o.remedial && o.remedial.body) || '')].join(' ');
  const got = scriptOf(text);
  if (!want) return got === 'Latin';
  if (got === want[1]) return true;
  if (got === 'Latin') return latinWords(text) < 2;
  return false;
};

export const lessonLanguage = (lesson) => lesson.language || pickLanguage('', lesson.title, ...(lesson.blocks || []).slice(0, 4).map((b) => b.stem || b.heading || b.body || ''));

export const fitsLanguage = (q, language) => (q.type && q.type !== 'question' ? true : scriptOk(q, language));

export function dropWrongScript(bank, language) {
  const want = SCRIPTS.find(([, n]) => n.toLowerCase() === String(language || '').trim().toLowerCase());
  const keep = bank.filter((q) => scriptOk(q, language));
  if (keep.length !== bank.length) console.warn('[generate] dropped', bank.length - keep.length, 'bank questions in the wrong language for', language || 'Latin');
  return keep;
}

// A bank question as it comes back from the cache: same content, an id that belongs to this lesson.
const fromCache = (qs, conceptId, start) => (Array.isArray(qs) ? qs : []).map((q, i) => ({ ...q, id: 'b' + (start + i), type: 'question', concept: conceptId }));

export async function generateBank(lesson, { cache = null } = {}) {
  const lang = lesson.language || pickLanguage('', lesson.title, ...(lesson.blocks || []).slice(0, 4).map((b) => b.stem || b.heading || b.body || ''));
  const originalConcepts = lesson.concepts;
  // The cache holds the whole bank for a topic, not one concept at a time. Two builds of the same
  // topic come back with concepts named slightly differently ("Light intensity" and "Light intensity
  // and bubbling rate"), so a cache keyed by concept name missed every time on the live site. The
  // bank is stored with each question's concept position and mapped onto this lesson's concepts by
  // position, which is stable for a topic even when the wording is not.
  let cachedBank = null;
  if (cache && cache.get) {
    const got = cache.get();
    if (Array.isArray(got) && got.length && got.every((q) => Number.isInteger(q.i))) cachedBank = got;
  }
  if (cachedBank && cachedBank.every((q) => q.i < originalConcepts.length)) {
    const bank = cachedBank.map((q, n) => ({ ...q.q, id: 'b' + (n + 1), type: 'question', concept: originalConcepts[q.i].id }));
    console.log('[generate] bank: whole bank from cache,', bank.length, 'questions, no model call');
    return bank;
  }
  if (cachedBank) console.log('[generate] bank: cache held', cachedBank.length, 'questions for a lesson with', originalConcepts.length, 'concepts, so a fresh bank is written');
  const writeCache = (final) => {
    if (!cache || !cache.put) return;
    const rows = [];
    for (const q of final || []) {
      const i = originalConcepts.findIndex((c) => c.id === q.concept);
      if (i >= 0) rows.push({ i, q: { ...q, id: undefined, concept: undefined } });
    }
    if (rows.length) { try { cache.put(rows); } catch (e) { console.warn('[bank cache] write failed:', e.message); } }
  };
  const batchedOn = process.env.IA_BANK_BATCHED !== '0';
  // Off by default until it is measured on a live build: the split calls are only faster when the
  // free lanes answer promptly, and an unmeasured change to the build path is not worth shipping.
  const splitOn = process.env.IA_BANK_SPLIT === '1';
  let oneCall = null;
  if (batchedOn && lesson.concepts.length > 1) {
    if (splitOn) { const t0 = Date.now(); oneCall = await bankAllSplit(lesson); console.log('[generate] bank: split calls took', Date.now() - t0, 'ms', oneCall ? '(kept)' : '(fell back)'); }
    if (!oneCall || !oneCall.length) oneCall = await bankAll(lesson);
  }
  const parts = oneCall && oneCall.length
    ? (console.log('[generate] bank: one batched call for', lesson.concepts.length, 'concepts'), [oneCall])
    : await Promise.all(lesson.concepts.map((c, i) => bankFor(lesson, c, i * 10)));
  // A short batched answer leaves a concept with no slack, and one duplicate verdict then empties
  // it. Top up any concept the batched call under-delivered on, one call each, before the duplicate
  // check runs. This only fires when the answer was short, so it costs nothing on a good day.
  if (oneCall && oneCall.length) {
    const have = (id) => parts.flat().filter((q) => q.concept === id).length;
    const short = lesson.concepts.filter((c) => have(c.id) < 3);
    if (short.length) {
      console.warn('[generate] bank: batched answer was short for', short.map((c) => c.id).join(', '), '- topping up');
      const extra = await Promise.all(short.map((c, i) => bankFor(lesson, c, 100 + i * 10)));
      parts.push(...extra.filter(Boolean));
    }
  }
  const raw = dropWrongScript(parts.flat(), lang);
  if (!raw.length) console.warn('[generate] NO BANK; students only get re-explanations');
  const core = (lesson.blocks || []).filter((b) => b.type === 'question').map((b) => ({ id: b.id, concept: b.concept, stem: b.stem }));
  const withTimeout = (pr, ms) => Promise.race([pr, new Promise((_, rej) => setTimeout(() => rej(new Error('duplicate check timed out')), ms))]);
  try {
    const res = await withTimeout(dedupeBank([...core, ...raw], {
      band: Number(process.env.IA_DEDUPE_BAND || 0.55),
      ask: async (prompt) => (await chat([{ role: 'system', content: 'You judge whether two practice questions test the same idea.' }, { role: 'user', content: prompt }], { max_tokens: 400, temperature: 0 })).text,
      log: (...a) => console.warn('[dedupe]', ...a),
    }), 25000);
    const keep = new Set(res.kept.map((q) => q.id));
    const survivors = raw.filter((b) => keep.has(b.id));
    // Oversupply, then keep the best two per concept: one easier, one harder. Asking for exactly two
    // meant one duplicate verdict emptied a concept, which is the failure the teacher sees as "no
    // practice questions after a wrong answer".
    const bank = [];
    for (const c of lesson.concepts) {
      const own = survivors.filter((b) => b.concept === c.id).sort((a, b) => (a.difficulty || 2) - (b.difficulty || 2));
      if (!own.length) continue;
      bank.push(own[0]);
      const harder = [...own].reverse().find((b) => b.id !== own[0].id && (b.difficulty || 2) > (own[0].difficulty || 2));
      if (harder) bank.push(harder);
      else if (own[1]) bank.push(own[1]);
    }
    // Count only practice questions in this number. res.dropped also holds lesson questions that
    // collided with each other, so logging its raw length printed "dropped 5 of 4".
    const rawIds = new Set(raw.map((q) => q.id));
    const droppedPractice = res.dropped.filter((d) => rawIds.has(d.id));
    if (droppedPractice.length) console.warn('[dedupe] dropped', droppedPractice.length, 'of', raw.length, 'practice questions');
    const exact = res.dropped.filter((d) => (d.score || 0) >= 0.99);
    if (exact.length) {
      const rows = exact.map((d) => ({ ts: new Date().toISOString(), lesson: lesson.title || '', concept: d.concept || '', kept: d.kept || '', dropped: d.dropped_stem || '' }));
      console.warn('[dedupe] exact-overlap drops', JSON.stringify(rows));
      try { await appendFile(join(dataDir(), 'dedupe.jsonl'), rows.map((r) => JSON.stringify(r)).join('\n') + '\n'); } catch (e) { console.warn('[dedupe] log write failed:', e.message); }
    }
    writeCache(bank);
    return bank;
  } catch (e) {
    console.warn('[dedupe] kept every practice question:', e.message);
    return raw;
  }
}

// One targeted repair attempt for a single question whose explanation disagrees with its own key.
// The stem, the options and the key are given back unchanged; only the explanation is rewritten so
// it ends on the keyed answer. If it still disagrees the question is left disputed for the teacher.
async function repairQuestion(lesson, q) {
  try {
    const keyed = (q.options.find((o) => o.correct === true) || {}).text || '';
    const { text } = await chat([
      { role: 'system', content: 'You fix one multiple-choice question. Return ONLY JSON: {"explanation": string}. The correct option is fixed and must not change. The explanation must end with a calculation or statement whose final number is exactly the correct option, and must never end on a number that is not an option.' },
      { role: 'user', content: 'Stem: ' + q.stem + '\nOptions: ' + q.options.map((o) => o.text).join(' | ') + '\nCorrect option (do not change): ' + keyed + '\nCurrent explanation (wrong): ' + String(q.explanation || '') + '\nLanguage: ' + lessonLanguage(lesson) },
    ], { max_tokens: 700, temperature: 0.1, models: FAST, pv: PV.lesson });
    const j = extractJson(text);
    if (j && typeof j.explanation === 'string' && j.explanation.trim()) {
      q.explanation = j.explanation.trim();
      const again = flagAnswerKey(q);
      if (!again || (!again.invalid && !again.flagged)) { delete q.needsRepair; delete q.keycheckNote; console.log('[generate] repaired the explanation for', q.id); return true; }
    }
  } catch (e) { console.warn('[generate] explanation repair failed', q.id, e.message); }
  return false;
}

// Replaces one question that has no correct option among its choices, or one the two-pass check
// could not agree on. The id, concept and type stay; stem, options, key and explanation are new.
export async function regenerateQuestion(lesson, q, why = '') {
  const c = (lesson.concepts || []).find((x) => x.id === q.concept) || {};
  const used = [...lesson.blocks, ...(lesson.bank || [])].filter((b) => b !== q && b.type === 'question').map((b) => '- ' + b.stem).slice(0, 12).join('\n');
  const user = 'Lesson: ' + lesson.title + '\nLevel: ' + lesson.level + '\nLanguage: ' + lessonLanguage(lesson) + '\nConcept: ' + (c.name || q.concept) + '\nReplace one multiple-choice question' + (why ? ' (' + why + ')' : '') + '.\nDo not repeat these stems:\n' + (used || '- none') + '\nWrite maths inline as $...$ with single backslashes.';
  const SYSTEM = 'You write one multiple-choice question for a lesson. Return ONLY JSON: {"stem":string,"options":[{"text":string,"correct":boolean,"remedial":{"title":string,"body":string}}],"explanation":string,"hint":string,"difficulty":1|2|3}. Rules: exactly four options and exactly one correct, and the other three must be false on their own terms, never merely incomplete (two options may never both be true; if the true answer is a set of cases, ask for the set); every wrong option needs a remedial object; the explanation must end on a number that is exactly the correct option, and every option must be a real quantity of the same kind; no option may be a value the question never offers.';
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { text } = await chat([{ role: 'system', content: SYSTEM }, { role: 'user', content: user + (attempt ? '\nThe last attempt was rejected: ' + why + '. Every option must be a quantity and the correct one must be among them.' : '') }], { max_tokens: 1200, temperature: 0.3, models: FAST, pv: PV.lesson });
      const fresh = normalizeQuestion(extractJson(text));
      fresh.id = q.id; fresh.type = 'question'; fresh.concept = q.concept;
      checkQuestion(fresh);
      if (fresh.keycheck === 'disputed' && !q.keycheck) { /* a real disagreement is allowed to stand */ }
      q.stem = fresh.stem; q.options = fresh.options; q.explanation = fresh.explanation;
      if (fresh.hint) q.hint = fresh.hint;
      q.difficulty = fresh.difficulty; q.hint_after_seconds = fresh.hint_after_seconds;
      delete q.needsRepair; delete q.keycheckNote; delete q.keycheck; delete q.keyalt;
      if (fresh.keycheck === 'disputed') { q.keycheck = 'disputed'; q.keyalt = fresh.keyalt; q.keycheckNote = fresh.keycheckNote; }
      console.log('[generate] regenerated question', q.id, why || '');
      return true;
    } catch (e) { why = why || e.message; console.warn('[generate] regeneration attempt failed', q.id, e.message); }
  }
  return false;
}

export function checkQuestion(b) {
  if (Array.isArray(b.options)) {
    const fx = flagAnswerKey(b);
    // An explanation that disagrees with the key is a question to check, not a broken lesson:
    // the key stays as generated, the question is marked disputed, and the teacher sees it in
    // the answers-to-check card. Only structural breakage fails the lesson.
    // A stated answer that sits on no option is a broken question, not a question to check: it is
    // repaired once, and the two-pass check replaces it if the repair does not land on an option.
    if (fx && fx.invalid) { b.needsRepair = fx.why; b.keycheckNote = fx.why; console.warn('[generate] question states an answer that is not an option, repairing', b.id, fx.why); }
    else if (fx && fx.flagged) { b.keycheck = 'disputed'; b.keyalt = fx.altIndex; b.keycheckNote = 'the explanation lands on ' + fx.to; console.warn('[generate] answer key flagged for the teacher', b.id, fx.from, 'vs', fx.to); }
  }
  if (!Array.isArray(b.options) || b.options.length < 2) throw new Error(`${b.id}: options`);
  if (b.options.filter((o) => o.correct === true).length !== 1) throw new Error(`${b.id}: need exactly one correct option`);
  b.options.forEach((o) => { if (!o.correct && !(o.remedial && o.remedial.body)) throw new Error(`${b.id}: wrong option missing remedial`); });
  { const key = (t) => { const s = String(t).toLowerCase().replace(/,/g, '').trim(); const r = s.match(/^(-?\d+(?:\.\d+)?)\s*(?::|\/|to)\s*(-?\d+(?:\.\d+)?)(?!\s*\d)/); if (r && Number(r[2]) !== 0) return 'n' + (Number(r[1]) / Number(r[2])).toFixed(4); const m = s.match(/^[-+]?\d+(?:\.\d+)?(?=\s*[a-z%\/\u00b0]*\s*$)/); if (m) return 'n' + Number(m[0]).toFixed(4); return 't' + s.replace(/\s+/g, ' '); };
    const seen = new Set(); for (const o of b.options) { const k = key(o.text); if (seen.has(k)) throw new Error(`${b.id}: two options mean the same thing`); seen.add(k); } }
  b.difficulty = [1, 2, 3].includes(Number(b.difficulty)) ? Number(b.difficulty) : 2;
  b.hint_after_seconds = Math.min(120, Math.max(20, Number(b.hint_after_seconds) || 60));
  for (let i = b.options.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b.options[i], b.options[j]] = [b.options[j], b.options[i]]; }
}

const VIZ = {
  algo: { algorithm: ['bubble', 'insertion', 'selection', 'merge', 'quick', 'binary_search', 'linear_search'] },
  structure: { structure: ['stack', 'queue', 'bst', 'heap', 'list'] },
  prob: {}, geo: {}, frac: {}, scatter: {}, phenom: {}, games: { game: ['match', 'order', 'bucket'] },
};
export function vizOffTopic(v, conceptName, stem) {
  const d = (v && v.data) || {};
  const said = JSON.stringify(d).toLowerCase();
  const labels = Array.isArray(d.items) ? d.items.filter((it) => it.s === 'label').map((it) => String(it.t || '')) : [];
  const legend = Array.isArray(d.legend) ? d.legend.map((e) => String((e && e.t) || '')) : [];
  const partNames = Array.isArray(d.parts) ? d.parts.map((p) => String((p && (p.name || p.id)) || '')) : [];
  const picture = labels.concat(legend).concat(partNames).join(' ');
  const topic = [String(conceptName || ''), String(stem || ''), String(d.caption || ''), String(d.title || '')].join(' ');
  const reflectionTopic = /reflect|mirror|light|lens|ray|\u0926\u0930\u094d\u092a\u0923|\u092a\u0930\u093e\u0935\u0930\u094d\u0924\u0928|\u092a\u094d\u0930\u0915\u093e\u0936/i.test(topic);
  if (!reflectionTopic && /angle of incidence|angle of reflection|square to the mirror/.test(said)) return 'copied the prompt example instead of drawing this concept';
  if (!reflectionTopic && /\bmirror\b/i.test(picture)) return 'drew a mirror for a topic that is not about mirrors';
  const words = (t) => String(t).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4);
  const pic = new Set(words(picture));
  const captionWords = words(d.caption || (v && v.caption) || '');
  if (captionWords.length >= 2 && pic.size && !captionWords.some((w) => [...pic].some((q) => q === w || (q.length >= 4 && (q.includes(w) || w.includes(q)))))) return 'its caption describes something the picture does not show';
  const own = words(topic).filter((w) => !['with', 'from', 'that', 'this', 'what', 'when', 'into', 'your', 'they', 'them', 'then', 'than', 'over', 'under', 'again', 'same', 'goes', 'going', 'comes', 'coming'].includes(w));
  const shared = own.some((w) => [...pic].some((q) => q === w || (q.length >= 4 && (q.includes(w) || w.includes(q)))));
  if (!shared) return 'its labels share no word with the concept or the caption, so the picture is about something else';
  return '';
}

export function checkViz(b) {
  const k = b.kind; if (!VIZ[k]) throw new Error('viz kind ' + k);
  const d = (b.data && typeof b.data === 'object') ? b.data : (b.data = {});
  for (const [f, ok] of Object.entries(VIZ[k])) if (!ok.includes(d[f])) throw new Error(`viz ${k}.${f} must be one of ${ok.join('/')}`);
  const nums = (a, n, m) => { if (!Array.isArray(a) || a.length < n || a.length > m || a.some((x) => !Number.isFinite(Number(x)))) throw new Error('viz bad number list'); return a.map(Number); };
  if (k === 'algo') d.array = nums(d.array, 3, 14);
  if (k === 'structure') d.items = nums(d.items || [], 0, 12);
  if (k === 'prob') { if (!['coin', 'die', 'two_dice'].includes(d.experiment)) { if (!Array.isArray(d.outcomes) || d.outcomes.length < 2) throw new Error('viz prob outcomes'); nums(d.probs, d.outcomes.length, d.outcomes.length); } }
  if (k === 'geo') { if (!Array.isArray(d.points) || d.points.length < 2) throw new Error('viz geo points'); d.points.forEach((p) => { p.x = Number(p.x); p.y = Number(p.y); if (!Number.isFinite(p.x + p.y)) throw new Error('viz geo point'); }); if (d.view) nums(d.view, 4, 4); }
  if (k === 'frac') { if (!Array.isArray(d.fractions) || !d.fractions.length) throw new Error('viz fractions'); d.fractions.forEach((f) => nums(f, 2, 2)); }
  if (k === 'scatter') { if (!Array.isArray(d.points) || d.points.length < 3) throw new Error('viz scatter points'); d.points.forEach((p) => nums(p, 2, 2)); }
  if (k === 'games') {
    if (d.game === 'match' && !(Array.isArray(d.pairs) && d.pairs.length >= 2 && d.pairs.every((p) => Array.isArray(p) && p.length === 2))) throw new Error('viz match pairs');
    if (d.game === 'order' && !(Array.isArray(d.items) && d.items.length >= 3)) throw new Error('viz order items');
    if (d.game === 'bucket' && !(Array.isArray(d.categories) && d.categories.length >= 2 && Array.isArray(d.items) && d.items.length >= 3 && d.items.every((x) => Array.isArray(x) && Number(x[1]) >= 0 && Number(x[1]) < d.categories.length))) throw new Error('viz bucket');
  }
  if (k === 'phenom') {
    if (!Array.isArray(d.items) && Array.isArray(b.items)) { d.items = b.items; if (b.control && !d.control) d.control = b.control; }
    if (!Array.isArray(d.parts) && Array.isArray(b.parts)) { d.parts = b.parts; if (Array.isArray(b.changes)) d.changes = b.changes; if (!d.caption && b.caption) d.caption = b.caption; }
    if ((!Array.isArray(d.items) || d.items.length < 3) && Array.isArray(d.parts)) {
      const parts = d.parts.filter((p) => p && (p.name || p.id)).slice(0, 4);
      if (parts.length < 2) throw new Error('viz phenom process needs at least two parts');
      parts.forEach((p) => { p.id = String(p.id || p.name).trim(); p.name = String(p.name || p.id).trim(); if (p.name.length > 40) throw new Error('viz phenom part name too long'); });
      const ids = new Set(parts.map((p) => p.id.toLowerCase()).concat(parts.map((p) => p.name.toLowerCase())));
      const changes = (Array.isArray(d.changes) ? d.changes : []).filter((c) => c && ids.has(String(c.from || '').toLowerCase()) && ids.has(String(c.to || '').toLowerCase()) && String(c.from).toLowerCase() !== String(c.to).toLowerCase()).slice(0, 6);
      if (!changes.length) throw new Error('viz phenom process needs at least one change between two named parts');
      { const seen = new Set(); parts.forEach((p) => { const k2 = p.name.toLowerCase(); if (seen.has(k2)) throw new Error('viz phenom lists ' + p.name + ' twice: when a process returns to a part, point the change back to it instead of listing it again'); seen.add(k2); }); }
      d.parts = parts; d.changes = changes; delete d.items;
      if (!String(d.caption || '').trim()) throw new Error('viz phenom process needs a caption that names the process');
    }
    if (Array.isArray(d.parts) && !d.items) { return b; }
    if (!Array.isArray(d.items) || d.items.length < 3 || d.items.length > 40) throw new Error('viz phenom items');
    const SHAPES = ['region', 'surface', 'drop', 'dot', 'arrow', 'label'];
    d.items = d.items.filter((it) => it && SHAPES.includes(it.s));
    if (d.items.length < 3) throw new Error('viz phenom shape');
    d.items.forEach((it) => { for (const f of ['x', 'y', 'x2', 'y2', 'w', 'h', 'r', 'opacity']) if (it[f] !== undefined && !Number.isFinite(Number(it[f]))) throw new Error('viz phenom number'); if (it.s === 'label' && !String(it.t || '').trim()) throw new Error('viz phenom label text'); });
    if (!d.items.some((it) => it.s === 'label')) throw new Error('viz phenom needs labels');
    if (d.items.filter((it) => it.s === 'label').length > 6) throw new Error('viz phenom has too many labels for a phone card: use four or five and put the rest in the caption');
    { const labs = d.items.filter((it) => it.s === 'label').map((it) => String(it.t || '').trim()).filter(Boolean);
      const short = labs.filter((t) => t.length <= 2);
      if (labs.length && short.length === labs.length) throw new Error('viz phenom labels everything with single letters: name the parts in words so the picture reads without the caption');
      if (short.length) { const keys = Array.isArray(d.legend) ? d.legend.map((e) => String((e && e.k) || '').trim()) : [];
        const missing = short.filter((t) => !keys.includes(t));
        if (missing.length) throw new Error('viz phenom uses the markers ' + missing.join(' ') + ' with no legend line to decode them'); } }
    if (d.legend !== undefined) { if (!Array.isArray(d.legend) || d.legend.length > 8) throw new Error('viz phenom legend'); d.legend.forEach((e) => { if (!e || !String(e.k || '').trim() || String(e.k).length > 6 || !String(e.t || '').trim()) throw new Error('viz phenom legend entry'); }); }
    d.items.forEach((it) => { if (it.s === 'label' && String(it.t || '').length > 40) throw new Error('viz phenom label too long'); });
    if (d.control) { const c = d.control; let ok = true; for (const f of ['min', 'max', 'value']) if (!Number.isFinite(Number(c[f]))) ok = false; if (ok && !(Number(c.max) > Number(c.min))) ok = false; const ts = Array.isArray(c.targets) ? c.targets : (c.target !== undefined ? [c.target] : []); if (ok && !ts.length) ok = false; if (ok && !ts.every((t) => t && Number.isFinite(Number(t.i)) && ['size', 'opacity', 'count'].includes(String(t.prop || 'size')))) ok = false; if (!ok) delete d.control; else { c.targets = ts.map((t) => ({ i: Number(t.i), prop: String(t.prop || 'size'), low: Number(t.low ?? 0), high: Number(t.high ?? 1) })); delete c.target; } }
    d.items.forEach((it) => { if (it.n !== undefined && (!Number.isInteger(Number(it.n)) || Number(it.n) < 1 || Number(it.n) > 12)) throw new Error('viz phenom n'); });

  }
  b.title = b.title || 'Explore'; return b;
}

// A table block is a grid of values with a header row: a truth table, a Boolean expression table,
// a state table, a comparison of terms. It has its own shape and its own renderer, so a grid of
// values never has to be dressed up as a plot or flattened into a paragraph of text.
const TABLE_COLS = 6, TABLE_ROWS = 20, TABLE_CELL = 40;
export function checkTable(b) {
  if (!b || typeof b !== 'object') throw new Error('table block is not an object');
  const cell = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, TABLE_CELL);
  const head = (Array.isArray(b.head) ? b.head : []).map(cell);
  const rows = (Array.isArray(b.rows) ? b.rows : []).map((r) => (Array.isArray(r) ? r : [r]).map(cell));
  const width = head.length || (rows[0] ? rows[0].length : 0);
  if (width < 2) throw new Error('table needs at least two columns');
  if (width > TABLE_COLS) throw new Error('table has more than ' + TABLE_COLS + ' columns');
  if (!rows.length) throw new Error('table has no rows');
  if (rows.length > TABLE_ROWS) throw new Error('table has more than ' + TABLE_ROWS + ' rows');
  const out = rows.map((r) => {
    if (r.length > width) throw new Error('table row has more cells than the header');
    return r.concat(Array.from({ length: width - r.length }, () => ''));
  });
  if (out.every((r) => r.every((c) => !c))) throw new Error('table rows are empty');
  b.head = Array.from({ length: width }, (_, i) => head[i] || '');
  b.rows = out;
  b.title = String(b.title || 'Table').slice(0, 90);
  if (b.caption !== undefined && b.caption !== null) b.caption = String(b.caption).slice(0, 200);
  return b;
}

const CS_TOPIC = /computer|coding|programming|python|javascript|scratch\b|algorithm|sorting|binary search|binary tree|data structure|\barray|linked ?lists?|\bstacks?\b|\bqueues?\b|\bheaps?\b|hash(ing| ?tables?)?|recursi|\bpointers?\b|\btravers|object.oriented|\boop\b|\bcompilers?\b|\bdatabases?\b|\bsql\b|boolean logic|logic gates?|\bhtml\b|\bcss\b|\bjava\b/i;
export function isCSLesson(l) {
  const t = [l && l.title, l && l.topic, ...((l && l.concepts) || []).map((c) => c && c.name)].filter(Boolean).join(' ');
  return CS_TOPIC.test(t);
}

const FRAC_TOPIC = /fraction|ratio|proportion|decimal|percent|equivalent|numerator|denominator|mixed number|half|third|quarter|\bparts? of\b|probability|chance|odds/i;
export function isFracLesson(l) {
  const t = [l && l.title, l && l.topic, ...((l && l.concepts) || []).map((c) => c && c.name)].filter(Boolean).join(' ');
  return FRAC_TOPIC.test(t);
}

// The schema asked for parts, then the prompt stated the rule in plain words, and the model still
// returned an empty list on a plant-cell lesson: a big JSON blob with an optional field is exactly
// where a free model drops that field. So the parts are asked for separately, in one small call whose
// only job is that list, for the concepts that are structures. Additive: a concept that is not a
// structure, or a call that fails, leaves the lesson exactly as it arrived.
const STRUCTURE_SIGNAL = /\b(cell|membrane|wall|nucleus|cytoplasm|organelle|chloroplast|mitochondri|vacuole|ribosom|flower|leaf|root|stem|heart|lung|kidney|eye|ear|tooth|bone|muscle|neuron|brain|circuit|resistor|battery|capacitor|transistor|diode|atom|molecule|structure|anatomy|parts of|labelled diagram)\b/i;

export function cleanParts(list) {
  const kept = [];
  for (const p of (Array.isArray(list) ? list : []).slice(0, 8)) {
    const label = String((p && p.label) || '').trim().replace(/\s+/g, ' ');
    const note = String((p && p.note) || '').trim().replace(/\s+/g, ' ');
    if (!label || !note) continue;
    if (labelProblem(label, 24, 'part')) continue;
    if (kept.some((k) => k.label.toLowerCase() === label.toLowerCase())) continue;
    kept.push({ label, note: note.slice(0, 140) });
  }
  return kept.length < 2 ? null : kept.slice(0, 6);
}

export async function ensureConceptParts(lesson) {
  const l = lesson || {};
  const structural = (l.concepts || []).filter((c) => c && STRUCTURE_SIGNAL.test(String(c.name || '')));
  const targets = structural.filter((c) => !Array.isArray(c.parts)).slice(0, 2);
  // Say what happened even when there is nothing to do: the last build showed no [parts] line at all,
  // which could mean "not a structure", "already had parts" or "never ran", and those are different
  // problems. One line makes the next build answer it.
  console.log('[parts] concepts ' + (l.concepts || []).length + ', structural ' + structural.length + ', needing parts ' + targets.length);
  if (!targets.length) return l;
  try {
    const { text } = await chat([
      { role: 'system', content: 'You name the visible parts of a thing so a diagram can label them. Return ONLY JSON {"concepts":[{"name":string,"parts":[{"label":string,"note":string}]}]} with 3 to 6 parts per concept. Each label is a short noun phrase of one to four words naming something a student could point at in a picture; each note is one sentence saying what that part does. Never invent a part that is not really there.' },
      { role: 'user', content: 'Lesson: ' + String(l.title || '') + '\nConcepts:\n' + targets.map((c) => '- ' + c.name).join('\n') },
    ], { max_tokens: 700, temperature: 0.1, models: FAST });
    const j = extractJson(text);
    const got = Array.isArray(j && j.concepts) ? j.concepts : [];
    for (const t of targets) {
      const g = got.find((x) => x && String(x.name || '').toLowerCase().slice(0, 24) === String(t.name || '').toLowerCase().slice(0, 24));
      const parts = cleanParts(g && g.parts);
      if (parts) { t.parts = parts; console.log('[parts]', t.name, '-', parts.length, 'parts'); }
      else console.warn('[parts] no usable list for', t.name);
    }
  } catch (e) { console.warn('[parts] the extra ask failed:', e.message); }
  return l;
}

// A concept name is a noun phrase, not a sentence. "A plant cell with its wall, membrane, nucleus,
// vacuole and chloroplasts." became the title of a figure that drew two blank circles, so the heading
// promised five structures and the picture showed none of them. Everything downstream echoes the
// concept name - the figure title, the chips, the results table - so it is fixed here, once.
export function cleanConceptName(name) {
  let n = String(name || '').replace(/\s+/g, ' ').trim().replace(/[.;:]+$/, '');
  // A list inside the name is a description of parts, and the parts list already carries that.
  n = n.split(/\s+(?:with|that|which|including|containing|showing|and its)\s+/i)[0];
  n = n.split(',')[0];
  n = n.replace(/^(a|an|the)\s+/i, '');
  const words = n.split(' ').filter(Boolean);
  if (words.length > 6) n = words.slice(0, 6).join(' ');
  n = n.trim();
  if (n) n = n.charAt(0).toUpperCase() + n.slice(1);
  return n || String(name || '').trim();
}

// A block that fails its own check is repaired once, and if it still fails it is replaced in place by a
// line that says so. It is never dropped silently: a thinner lesson with an honest gap beats a full
// lesson with a wrong picture, and both beat a lesson that fails to build at all. One rule for every
// checked block type, so this is not a special case per type.
export function noticeBlockFor(block, why) {
  return {
    id: block.id,
    type: 'text',
    concept: block.concept,
    heading: String(block.title || block.heading || 'This part of the lesson').slice(0, 90),
    body: 'This ' + (block.type === 'graph' ? 'graph' : block.type) + ' could not be built for this lesson, so it is left out rather than shown wrong.',
    notice: block.type,
    noticeWhy: String(why || '').slice(0, 240),
  };
}

export async function repairCheckedBlocks(lesson, opts = {}) {
  const l = lesson || {};
  const problems = Array.isArray(l.blockProblems) ? l.blockProblems.slice() : [];
  l.blockProblems = [];
  if (!problems.length) return l;
  const repair = opts.repair || repairBlockForProblem;
  let dropped = 0;
  for (const p of problems) {
    const at = (l.blocks || []).findIndex((b) => b && b.id === p.id);
    if (at < 0) continue;
    const block = l.blocks[at];
    let fixed = null;
    try { fixed = await repair(block, p.why, l); } catch (e) { console.warn('[repair] block ' + p.id + ' failed: ' + e.message); }
    if (fixed) {
      // The check that refused the block is the one that has to accept the repair, so the repair is
      // judged by the same pass: a probe lesson holding only this block.
      const probe = { title: l.title, summary: l.summary || '', language: l.language, concepts: l.concepts, blocks: [fixed], blockProblems: [] };
      let threw = '';
      try { validateLesson(probe, { depth: false, allowNoQuestions: true }); } catch (e) { threw = e.message; }
      if (!threw && !(probe.blockProblems || []).length) { l.blocks[at] = probe.blocks[0]; console.log('[repair] fixed ' + p.id); continue; }
      console.warn('[repair] ' + p.id + ' still fails: ' + (threw || (probe.blockProblems || []).map((x) => x.why).join(' | ')));
    }
    l.blocks[at] = noticeBlockFor(block, p.why);
    dropped++;
    console.warn('[block] replaced ' + p.id + ' with a notice: ' + p.why);
  }
  if (dropped) {
    l.blocksDropped = dropped;
    // One dropped block is a gap the student sees. More than one means the lesson is thinner than it
    // claims, and a teacher has to be able to see that on the row, not only on the student's page.
    if (dropped > 1) l.degraded = dropped + ' blocks could not be built for this lesson';
    console.warn('[lesson] ' + dropped + ' block(s) replaced with a notice' + (dropped > 1 ? ' (degraded)' : ''));
  }
  return l;
}

async function repairBlockForProblem(block, why, lesson) {
  const { text } = await chat([
    { role: 'system', content: 'You repair one block of a lesson. Return ONLY the corrected block as JSON, in the same shape you are given, and change nothing else. The checker\'s sentence names the fault; fix exactly that.' },
    { role: 'user', content: 'Lesson: ' + String(lesson.title || '') + '\nThe check said: ' + why + '\nThe block:\n' + JSON.stringify(block).slice(0, 4000) },
  ], { max_tokens: 1600, temperature: 0.1, models: FAST });
  const j = extractJson(text);
  if (!j || !j.type) return null;
  return { ...block, ...j, id: block.id, concept: block.concept };
}

export function validateLesson(l, { depth = false, allowNoQuestions = false } = {}) {
  if (!l || !Array.isArray(l.blocks) || !l.title) throw new Error('lesson missing title/blocks');
  const csTopic = isCSLesson(l);
  const droppedViz = l.blocks.some((b) => b.type === 'viz' && (b.kind === 'algo' || b.kind === 'structure') && !csTopic);
  if (droppedViz) l.blocks = l.blocks.filter((b) => !(b.type === 'viz' && (b.kind === 'algo' || b.kind === 'structure') && !csTopic));
  if (!isFracLesson(l)) l.blocks = l.blocks.filter((b) => !(b.type === 'viz' && b.kind === 'frac'));
  if (!Array.isArray(l.concepts) || l.concepts.length < 1) throw new Error('lesson missing concepts');
  l.concepts.forEach((c, i) => { c.id = c.id || 'c' + (i + 1); if (!c.name) throw new Error('concept name'); c.name = cleanConceptName(c.name); if (!c.reteach?.body) throw new Error(c.id + ': concept missing reteach'); });
  // Parts, when a concept arrives with them. The drawing path reads concept.parts and nothing else,
  // and it had never been given any: the schema did not ask, so every structural concept reached the
  // drawing with an empty list and the lesson said "no parts to draw". The field is optional and
  // additive: a concept without it parses exactly as before. A parts list that does not pass these
  // rules is dropped rather than failing the lesson, because a picture is worth less than the lesson.
  for (const c of l.concepts) {
    if (!Array.isArray(c.parts)) { delete c.parts; continue; }
    const kept = cleanParts(c.parts);
    if (!kept) { delete c.parts; continue; }
    c.parts = kept;
  }
  // Block ids must be unique inside a lesson, and they were not: the per-concept writer numbers its
  // blocks b1, b2, b3, so a four-concept lesson had four b1s. Every id-keyed structure then silently
  // kept only the last one - blockMap() in the room resolved b1 to the last concept's text, which is
  // why a room built from such a lesson showed one concept's text three times and the image at the
  // wrong index - and an answer keyed by b1 could land on another concept's question. Renaming the
  // duplicates here fixes it for every reader at once, at the only place every lesson passes through.
  {
    const seen = new Set();
    const rename = (b, i) => {
      const id = String(b.id || '').trim();
      if (!id) { b.id = 'b' + (i + 1); seen.add(b.id); return; }
      if (!seen.has(id)) { seen.add(id); return; }
      const base = (b.concept ? b.concept + '_' : '') + id;
      let next = base, n = 2;
      while (seen.has(next)) next = base + '_' + (n++);
      b.id = next; seen.add(next);
    };
    (l.blocks || []).forEach(rename);
    (l.bank || []).forEach(rename);
  }
  // One source of truth for the equilibrium. The lesson that shipped had a text block stating a
  // price of 22.5 and a quantity of 87.5, and directly under it a crossing sim whose derived
  // equilibrium was 43.33 and 58.3. Both halves looked finished, so a student reads two answers and
  // a teacher stops trusting the page. The sim's spec is the source: it is four prices that are
  // checked, and the crossing is arithmetic from them. Prose that states a different equilibrium is
  // refused here rather than quietly shipped.
  const simBlock = (l.blocks || []).find((b) => b && b.type === 'sim');
  if (simBlock && simBlock.spec && simBlock.spec.type === 'meet') {
    const at = meetAt(simBlock.spec, 0);
    if (at.ok) {
      const near = (text, label) => {
        const out = [];
        const re = new RegExp(label + '[^0-9\\n]{0,40}?(-?[0-9]+(?:\\.[0-9]+)?)', 'gi');
        let m;
        while ((m = re.exec(String(text || ''))) !== null) out.push(Number(m[1]));
        return out;
      };
      const proseOf = (b) => [b.heading, b.body, b.setup, b.result, ...(Array.isArray(b.steps) ? b.steps : []), ...(Array.isArray(b.body) ? b.body : [])].filter(Boolean).join(' ');
      const texts = [];
      for (const b of l.blocks || []) {
        if (!b) continue;
        if (b.type === 'text' || b.type === 'worked_example') texts.push(proseOf(b));
        if (b.type === 'sim' || b.type === 'question' || b.type === 'viz' || b.type === 'table') continue;
      }
      for (const c of l.concepts || []) texts.push(c.reteach && c.reteach.body);
      const off = (v, t) => Math.abs(v - t) > Math.max(0.05, Math.abs(t) * 0.01);
      const bad = [];
      for (const t of texts) {
        for (const v of near(t, 'equilibrium price')) if (off(v, at.p)) bad.push('price ' + v + ' against the sim\'s ' + Number(at.p.toFixed(2)));
        for (const v of near(t, 'equilibrium quantity')) if (off(v, at.q)) bad.push('quantity ' + v + ' against the sim\'s ' + Number(at.q.toFixed(2)));
      }
      if (bad.length) {
        const uniq = [...new Set(bad)];
        throw new Error('the teaching text states an equilibrium the simulation contradicts: ' + uniq.slice(0, 3).join('; ') + '. The simulation is the source of truth: rewrite the prose to use its numbers, and do not change the sim to match the prose.');
      }
    }
  }
  // Student-facing prose written in the spec's own vocabulary. A generated text block read
  // "intercept_demand + slope_demand * x" and shipped to a Grade 12 page: an identifier with an
  // underscore is never English, so the block is dropped rather than repaired into something else.
  const specish = (t) => /\b[a-z][a-z0-9]*_[a-z0-9_]+\b/i.test(String(t || ''));
  const beforeSpec = (l.blocks || []).length;
  l.blocks = (l.blocks || []).filter((b) => {
    if (!b || b.type !== 'text') return true;
    if (!specish(b.body) && !specish(b.heading)) return true;
    console.warn('[generate] dropped a text block written in spec variables:', String(b.heading || b.id || '').slice(0, 60));
    return false;
  });
  if ((l.blocks || []).length !== beforeSpec) console.warn('[generate] text blocks dropped:', beforeSpec - l.blocks.length);
  const cid = new Set(l.concepts.map((c) => c.id));
  let qn = 0, vis = 0;
  l.blocks.forEach((b, i) => {
    if (!b.id || typeof b.id !== 'string') b.id = 'b' + (i + 1);
    if (!['text', 'table', 'sim', 'question', 'graph', 'viz', 'worked_example'].includes(b.type)) throw new Error(`block ${i}: bad type`);
    if (b.concept && !cid.has(b.concept)) b.concept = l.concepts[0].id;
    if (!b.concept) b.concept = l.concepts[0].id;
    if (b.type === 'question') { qn++; b.id = b.id || `q${qn}`; b.difficulty = b.difficulty || 2; checkQuestion(b); }
    if (b.type === 'table') {
      // A table that cannot be repaired is kept as text rather than failing the whole lesson, and
      // the repair is logged so a malformed table is never silently reshaped into something else.
      try { checkTable(b); } catch (e) {
        const head = Array.isArray(b.head) ? b.head : [], rows = Array.isArray(b.rows) ? b.rows : [];
        b.type = 'text'; b.heading = b.title || 'Table';
        b.body = [head.length ? head.join(' | ') : '', ...rows.map((r) => (Array.isArray(r) ? r.join(' | ') : String(r)))].filter(Boolean).join('\n');
        delete b.head; delete b.rows;
        console.warn('[generate] table block was unusable (' + e.message + '), kept as text', b.id);
      }
    }
    if (b.type === 'sim') { vis++; b.id = b.id || `sim${vis}`; if (!b.spec) throw new Error('sim missing spec'); }
    if (b.type === 'viz') { vis++; b.id = b.id || `v${vis}`; checkViz(b); }
    if (b.type === 'graph') {
      vis++; b.id = b.id || `g${vis}`;
      // A straight line the model declared as an equation owns its own domain: the code works out
      // where the line reaches zero and sets the axes from that, so a demand curve cannot be drawn
      // past its intercept. A block with no declared line is untouched here.
      // Straight-line series own their own domain, whether the model declared the line or only
      // hand-wrote the expression for it. A block with any curved series is left as the model wrote
      // it, because a curve may legitimately start or end where a line would not.
      if ((b.series || []).length) {
        if (!Number.isFinite(Number(b.ymax))) b.ymax = 100;
        applyDeclaredLines(b);
        if (!(Number(b.ymax) > 0)) b.ymax = 100;
      }
      const params = (b.params || []).slice(0, 3); b.params = params;
      params.forEach((p) => { ['min', 'max', 'value'].forEach((k) => { if (!Number.isFinite(Number(p[k]))) throw new Error('graph param ' + k); p[k] = Number(p[k]); }); p.step = Number(p.step) || (p.max - p.min) / 50; });
      ['xmin', 'xmax', 'ymin', 'ymax'].forEach((k) => { if (!Number.isFinite(Number(b[k]))) throw new Error('graph ' + k); b[k] = Number(b[k]); });
      if (!(b.xmax > b.xmin && b.ymax > b.ymin)) throw new Error('graph range');
      if (!b.series?.length) throw new Error('graph has no series');
      b.series = b.series.slice(0, 3);
      b.series.forEach((s) => { if (!/^#[0-9a-f]{3,8}$/i.test(s.color || '')) delete s.color; });
      b.markers = (Array.isArray(b.markers) ? b.markers : []).filter((m) => Number.isFinite(Number(m?.x))).slice(0, 4).map((m) => ({ x: Number(m.x), label: String(m.label || '').slice(0, 40), series: Math.min(Math.max(0, Number(m.series) | 0), b.series.length - 1), ...(/^#[0-9a-f]{3,8}$/i.test(m.color || '') ? { color: m.color } : {}) }));
      b.yfit = b.yfit === true;
      // Boolean and truth-table content is not a plotted function: a generated block that carries
      // AND/OR/NOT logic or a truth-table row must not be pushed through the plotting grammar. It
      // becomes a table block, which has its own shape, instead of failing the whole lesson.
      const boolish = (blk) => {
        const t = [blk.title, blk.caption, ...(blk.series || []).map((x) => x.expr), ...(blk.rows || []).flat()].join(' ');
        return /\b(and|or|not|xor|nand|nor)\b|=|\||&|¬/i.test(String(t));
      };
      let graphOk = true;
      try { b.series.forEach((s) => validateExpr(String(s.expr).replace(/\*\*/g, '^'), ['x', ...params.map((p) => p.name)], [b.xmin, b.xmax])); }
      catch (e) { if (boolish(b)) graphOk = false; else throw e; }
      if (!graphOk) {
        const rows = Array.isArray(b.rows) ? b.rows : [];
        const head = Array.isArray(b.head) ? b.head : [];
        const exprs = (b.series || []).map((s) => String(s.expr || ''));
        delete b.series; delete b.params; delete b.xmin; delete b.xmax; delete b.ymin; delete b.ymax; delete b.markers; delete b.yfit;
        b.title = b.title || 'Truth table';
        if (rows.length) {
          // Rows the model already wrote are a table, not a paragraph: keep the columns and render
          // them as a table. This is the fallback path; the generator is told to emit a table block.
          b.type = 'table'; b.head = head; b.rows = rows;
          try {
            checkTable(b);
            console.warn('[generate] boolean/truth-table content in a graph block became a table block', b.id);
            return;
          } catch (e) {
            console.warn('[generate] truth-table rows were unusable (' + e.message + '), kept as text', b.id);
            b.type = 'graph';
          }
        }
        b.type = 'text';
        b.heading = b.title;
        b.body = (rows.length ? [head.length ? head.join(' | ') : '', ...rows.map((r) => (Array.isArray(r) ? r.join(' | ') : String(r)))].filter(Boolean) : exprs).join('\n');
        delete b.head; delete b.rows;
        console.warn('[generate] boolean/truth-table content in a graph block became text', b.id);
        return;
      }
      // A generated graph has to be right for its own topic, not clamped afterwards. If every
      // series starts at or above zero, the quantity is a non-negative one (a height, a
      // distance, an amount): a curve that dips below zero is drawing a value the quantity
      // cannot have, so the generation is rejected instead of being served and patched up.
      {
        const vars = ['x', ...params.map((p) => p.name)];
        const vals = Object.fromEntries(params.map((p) => [p.name, p.value]));
        const fns = b.series.map((s) => { try { return compile(s.expr, vars); } catch { return null; } });
        const at = (f, x) => { try { return f({ x, ...vals }); } catch { return NaN; } };
        const starts = fns.filter(Boolean).map((f) => at(f, b.xmin)).filter((v) => Number.isFinite(v));
        if (starts.length && starts.every((v) => v >= 0)) {
          for (let i = 0; i < fns.length; i++) {
            const f = fns[i]; if (!f) continue;
            let low = 0;
            for (let k = 0; k <= 240; k++) { const y = at(f, b.xmin + (b.xmax - b.xmin) * k / 240); if (Number.isFinite(y)) low = Math.min(low, y); }
            if (low < -1e-6) {
              // One wrong block must not take the whole lesson with it: a real topic failed outright on
              // this check and the teacher got nothing. The fault is recorded here, repaired once at the
              // build level, and only then replaced in place with an honest notice.
              const why = 'graph "' + (b.title || b.id) + '" series ' + (i + 1) + ' goes to ' + low.toFixed(3) + ', below zero, for a quantity that starts at or above zero: end the curve at its physical end and set the x domain to that point';
              (l.blockProblems ||= []).push({ id: b.id, type: 'graph', why });
              console.warn('[check]', why);
              break;
            }
          }
        }
      }
      b.series.forEach((s) => (s.expr = String(s.expr).replace(/\*\*/g, '^')));
    }
  });
  // Questions can live in the bank as well as in the blocks: keycheck.questionsOf, migrate and the
  // bank builder all read lesson.bank, so a lesson whose questions came back there is a lesson with
  // questions. Counting only blocks rejected good lessons with "too few questions".
  if (Array.isArray(l.bank)) {
    l.bank = l.bank.filter((q) => {
      if (!q || typeof q !== 'object' || q.type !== 'question') return false;
      try {
        if (!q.concept || !cid.has(q.concept)) q.concept = l.concepts[0].id;
        checkQuestion(q); qn++; return true;
      } catch (e) { console.warn('[generate] bank question dropped:', e.message); return false; }
    });
  }
  // Two is the floor: a lesson with a body, a worked example and two questions teaches something,
  // and rejecting it over the count spends another whole lesson call on the same topic.
  if (!allowNoQuestions && qn < 2) throw new Error('too few questions');
  if (!depth && !vis && !(droppedViz && !csTopic)) throw new Error('need at least one graph or sim');
  return l;
}

// One correct simulation, in front of the model. Every failure tonight was a model that had never
// been shown what a good sim looks like in this app: it defined report(), drew a canvas with no
// axes, or wrote a sim with no controls. A specimen fixes the shape; the model still writes a new
// sim for the topic. Keep this small enough to stay in the prompt and complete enough to copy.
export const SIM_EXAMPLE = `<!doctype html><html><head><meta charset="utf-8"><style>body{font:15px system-ui;margin:8px;color:#21242c}canvas{display:block}label{display:block;margin:6px 0}</style></head><body>
<canvas id="c" width="400" height="260"></canvas>
<label>Flow rate r (units/s) <input id="r" type="range" min="1" max="9" step="0.5" value="4"></label>
<div id="out">yield = 0.00 units at r = 4.0</div>
<script>
var cv=document.getElementById('c'), g=cv.getContext('2d'), out=document.getElementById('out'), rEl=document.getElementById('r');
// The axes call comes first, before anything is drawn. This is the line the checker looks for.
if (typeof axes==='function') axes({xlabel:'flow rate r (units/s)', ylabel:'yield (units)', xticks:[0,2,4,6,8], yticks:[0,10,20,30,40]});
function say(k,v){ if (typeof report==='function') report(k,v); }
function draw(){
  var r=Number(rEl.value), y=5*r;
  g.clearRect(0,0,cv.width,cv.height);
  g.strokeStyle='#889'; g.beginPath(); g.moveTo(44,16); g.lineTo(44,220); g.lineTo(384,220); g.stroke();
  g.fillStyle='#626569';
  for(var i=0;i<=4;i++){ g.fillText(String(i*2),40+i*85,236); g.fillText(String(i*10),14,216-i*50); }
  g.fillText('flow rate r (units/s)',150,254); g.fillText('yield (units)',6,12);
  g.strokeStyle='#1865f2'; g.beginPath(); g.moveTo(44,220-y*4.8); g.lineTo(384,220-45*4.8); g.stroke();
  g.fillStyle='#1865f2'; g.beginPath(); g.arc(44+(r-1)/8*340,220-y*4.8,5,0,7); g.fill();
  out.textContent='yield = '+y.toFixed(2)+' units at r = '+r.toFixed(1);
  say('flow rate',r); say('yield',y);
}
rEl.addEventListener('input',draw);
draw();
</script></body></html>`;

// The second specimen is the shape that keeps failing: a state machine driven by buttons, with a
// line of text that names the state. It draws on a canvas, because a sim with no canvas or svg is
// refused before it runs: the boxes are drawn, not written in markup. The steps are bounded, and
// nothing moves unless a button is pressed.
export const SIM_EXAMPLE_STATE = `<!doctype html><html><head><meta charset="utf-8"><style>body{font:15px system-ui;margin:8px;color:#21242c}canvas{display:block}.row{display:flex;gap:8px;margin:6px 0}button{padding:6px 10px;border-radius:8px}</style></head><body>
<canvas id="c" width="400" height="220"></canvas>
<div class="row"><button id="a">Take the token</button><button id="b">Pass the token</button><button id="r">Reset</button></div>
<div id="state">State: idle. Holder: none.</div>
<script>
var cv=document.getElementById('c'), g=cv.getContext('2d'), stateEl=document.getElementById('state');
var holder='', steps=0;
function say(k,v){ if (typeof report==='function') report(k,v); }
function box(x,y,w,h,label,on){
  g.fillStyle=on?'#e8f0ff':'#fff'; g.strokeStyle=on?'#1865f2':'#889'; g.lineWidth=on?2:1;
  g.beginPath(); g.rect(x,y,w,h); g.fill(); g.stroke();
  g.fillStyle='#21242c'; g.font='15px system-ui'; g.fillText(label,x+12,y+h/2+5);
}
function draw(){
  g.clearRect(0,0,cv.width,cv.height);
  box(20,20,150,56,'A',holder==='A'); box(230,20,150,56,'B',holder==='B');
  box(20,140,360,56,'Shared resource',!!holder);
  g.strokeStyle='#626569'; g.beginPath(); g.moveTo(95,76); g.lineTo(95,140); g.moveTo(305,76); g.lineTo(305,140); g.stroke();
  stateEl.textContent='State: '+(holder?'busy':'idle')+'. Holder: '+(holder||'none')+'. Steps: '+steps+'.';
  say('holder',holder||'none'); say('steps',steps);
}
document.getElementById('a').onclick=function(){ if(!holder){ holder='A'; steps++; draw(); } };
document.getElementById('b').onclick=function(){ if(!holder){ holder='B'; steps++; draw(); } };
document.getElementById('r').onclick=function(){ holder=''; steps=0; draw(); };
draw();
</script></body></html>`;

const SIM_SYSTEM = `You write one self-contained interactive educational simulation as a single HTML file.
Hard requirements:
- Output ONLY the complete HTML document (<!doctype html> ... </html>). No explanation.
- No external resources at all: no CDN, no fonts, no images by URL, no fetch. Inline CSS and JS only.
- Use an HTML <canvas> and/or SVG for the visual, plus real controls (range sliders, buttons, toggles) with live numeric readouts including units.
- The physics/maths must be exact for the spec. Compute from the formulas; nothing pre-recorded or faked.
- It must never run on its own. The simulation is driven by explicit steps or state changes: one tick per
  user action, or a fixed, finite number of steps that stops by itself. No while(true), no for(;;), no
  setInterval, and no requestAnimationFrame that only stops on an event. If something must animate, it
  advances one tick per click or per fixed, finite count and then stops. A simulation that never
  finishes is a failed build: the checker kills it and the teacher gets nothing.
- Responsive: fit any width from 320px to 900px, and the whole page must fit inside a 420px wide by 640px tall frame with NO vertical scrolling: the canvas plus every readout and control has to be visible at once. Keep the total page height under 620px at that width: the budget is canvas height + 44px per slider + 70px for the title and readout, so with two sliders the canvas must be no taller than 460px and with one slider no taller than 500px. Never let the x-axis tick labels sit at the bottom edge of the canvas. Scale the drawing to the stage: size the mechanism from the canvas dimensions you measure at load and on resize, so it spans most of the available height and width, with the fixed points near the top and the moving part inside the visible area. Concretely, lay it out in fractions of the measured size and leave no more than 15% of the canvas empty around the drawing: for a pendulum, pivot at (w/2, 0.10h), string length 0.70h, bob radius max(6, 0.02w), and the swing arc drawn at that radius, with nothing below 0.88h. Never draw a small figure in a large empty canvas, and never hard-code pixel sizes that only look right at one window width.
- Never define a function named report, axes or shape: those are the page's hooks. A helper with one of those names shadows the hook and usually calls itself, which kills the page with a stack overflow. Call your own helpers say(), drawAxes() or setShape().
- Every element id is unique. Never give the canvas and a control the same id: the control then reads the canvas, every number it computes becomes NaN, and the readout says "price NaN". Name the canvas cv and the controls a, b, c in order, and never reuse a name.
- Show the idea the concept is about, not a single variable that changes. If the concept is about two forces meeting (supply meeting demand, two curves crossing, two rates balancing, two things competing), draw BOTH and make their meeting visible and labelled: an intersection point, the equilibrium price and quantity in the readout, and a control that moves the meeting so the student can watch it move. A simulation that draws only one of the two is wrong even if it runs perfectly.
- Show what will happen before it happens: in the resting state draw the path the moving part will take (a faint arc or track) or a ghost of its starting position, so a student can see the mechanism is waiting rather than broken. Light background (#fff), readable 15px+ text, colour-blind-safe palette. Touch friendly controls.
- Speak to the learner as "you", and never use the word "Student". The task line is printed by the page above your frame, so it is not yours to write (see the rule below).
- Quiet classroom style: all text including readouts is 15-16px and weight 400 or 600, colour #21242c, secondary labels #626569. No giant numbers, no neon or pure-saturated colours anywhere (nothing like #00ff00 or rgb(0,255,0)); accent #1865f2 for the main curve and active control only.
- Every plot keeps at least 40px margin on all four sides so all axis titles and tick labels are fully inside the canvas; nothing may touch or cross the canvas edge. Right-align the last x tick label so it ends at least 8px before the right edge; never centre a label on the edge itself.
- Neutral starting state: every control starts on a middle-of-range value that does NOT answer the student task (if the task is to find which value is best, never start on it).
- It must be alive the moment it loads: animate continuously with requestAnimationFrame and update instantly when a control moves. Never require a Start/Release button to see an effect. Show a live readout of the key computed quantity, and a small live graph or visual gauge of it when the topic has a relationship to see (for example value versus a control).
- A height or altitude plot stops at the ground: the curve ends at y = 0 and the vertical axis never goes below 0. Never draw a height below zero. For a projectile or any thrown object, compute the landing point from the physics (range = u^2 sin(2 theta) / g on level ground) and end the drawn path exactly there: do not keep the path running to the end of the x domain, and do not let it dip below y = 0 past the landing point. Set the x domain to the computed range with a small margin.
- An economics curve stops where the quantity or the price reaches zero. For a demand curve (price against quantity, or quantity against price), find the intercept from the formula itself: a demand line such as p = a - bq reaches p = 0 at q = a / b, so set the x domain to end at that q and end the drawn series there. Never run a demand, supply, cost or revenue curve into negative quantity or negative price, and never draw it past its own intercept. If the topic is really about reading values off a schedule, use a table block instead of a graph, and say in the caption which schedule the table shows.
- Must run with no console errors. Put the script after the controls and call init immediately, or check document.readyState and use DOMContentLoaded only when it is still loading.
- Name the thing on screen. Write every sentence about the actual object the simulation draws (the ball, the beam, the cell, the weight) and never put a generic placeholder noun after it: "कोई गेंद वस्तु ऊपर जाती है" is wrong because it says the object twice, and the right line is "गेंद ऊपर जाती है". The verb must agree with that object's gender and number. This applies to every language: one subject per sentence, named once.
- The page above your frame already prints the student task, so do NOT print the task or its wording again inside the simulation; no line inside the sim may start with "Your task".
- Here are two correct simulations from this app. Both pass this app's own checker, so copy their structure, not their subject: one that draws a quantity against a slider, and one that is a state machine driven by buttons with a line of text naming the state. Match the shape that fits your topic.\n${SIM_EXAMPLE_STATE}\n- And the plotting shape: a canvas, the axes() call first, report() only ever called (never defined), at least one slider or button per thing the student changes, and a line of text that states the current value. Write your own sim for the topic; do not copy this one's subject.\n${SIM_EXAMPLE}\n- Two shapes are refused before a student ever sees them, and they are the two commonest ways this goes wrong. A sim with no <canvas> and no <svg> has nothing to draw on. A sim with a slider that draws a graph and never calls axes({xlabel, ylabel, xticks, yticks}) has an undeclared plot. Both are failed builds: call axes(...) once, before the first draw, whenever your sim plots a quantity.\n- Draw the axes properly and declare them: at the end of setup call the provided global function axes({xlabel, ylabel, xticks, yticks}) once, with the axis titles including units (for example "time t (s)" and "voltage V_C (V)") and the numeric tick values you draw. Then draw those same tick labels and both axis titles inside the canvas, at least 40px from every edge. A plot with no tick labels is a failed simulation.
- NEVER write "function report(", "const report =" or "window.report =". report(name, value) already exists as a global; defining it is the one thing that makes a sim look broken. Call the provided global function report(name, value) whenever the student changes a control (name = control label, value = new number/string) so the teacher can see how the student explored. Call it at most 4 times per second (throttle). Do not define report yourself; it is provided.`;

export async function generateSim(block, lesson, fix = '', prevHtml = '') {
  // A repair round, not a re-roll. The previous version is sent whole and with line numbers, because a
  // model asked to "write the whole document again" re-rolls everything that was right: one bad margin
  // came back fixed with a new broken slider, and a single-canvas sim with a graph is past the 6000
  // characters the old message cut at, so the model could not see the part it was asked to fix.
  const numbered = String(prevHtml || '').split('\n').map((line, i) => (i + 1) + ': ' + line).join('\n');
  const user = `Lesson: ${lesson.title}\nLanguage: ${lessonLanguage(lesson)}. Write every title, label, axis name, caption and instruction line in ${lessonLanguage(lesson)}.\nSimulation title: ${block.title}\nGoal: ${block.goal}\nSpec: ${block.spec}\nStudent task: ${block.explore_prompt}` + (fix ? `\n\nYour last version failed the browser check. Fix these and nothing else:\n${fix}\n\nThe whole previous file follows, with line numbers so you can find the line each problem names. Change only the lines those problems describe. Keep every other element, style and formula exactly as it is. Return the whole document, unchanged except for those fixes.\n${numbered}` : '');
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const { text, model } = await chat([{ role: 'system', content: SIM_SYSTEM }, { role: 'user', content: user }], { max_tokens: 9000, temperature: 0.3, models: SIMM, pv: PV.sim });
      const html = extractHtml(text);
      if (/\b(src|href)\s*=\s*["']https?:/i.test(html)) throw new Error('external resource in sim');
      if (!/report\s*\(/.test(html)) throw new Error('sim never calls report()');
      if (!/<canvas|<svg/i.test(html)) throw new Error('sim has no canvas/svg');
      // One subject per sentence. A generated line that names a thing and then adds a
      // generic filler noun ("कोई गेंद वस्तु ऊपर जाती है") reads as broken grammar to a
      // student, so it goes back to the model with the reason instead of shipping.
      const visible = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ');
      const DET = /^(कोई|यह|वह|हर|इस|उस|एक|जो|कोई भी|कुछ)$/;
      const dup = [...visible.matchAll(/([\u0900-\u097F]{2,})\s+(वस्तु|चीज़|चीज)(?![\u0900-\u097F])/g)]
        .find((m) => !DET.test(m[1]));
      if (dup) throw new Error('a line names a thing and then a placeholder noun ("' + dup[0].trim() + '"): name the object once and drop वस्तु/चीज़');
      const enDup = visible.match(/\b(object|item|thing)\s+(object|item|thing)\b/i);
      if (enDup) throw new Error('a line repeats a placeholder noun ("' + enDup[0] + '")');
      return { html, model };
    } catch (e) {
      lastErr = e;
      console.warn('[generate] sim attempt failed:', e.message);
    }
  }
  throw new Error('sim generation failed: ' + lastErr.message);
}

const SIM_THEME = `<style>html,body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased}input[type=range]{accent-color:#4f46e5}button{font-family:inherit;border-radius:10px}select,input[type=number],input[type=text]{font-family:inherit;border:1px solid #d9dce8;border-radius:9px;padding:6px 8px}</style><script>(function(){var last=0;function h(){var v=Math.ceil(Math.max(document.documentElement.scrollHeight,document.body?document.body.scrollHeight:0));if(Math.abs(v-last)>3){last=v;try{parent.postMessage({ia:'h',v:v},'*')}catch(e){}}}addEventListener('load',function(){h();setInterval(h,700)});})();</script>`;


// A sim that never reaches a stable state must fail as itself, not hang whoever is driving it. This
// runs inside the sim page, before the sim's own script: it counts animation frames and timer ticks
// against a hard budget, and when the budget is spent it stops every scheduler the sim could be
// using, says so on the page, and tells the page around it. It cannot interrupt a synchronous
// infinite loop (nothing can, from inside the same thread), which is why the static gate below also
// refuses a loop whose condition nothing in its body changes.
// A sim tells the page it is alive once per frame, and the page - which keeps its own clock and is
// not blocked when the sim's thread is - decides whether it has hung. From inside the iframe a hang
// and a wait for the student look identical, because a hung thread runs no code to notice it; that
// is why the old self-stopping watchdog killed sims that were only waiting. The iframe no longer
// stops itself at all: it beats, and the parent stops it when the beats stop.
const SIM_WATCHDOG = `<script>(function(){try{
function beat(){try{parent.postMessage({ia:'beat'},'*')}catch(e){}}
beat();
try{var raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=function(cb){return raf(function(t){beat();try{cb(t)}catch(e){}})};}catch(e){}
try{var si=window.setInterval.bind(window);window.setInterval=function(fn,ms){return si(function(){beat();try{fn()}catch(e){}},ms)};}catch(e){}
try{['input','change','click','pointerdown','keydown'].forEach(function(ev){document.addEventListener(ev,beat,true);});}catch(e){}
}catch(e){}})();</script>`;

export function wrapSim(html) {
  const shim = `<script>(function(){try{var P=CanvasRenderingContext2D.prototype;if(P&&!P.__iaClamp){P.__iaClamp=1;var f=P.fillText;P.fillText=function(t,x,y,m){try{var tr=this.getTransform&&this.getTransform();if(tr&&tr.isIdentity){var w=this.measureText(String(t)).width,W=this.canvas.width,al=this.textAlign||'start',nx=x;if(al==='left'||al==='start'){if(nx+w>W-3)nx=W-3-w;if(nx<3)nx=3;}else if(al==='right'||al==='end'){if(nx>W-3)nx=W-3;if(nx-w<3)nx=3+w;}else if(al==='center'){var h=w/2;if(nx-h<3)nx=3+h;if(nx+h>W-3)nx=W-3-h;}if(nx!==x&&w<W-6)return f.call(this,t,nx,y,m);}}catch(e){}return f.call(this,t,x,y,m);};}}catch(e){}})();window.shape=function(s){try{window.__shape=s;parent.postMessage({ia:'shape',s:s},'*')}catch(e){}};window.report=function(k,v){try{window.__reports=(window.__reports||0)+1;parent.postMessage({ia:'sim',k:String(k),v:v},'*')}catch(e){}};window.axes=function(a){try{window.__axes=a;parent.postMessage({ia:'axes',a:a},'*')}catch(e){}};window.addEventListener('error',function(e){parent.postMessage({ia:'simerror',m:String(e.message)},'*')});(function(){var applying=false,Q='input,select,textarea,button';function els(){return Array.prototype.slice.call(document.querySelectorAll(Q));}function isCk(e){return e.type==='checkbox'||e.type==='radio';}function val(e){return isCk(e)?e.checked:e.value;}function send(m){try{parent.postMessage(m,'*')}catch(x){}}document.addEventListener('input',function(e){if(applying)return;var i=els().indexOf(e.target);if(i>=0&&e.target.tagName!=='BUTTON')send({ia:'ctl',i:i,v:val(e.target)});},true);document.addEventListener('change',function(e){if(applying)return;var i=els().indexOf(e.target);if(i>=0&&e.target.tagName!=='BUTTON'&&e.target.tagName!=='INPUT')send({ia:'ctl',i:i,v:val(e.target)});},true);document.addEventListener('click',function(e){if(applying)return;var b=e.target.closest&&e.target.closest('button');if(!b)return;var i=els().indexOf(b);if(i>=0)send({ia:'click',i:i});},true);window.addEventListener('message',function(m){var d=m.data;if(!d||(d.ia!=='set'&&d.ia!=='click'))return;var e=els()[d.i];if(!e)return;applying=true;try{if(d.ia==='click'){e.click();}else{if(isCk(e))e.checked=!!d.v;else e.value=d.v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));}}finally{applying=false;}});})();</script>`;
  html = /<\/body>/i.test(html) ? html.replace(/<\/body>/i, SIM_THEME + '</body>') : html + SIM_THEME;
  const both = shim + SIM_WATCHDOG;
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (m) => m + both);
  return both + html;
}

// Everything a generated sim can be failed on without running it. A problem caught here costs no
// browser run and no quota, and it lands in the same repair prompt as the ones only a browser can
// see, so the rounds that remain are spent on things only running can prove. Every rule below is
// deliberately narrow: a false problem sends a working sim into repair, which is its own cost.
export function simSourceProblems(html, prev = '') {
  const out = [];
  const src = String(html || '');
  // 1. The check is shape-aware. A sim that draws a plot must declare its axes: the titles with
  // units and the tick values it draws. A sim that draws something that is not a plot - a tree, a
  // diagram, a circuit, a cell, an algorithm stepping through states - has no axes to declare, and
  // demanding them refused five correct drawings in a row on a binary-search-tree lesson. For those
  // the requirement is that the student can read something that changes: a labelled drawing or a
  // text readout, plus a control. No canvas, no visible output and an endless loop stay refused,
  // because those are dead boxes rather than badly shaped sims.
  const calls = /(^|[^.\w])axes\s*\(/;
  const hasRangeInput = /<input[^>]*type\s*=\s*["']?range/i.test(src);
  const plotSignal = /(^|[^.\w])(?:plot|chart|series|bars|line|scatter|curve)\s*\(/i.test(src);
  const isPlot = calls.test(src) || plotSignal;
  if (!calls.test(src) && isPlot) out.push('the simulation draws a plot but never calls the provided axes({xlabel, ylabel, xticks, yticks}) function, so it has no declared axis titles or tick values');
  if (!isPlot) {
    // Something a student can read: text the sim writes, labels it draws, or an accessible label on
    // the drawing itself. A control alone is not enough; a drawing with no labels teaches nothing.
    const readable = /\bfillText\s*\(|\btextContent\s*=|\binnerText\s*=|\binnerHTML\s*=|aria-label\s*=|role\s*=\s*["']?img|<label/i.test(src);
    if (!readable) out.push('the simulation draws no labelled output: it needs a text readout or labelled parts the student can read, not just a picture');
  }
  const call = src.match(/(^|[^.\w])axes\s*\(\s*\{([\s\S]{0,400}?)\}\s*\)/);
  if (call) {
    const keys = call[2];
    if (!/xlabel\s*:/.test(keys) || !/ylabel\s*:/.test(keys)) out.push('axes() must be called with xlabel and ylabel, the axis titles with their units');
    if (!/xticks\s*:/.test(keys) || !/yticks\s*:/.test(keys)) out.push('axes() must be called with xticks and yticks, the tick values you draw');
  }
  // 1b. A simulation that runs on its own never finishes. The browser check kills it after its time
  // limit, which costs a whole round and gives the model nothing to act on; these shapes are refused
  // here, with the reason, so the next round can fix it.
  const ownJs = (src.match(/<script[^>]*>([\s\S]*?)<\/script>/gi) || []).filter((b) => !/__iaClamp/.test(b)).join('\n');
  if (/\bwhile\s*\(\s*(?:true|1)\s*\)/i.test(ownJs) || /\bfor\s*\(\s*;\s*;\s*\)/i.test(ownJs)) out.push('the simulation runs an unbounded loop (while(true) or for(;;)), which never finishes: drive it with explicit steps or a fixed, finite count instead');
  if (/\bsetInterval\s*\(/i.test(ownJs)) out.push('the simulation uses setInterval, a timer that runs on its own: advance the state one step per user action, or a fixed, finite number of steps');
  if (/\brequestAnimationFrame\s*\(/i.test(ownJs) && !/(?:frames?|ticks?|steps?|count|n)\w*(?:\+\+)?\s*(?:<|<=)\s*\d+/i.test(ownJs)) out.push('the simulation schedules animation frames without a bounded counter, so it never finishes: advance one tick per user action or stop after a fixed number of frames, and a simulation that never finishes is a failed build');
  // 1c. A loop whose condition nothing in its body changes never ends, and 1b does not see it
  // because it is not written as while(true). Two shapes are refused: a while, or a for with an empty
  // update clause, whose condition names nothing the body advances; and a for..of / for..in whose body
  // grows the collection it is walking. A loop that does change its condition is left alone, because
  // a sim with no loops at all is a worse sim.
  const MUT = /(?:^|[^.\w$])ID\s*(?:[-+*/%]|\*\*)?=(?!=)|(?:\+\+|--)\s*ID\b|\bID\s*(?:\+\+|--)|\bID\s*\.\s*(?:push|pop|shift|unshift|splice|set|delete|add|clear|fill|sort|reverse)\s*\(/;
  const changedIn = (id, body) => {
    const esc = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(MUT.source.replace(/ID/g, esc)).test(body);
  };
  const idsIn = (expr) => Array.from(new Set(String(expr).match(/[A-Za-z_$][\w$]*/g) || [])).filter((w) => !/^(?:true|false|null|undefined|typeof|this|window|document|Math|Number|String|length)$/.test(w));
  const loopProblems = (js) => {
    const out2 = [];
    let m;
    const w = /\bwhile\s*\(([^)]*(?:\([^)]*\)[^)]*)*)\)\s*\{/g;
    while ((m = w.exec(js))) {
      const body = js.slice(m.index + m[0].length, m.index + m[0].length + 1200);
      const ids = idsIn(m[1]);
      if (ids.length && !ids.some((id) => changedIn(id, body))) out2.push(m[1].trim().slice(0, 60));
    }
    const f = /\bfor\s*\(([^;]*);([^;]*);\s*\)\s*\{/g;
    while ((m = f.exec(js))) {
      const body = js.slice(m.index + m[0].length, m.index + m[0].length + 1200);
      const ids = idsIn(m[2]);
      if (ids.length && !ids.some((id) => changedIn(id, body))) out2.push(m[2].trim().slice(0, 60));
    }
    const fo = /\bfor\s*\(\s*(?:const|let|var)\s+[\w$]+\s+(?:of|in)\s+([\w$.]+)\s*\)\s*\{/g;
    while ((m = fo.exec(js))) {
      const body = js.slice(m.index + m[0].length, m.index + m[0].length + 1200);
      if (changedIn(m[1].split('.').pop(), body)) out2.push(m[1].trim().slice(0, 60));
    }
    return out2;
  };
  const stuck = loopProblems(ownJs);
  if (stuck.length) out.push('the simulation has a loop that never ends: the loop condition (' + stuck[0] + ') names nothing the loop body changes, so drive the state one step per user action or with a fixed, finite count; a simulation that never finishes is a failed build');
  // 2. The page above the frame already prints the student task.
  if (/>[^<]*(your task|\u0906\u092a\u0915\u093e \u0915\u093e\u092e)/i.test(src)) out.push('the simulation repeats the student task, which the page already prints above it');
  // 3. Self-contained: nothing fetched, no fonts, no images by URL.
  if (/(?:src|href)\s*=\s*["']\s*(?:https?:)?\/\//i.test(src) || /@import\s+url\(\s*["']?\s*(?:https?:)?\/\//i.test(src)) out.push('the simulation loads an external resource; it must be self-contained, with no CDN, font or image by URL');
  // 4. report() is provided by the page; defining it here loses the teacher's view of the student.
  // Only the sim's own scripts count: the page's shim defines report(), so an html that already
  // carries the shim would otherwise look like the sim defining it.
  const ownScripts = (src.match(/<script[^>]*>[\s\S]*?<\/script>/gi) || []).filter((b) => !/__iaClamp/.test(b));
  // A guarded fallback is not the sim taking report() over: `if (typeof report !== 'function')` is
  // what makes the same file work when it is opened on its own, and it still calls the page's
  // report whenever the page provides one. Only an unguarded definition is the failure this rule is
  // for, so each definition is judged by what sits immediately before it.
  const definesReport = (b) => {
    const re = /function\s+report\s*\(|window\.report\s*=|(?:^|[^.\w])report\s*=\s*(?:function|\()/g;
    let m;
    while ((m = re.exec(b))) {
      const before = b.slice(Math.max(0, m.index - 160), m.index);
      if (!/typeof\s+(?:window\.)?report/.test(before)) return true;
    }
    return false;
  };
  // A self-defined report() shadows the page's helper inside the sim's own frame. It costs the
  // teacher the exploration feed, but it cannot break the page, and rejecting it failed every round
  // on sims that were otherwise correct. It is logged, not treated as a build failure.
  // A helper named report() shadows the page hook, and the helper that shadows it usually calls
  // itself: the Ohm's law sim shipped `function report(name,val){ if(typeof report==='function')
  // report(name,val) }`, which recursed until the stack blew and took the whole sim down. Logging it
  // was not enough; it is refused now, by name, because a browser cannot catch it without crashing.
  if (ownScripts.some(definesReport)) out.push('the sim defines its own function report(), which is the page hook of the same name: it shadows it, calls itself, and the page dies with a stack overflow. Name the helper something else, such as say().');
  for (const hook of ['axes', 'shape']) {
    if (new RegExp('function\\s+' + hook + '\\s*\\(', 'i').test(src)) out.push('the sim defines its own function ' + hook + '(), which is the page hook of the same name; name the helper something else so the hook still works.');
  }
  // 5. There must be something to draw on and something to use.
  if (!/<canvas/i.test(src) && !/<svg/i.test(src)) out.push('the simulation has no canvas and no svg, so there is nothing to draw on');
  // Controls can be created by the sim's own script instead of written in markup, and a sim whose
  // controls are made with createElement is not a sim with nothing to use. The browser check judges
  // whether those controls actually do something, so the markup test only fails a sim that has no
  // control in either place.
  const controlInMarkup = /<input[^>]*type\s*=\s*["']?range|<button|<select/i.test(src);
  const controlInScript = /createElement\s*\(\s*["'](button|input|select)/i.test(src);
  if (!controlInMarkup && !controlInScript) out.push('the simulation has no slider, button or select, so the student has nothing to use');
  // 6. Declared height against the frame. Only the numbers written in the file, never a guess:
  // the canvas height plus one control row per range input plus a title and readout allowance.
  // It fires only when those alone already exceed the 620px frame, so a short sim is never
  // sent to repair on an estimate.
  const cvH = (src.match(/<canvas[^>]*height\s*=\s*["']?(\d{2,4})/i) || [])[1]
    || (src.match(/canvas[^{]*\{[^}]*height\s*:\s*(\d{2,4})px/i) || [])[1];
  const rows = (src.match(/<input[^>]*type\s*=\s*["']?range/gi) || []).length;
  if (cvH && Number(cvH) + rows * 44 + 70 > 620) out.push('the simulation declares a ' + cvH + 'px canvas with ' + rows + ' slider row(s), which comes to about ' + (Number(cvH) + rows * 44 + 70) + 'px: it will not fit the 620px frame without scrolling, so its lower part (often the axis labels) is cut off');
  return out;
}

// Sims get more rounds than other blocks because only a browser can prove liveness, and the
// source gate above has already taken the cheap failures out. Failing closed is unchanged: a sim
// that still has problems after the last round is never shipped.
// Two rounds, not five. The browser used to decide each round, so five rounds bought five chances to
// pass it; now the browser is off the path and the static gates (no canvas, no axes, an unbounded
// loop, a repeated id) are what drive the repair, so the extra rounds bought nothing but model calls.
const SIM_ROUNDS = Number(process.env.IA_SIM_ROUNDS || 2);

// Liveness is not correctness: a sim can run perfectly and still contradict the number the question
// grades against. Ask the sim where the quantity peaks and compare it with the keyed option. The
// result is only ever reported to the teacher, never used to move a key or edit a sim.
export async function keyCheckFor(block, lesson, html) {
  const cands = (lesson.blocks || []).filter((b) => b.type === 'question' && (!b.concept || b.concept === block.concept));
  for (const q of cands) {
    const keyed = keyedFromQuestion(q);
    if (!keyed) continue;
    try {
      const res = await checkSimKey(wrapSim(html), keyed);
      const note = (res.problems || []).join(' ');
      if (note) console.warn('[simkey]', q.id, note);
      return { qid: q.id, note };
    } catch (e) { console.warn('[simkey] could not run for', q.id, e.message); return null; }
  }
  return null;
}

// The fast path: ask for a compact spec (a few hundred tokens), not a whole HTML document, and draw
// it with code we own. The spec is generated fresh for this topic every time, so the content is new;
// what is bounded is the shape, not the lesson. Freeform HTML stays reachable and stays the fallback
// for any interaction a spec cannot express, so this never becomes the only way a sim can exist.
export const SPEC_SYSTEM = `You describe ONE interactive school simulation as a compact JSON object, no prose.

Three fields are required on a plot and are checked before the picture is drawn. "var" is the slider's symbol in the relation (usually "x"). "trig" is "deg" or "rad" and says which convention your sin, cos and tan are written in: a wave over a range like 0 to 6.3 is in radians, and leaving it out means the renderer reads degrees and the wave you drew flattens into a line. "expect" is the one shape the picture is meant to show, and it must be the shape the task asks for: "increase", "decrease", "peak", "saturate" (it rises then flattens) or "oscillate". A task that asks which value is best needs "peak", and a curve that only rises will be refused for it. A task that asks where something stops rising needs "saturate", and a curve still climbing at the end of the range will be refused. State the shape honestly rather than what the topic sounds like: the gate measures the curve across the whole slider range and rejects a claim the picture does not show.
Return ONLY JSON with this shape:
{"type":"plot|motion|bars|meet|grow|table","title":string,"task":one short line telling the student what to move and what to notice,
"x":{"label":string,"unit":string,"min":number,"max":number,"step":number,"value":number},
"params":[{"name":string,"label":string,"unit":string,"min":number,"max":number,"step":number,"value":number}],
"expr":string,"plot":{"xlabel":string,"ylabel":string},"readout":[{"label":string,"expr":string,"unit":string}]}
For type "bars" use "bars":[{"label":string,"expr":string,"unit":string}] instead of expr.
For type "meet" the idea is two straight lines crossing on a quantity-and-price picture, with one slider that moves a line so the crossing moves. Use it whenever the concept is an equilibrium, a balance, or two forces meeting (supply meeting demand, a market clearing, two rates balancing). You give four numbers and nothing else: each line's price at the left edge of the quantity axis and at its right edge. Do not write a slope, an intercept, an equilibrium price or an equilibrium quantity: the renderer derives all of them from your four prices, and a wrong one of them is the usual reason a meet sim does not work. The fields are exactly these and no others: type "meet", kind "supply-demand", title, task (one sentence telling the student to move the slider and what to watch), x {label, unit, min, max, step, value} for the quantity axis, y {label, unit, min, max} for the price axis, lines with exactly two entries {name, role, atMin, atMax} where role is "demand" or "supply" and atMin/atMax are that line's price at x.min and at x.max, shift {line, by, min, max, step, value} where line is the exact name of one of your two lines and by is "price" or "quantity", and readout, any of "equilibriumPrice", "equilibriumQuantity", "demandSlope", "supplySlope". The four prices below are illustrative: copy the SHAPE exactly, and never copy the numbers. Choose prices that suit this topic's own market - a cup of tea in rupees is tens, not nineties, and the quantities must match the units the lesson uses. A spec whose four prices are the example's is refused by name. Here is a complete valid meet spec for a market-equilibrium topic, copy its shape exactly: {"type":"meet","kind":"supply-demand","title":"Where the price settles","task":"Move the demand shift. What happens to the price and the quantity?","x":{"label":"Quantity","unit":"units","min":0,"max":100,"step":1,"value":50},"y":{"label":"Price","unit":"Rs","min":0,"max":100},"lines":[{"name":"Demand","role":"demand","atMin":90,"atMax":10},{"name":"Supply","role":"supply","atMin":20,"atMax":60}],"shift":{"line":"Demand","by":"price","min":-20,"max":20,"step":5,"value":0},"readout":["equilibriumPrice","equilibriumQuantity"]}. In that example demand falls from 90 to 10 and supply rises from 20 to 60, so the lines cross inside the box at 58.3 units and a price of 43.3, and moving the shift from -20 to +20 walks the crossing from (41.7, 36.7) to (75.0, 50.0), so the student watches the meeting point travel. What makes a meet spec wrong, and the message you get back: the demand line is flat, so the price does not respond at all -> demand must fall, atMin greater than atMax; the supply line falls as quantity rises -> supply must rise, atMin less than atMax; the two lines meet at quantity 150 on an axis of 0-100, so the student never sees them cross -> pick prices that cross near the middle of the axis; a line gives prices outside the price axis -> every one of your four numbers is a price on the price axis; with the shift at its top the lines meet outside the box -> the lines must still cross inside the box at both ends of the shift range, not only at its default; the shift moves a name that is not one of the lines -> shift.line is the exact name you gave one of the two lines.  The crossing is computed and drawn. Here is a complete valid "meet" spec for a market-equilibrium topic, copy its shape exactly: {"type":"meet","title":"Market equilibrium at a coffee stall","task":"Move the demand slider and watch the price where the two lines cross.","x":{"name":"demand","label":"Highest price buyers will pay","unit":"rupees","min":70,"max":150,"step":5,"value":130},"params":[{"name":"supply","label":"Lowest price sellers accept","unit":"rupees","min":10,"max":50,"step":5,"value":30}],"expr":"x","plot":{"xlabel":"Cups per day","ylabel":"Price per cup (rupees)"},"meet":{"demandSlope":1,"supplySlope":1.5,"qmax":120,"pmax":160},"shade":true}. Rules for meet, every one of them checked before the sim is served: both slopes are positive numbers; the demand intercept (the x slider) is above the supply intercept (params[0]) at every slider position, so x.min must be greater than params[0].max; the crossing (x minus params[0]) divided by (demandSlope plus supplySlope) is positive and smaller than qmax, at both ends of the slider; qmax and pmax are large enough to hold the crossing and the two curves. Inside expr the only variable is x, the slider, plus the param names you declared: there is no p, no demand_intercept, no price, and nothing else exists.
For "meet" and "grow" the renderer computes the readouts itself (the crossing, the node count), so leave "readout" out.
For type "grow" the idea is a structure that grows: x is the value to insert, and "grow":{"kind":"bst","start":[numbers]} seeds it. Use it for a tree, a sorted structure, a heap, anything where inserting a value puts it somewhere for a reason.
For type "motion" use "motion":{"xt":string,"yt":string,"tmax":string}, where tmax is the total time in seconds and MUST be a positive number: a motion with no positive duration draws nothing and is refused before it reaches the student. If the lesson asks how a rate or a quantity changes with a control, use type "plot", not motion.
For type "table" the idea is a grid of numbers the student edits, where the numbers interact: a payoff matrix. Use it whenever the concept is a table, a matrix or outcomes that depend on two choices, and NEVER use a plot for those. Return ONLY the matrix: {"type":"table","title":string,"task":one short line telling the student what to look for,"rows":[row labels],"cols":[column labels],"cells":[{"r":0,"c":0,"a":row player payoff,"b":column player payoff}, ... one object for every square, addressed by row and column index],"readout":["best","nash"]} where readout is a list of names the renderer knows: best, nash, dominant. a is what the row player gets, b what the column player gets; every number written out in full, never a placeholder such as x or n. There is no expression field and no way to name a label: the renderer derives the best replies and the equilibrium from your numbers. Here is a complete valid prisoner\u2019s dilemma, copy its shape exactly: {"type":"table","title":"Prisoner\u2019s dilemma","task":"Each prisoner chooses without talking to the other. Where do both end up?","rows":["Confess","Stay silent"],"cols":["Confess","Stay silent"],"cells":[{"r":0,"c":0,"a":-3,"b":-3},{"r":0,"c":1,"a":0,"b":-10},{"r":1,"c":0,"a":-10,"b":0},{"r":1,"c":1,"a":-1,"b":-1}],"readout":["best","nash"]}. A symmetric game must be seeded symmetric: the same outcome pays both players the same number. A table has no slider and no control other than its own cells: its task line may refer only to the cells and what they show, never to a slider, a button or a control of any kind. Do not include "x" or "expr" for a table. Expressions use only + - * / ^ ( ) numbers, sin cos tan sqrt abs log pi, the variable x for the slider, and the param names. Trig is in DEGREES and returns a ratio. There is NO inverse trig (no asin, acos, atan), no exp, no ln, no log10, no min/max. If the quantity the lesson asks about needs an inverse function (an angle of refraction from Snell's law, for example), do not use it: plot the quantity you can compute directly, such as the sine of that angle, and label the axis with exactly what is plotted.
The task line may name ONLY a control this spec actually has: the slider in x, one of the params, or a cell of a table. Never tell the student to move a slider the shape does not have. For a surplus, deadweight-loss or market-equilibrium topic use type "meet": the areas above and below the crossing price are drawn and labelled, and the readouts give the two surpluses. Rules: the default value must NOT be the answer to the lesson question; readouts must show the quantity the lesson asks about; axis labels carry units; the relation must be the correct physics or maths for the topic.`;
// The renderer's expression grammar, checked before anything is drawn. The model reached for asin()
// on four of six topics, the renderer returned null for every point, and the student got a blank
// plot: the browser check called that "changed nothing that the student can see" and was right.
// A function the renderer does not have has to be caught here, not discovered by a student.
const EXPR_FUNCS = new Set(['sin', 'cos', 'tan', 'sqrt', 'abs', 'log']);
const EXPR_NAMES = new Set(['pi', 'e']);
function evalExpr(src, vars) {
  const tk = String(src).replace(/\u03c0/g, ' pi ').replace(/\u221a/g, ' sqrt ').replace(/\u00b2/g, '^2').replace(/\u00b3/g, '^3')
    .match(/\d+\.?\d*|[A-Za-z_][A-Za-z_0-9]*|[+\-*/^(),]/g) || [];
  let p = 0; const deg = Math.PI / 180;
  const ex = () => { let v = tm(); while (tk[p] === '+' || tk[p] === '-') { const o = tk[p++]; const r = tm(); if (v === null || r === null) return null; v = o === '+' ? v + r : v - r; } return v; };
  const tm = () => { let v = pw(); while (tk[p] === '*' || tk[p] === '/') { const o = tk[p++]; const r = pw(); if (v === null || r === null) return null; v = o === '*' ? v * r : (r === 0 ? null : v / r); } return v; };
  const pw = () => { const b = pr(); if (tk[p] === '^') { p++; const e = un(); if (b === null || e === null) return null; return Math.pow(b, e); } return b; };
  const un = () => { if (tk[p] === '-') { p++; const v = un(); return v === null ? null : -v; } return pw(); };
  const pr = () => {
    const t = tk[p]; if (t === undefined) return null;
    if (/^\d/.test(t)) { p++; return Number(t); }
    if (t === '(') { p++; const v = ex(); if (tk[p] === ')') p++; else return null; return v; }
    if (/^[A-Za-z_]/.test(t)) {
      p++;
      if (tk[p] === '(') {
        p++; const a = ex(); if (tk[p] === ')') p++; else return null; if (a === null) return null;
        if (t === 'sin') return Math.sin(a * deg); if (t === 'cos') return Math.cos(a * deg); if (t === 'tan') return Math.tan(a * deg);
        if (t === 'sqrt') return Math.sqrt(a); if (t === 'abs') return Math.abs(a); if (t === 'log') return Math.log(a);
        return null;
      }
      if (t === 'pi') return Math.PI; if (t === 'e') return Math.E;
      const v = vars[t]; return (typeof v === 'number' && isFinite(v)) ? v : null;
    }
    return null;
  };
  const v = ex();
  return (typeof v === 'number' && isFinite(v)) ? v : null;
}
function exprProblems(src, vars, what) {
  const out = [];
  const ids = String(src || '').match(/[A-Za-z_][A-Za-z_0-9]*/g) || [];
  const unknown = [...new Set(ids)].filter((n) => !(n in vars) && !EXPR_FUNCS.has(n) && !EXPR_NAMES.has(n));
  if (unknown.length) out.push(what + ' uses ' + unknown.join(', ') + ', which the renderer does not have; only sin cos tan sqrt abs log pi and the slider/param names exist');
  return out;
}
export function specProblems(spec) {
  const out = [];
  if (!spec || typeof spec !== 'object') return ['no spec'];
  if (!['plot', 'motion', 'bars', 'meet', 'grow', 'table'].includes(spec.type)) out.push('type must be plot, motion, bars, meet, grow or table');
  if (!spec.title) out.push('no title');
  if (!spec.task) out.push('no task line');
  // A table has no slider: its cells are the controls, so the plot rules do not apply to it.
  if (spec.type === 'table') {
    // The table has its own schema, gate and solver (lib/tablespec.mjs, taken as written): a flat list
    // of {r,c,a,b} with numbers only, and a readout that is a name the renderer can compute. Every
    // failure this shape hit live - zeros, a label where a value belongs, a nested grid with an "x" -
    // is rejected there by name instead of by a rule written here.
    out.push(...validateTable(spec));
    const tc = checkPayoffTable(spec);
    out.push(...(tc.problems || []));
    if (tc.warnings && tc.warnings.length) console.warn('[table]', tc.warnings.join(' | '));
    return [...new Set(out)];
  }
  if (!spec.x || typeof spec.x.min !== 'number' || typeof spec.x.max !== 'number') out.push('x control needs min and max numbers');
  if (spec.type === 'bars') { if (!Array.isArray(spec.bars) || !spec.bars.length) out.push('bars type needs a bars list'); }
  else if (spec.type === 'meet') {
    // Four prices, no slopes: the shape itself is the fix for the failure that shipped a lesson with
    // no sim at all. The model gives each line's price at the left and right edge of the quantity
    // axis; lib/meetspec.mjs derives the slope, the intercept and the crossing, and rejects every way
    // the picture can teach nothing - a flat line, a line pointing the wrong way, a crossing outside
    // the box, and a crossing that leaves the box at either end of the shift range.
    const mc = checkMeet(spec);
    out.push(...mc.problems.map((p) => p.msg));
    for (const w of mc.warnings) console.warn('[meet]', w.msg);
  } else if (spec.type === 'grow') {
    const g = spec.grow || {};
    if (g.kind && g.kind !== 'bst') out.push('grow type only draws a binary search tree (kind bst)');
    if (g.start && !Array.isArray(g.start)) out.push('grow start must be a list of numbers');
  }
  else if (!spec.expr) out.push('no expr');
  const vars = { x: Number((spec.x || {}).value || (spec.x || {}).min || 0) };
  for (const p of (spec.params || [])) if (p && p.name) vars[p.name] = Number(p.value);
  if (spec.expr) out.push(...exprProblems(spec.expr, vars, 'the plot expression'));
  // The meet and grow renderers compute their own readouts (the crossing, the node count), so a model
  // that writes expressions for them is describing the same number twice. Their expressions are not
  // used and must not be judged: refusing them threw away two working specs in a row.
  if (spec.type !== 'meet' && spec.type !== 'grow') {
    for (const r of (spec.readout || [])) {
      if (!r || !r.expr) continue;
      out.push(...exprProblems(r.expr, vars, 'the readout "' + (r.label || '') + '"'));
    }
  }
  for (const b of (spec.bars || [])) {
    if (!b || !b.expr) continue;
    out.push(...exprProblems(b.expr, vars, 'the bar "' + (b.label || '') + '"'));
  }
  // The grammar above says whether the renderer can compute the expression. This says whether the
  // relation means anything: it samples the curve across the whole slider range and refuses a spec
  // that draws perfectly and teaches nonsense (holes, a flat line, a negative count, a default
  // parked at the end of its range). No model, no browser, about a millisecond. It never replaces
  // the browser check: it is the cheap gate in front of the draw, and its reason goes into the same
  // single repair attempt, which is the whole point of catching it here.
  const sanity = checkSpec(spec);
  out.push(...(sanity.problems || []));
  // The plot gate adds what the sanity pass cannot see: whether the picture shows the shape the task
  // asks for. It measures the curve over the whole slider range, so a curve that is still climbing
  // when the task asks for a plateau, or a wave written in radians and read as degrees, is caught
  // here rather than by a student. Deterministic: no model, no browser.
  // Units, before anything else: a quantity wearing a word that is not a unit is wrong whatever shape
  // the picture takes, and a live lesson shipped three of them ("50.00 water") because nothing looked.
  if (spec && typeof spec === 'object') out.push(...checkUnits(spec));
  if (spec && spec.type === 'plot') {
    const g = checkPlot(spec);
    out.push(...((g.problems || []).map((p) => (typeof p === 'string' ? p : (p && p.msg) || String(p)))));
    if (g.warnings && g.warnings.length) console.warn('[plot]', g.warnings.map((w) => (w && w.msg) || String(w)).join(' | '));
  }
  if (sanity.warnings && sanity.warnings.length) console.warn('[spec]', sanity.warnings.join(' | '));
  return [...new Set(out)];
}
// The quantities a lesson already names, so the spec model is handed its own symbols instead of
// inventing pmax, q0 or n0. A model that is told which symbols exist uses those; a model told only
// "declare your constants" invents a name and forgets to declare it, which is what the gate kept
// catching. This reads the lesson's own words: symbols defined in an equation (P = 22.5, Qd = 200),
// and numbers with a unit ("87.5 units", "22.5 rupees").
export function lessonSymbols(lesson, block) {
  const text = [
    block && block.title, block && block.goal, block && typeof block.spec === 'string' ? block.spec : '',
    ...(lesson && lesson.concepts ? lesson.concepts.map((c) => [c.name, c.reteach && c.reteach.body].filter(Boolean).join('. ')) : []),
    ...((lesson && lesson.blocks) || []).filter((b) => b && (b.type === 'text' || b.type === 'worked_example')).map((b) => [b.heading, b.body, b.setup, b.result, ...(Array.isArray(b.steps) ? b.steps : [])].filter(Boolean).join(' ')),
  ].filter(Boolean).join('\n');
  const syms = new Map(), units = new Map();
  for (const m of text.matchAll(/\b([A-Za-z][A-Za-z_]{0,11})\s*=\s*[-0-9(]/g)) {
    const k = m[1];
    if (/^(the|and|or|if|so|then|is|are|was|were|of|to|in|on|for|with|by|from|at|it|this|that)$/i.test(k)) continue;
    syms.set(k, (syms.get(k) || 0) + 1);
  }
  for (const m of text.matchAll(/([0-9]+(?:\.[0-9]+)?)\s*([A-Za-z%°][A-Za-z%°/]{0,14})/g)) {
    const u = m[2];
    if (/^(and|or|the|of|to|in|on|for|with|by|from|at|if|so|then|is|are|was|were|a|an)$/i.test(u)) continue;
    units.set(u, (units.get(u) || 0) + 1);
  }
  return { symbols: [...syms.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map((x) => x[0]), units: [...units.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map((x) => x[0]) };
}

// The lane says what the picture has to be, and the spec is what actually gets drawn. Nothing compared
// the two: a tea lesson was routed to the crossing lane, the model answered with a one-curve plot, every
// check passed and the student got a single line on a lesson about two forces meeting. This is the
// comparison, and it is deliberately about shape only - whether the spec can be drawn is specProblems'
// job, and this cannot rescue a bad spec, only refuse a spec that is the wrong kind of picture.
export function shapeProblemsFor(shape, spec) {
  if (!spec || !shape) return [];
  const type = String(spec.type || 'unknown');
  if (shape === 'meet' && type !== 'meet') return ['the concept is two forces meeting, but the spec draws a ' + type + ' with one curve: it needs type "meet", both lines and their crossing'];
  if (shape === 'grow' && type !== 'grow') return ['the concept is a structure that grows, but the spec draws a ' + type + ' instead of type "grow"'];
  if (shape === 'table' && type !== 'table') return ['the concept is a grid of interacting numbers, but the spec draws a ' + type + ' instead of type "table"'];
  return [];
}

export async function buildSpecSim(block, lesson) {
  const t0 = Date.now();
  // The lesson's own symbols are handed over as the vocabulary for the relation. The declaration rule
  // stays where it belongs, as the check, and this is the input that makes it easy to satisfy.
  const sym = lessonSymbols(lesson, block);
  const vocab = (sym.symbols.length || sym.units.length)
    ? `\nThe lesson's own quantities are: ${sym.symbols.join(', ') || 'none named as equations'}${sym.units.length ? '; its units are ' + sym.units.join(', ') : ''}. Use these names where they fit, and declare every one you use in params with a min, max, step and value. Do not invent a symbol that is not in this list and is not a parameter you declared.`
    : '\nDeclare every constant you use in params with a min, max, step and value; an undeclared symbol is refused.';
  const user = `Topic: ${lesson.title || ''}\nLevel: ${lesson.level || ''}\nConcept: ${block.title || ''}\nWhat the sim must show: ${block.spec || block.goal || ''}${vocab}`;
  const { text, model } = await chat([{ role: 'system', content: SPEC_SYSTEM }, { role: 'user', content: user }], { max_tokens: 500, temperature: 0.2, models: SIMM, kind: 'sim' });
  let spec, bad = ['no attempt made'], text2 = text, model2 = model;
  for (let round = 0; round < 2; round++) {
    try { spec = extractJson(text2); } catch (e) { bad = ['the spec was not JSON: ' + e.message]; spec = null; }
    bad = spec ? specProblems(spec).concat(shapeProblemsFor(specShape(block, lesson), spec)) : bad;
    if (!bad.length) break;
    if (round === 0) {
      // One retry with the reason: a spec that cannot be drawn is cheap to fix and expensive to ship.
      const again = await chat([{ role: 'system', content: SPEC_SYSTEM }, { role: 'user', content: user + '\n\nYour previous answer was rejected: ' + bad.join('; ') + '. Return a corrected JSON object only.' }], { max_tokens: 500, temperature: 0.2, models: SIMM, kind: 'sim' });
      text2 = again.text; model2 = again.model;
    }
  }
  if (bad.length) return { problems: bad, ms: Date.now() - t0, model: model2, spec };
  const html = renderSim(spec);
  // The static source rules are written for model-written markup and both misfire on the renderer:
  // it creates its sliders at runtime (so no <input> is in the source) and it carries a report shim
  // so the page also opens on its own. Neither is a defect in the output, and the rule that decides
  // is the browser check, which still has to pass before the gate serves the sim.
  return { html, spec, problems: [], ms: Date.now() - t0, model: model2, attempts: 2 };
}

// Which generator gets this concept. The spec renderer draws one continuous quantity against a
// control; a lock state machine forced into it becomes a straight line with seven sliders labelled
// "commit T1", which passes the check and teaches nothing. So the choice is made from the concept
// BEFORE anything is generated, never by trying the spec path to see whether it passes: passing is
// not evidence of teaching. It needs a positive signal to take the spec path, and an ambiguous
// concept goes to freeform, because a wrong freeform sim fails the check and gets repaired while a
// wrong spec sim passes it.
const SPEC_SIGNAL = /against|as (the |its )?[a-z ]{0,24}(increases|rises|grows|decreases|changes|varies)|relationship between|proportional|rate of|varies with|changes with|curve|graph of|how .* changes/i;
const STATE_SIGNAL = /button|click|press|select|choose|match|order the|sequence|one step at a time|state machine|queue|stack|lock|deadlock|transaction|timeline|drag|label the|turn|whose turn|decide which|sort/i;
// A topic with a process needs a sim block. The model decides whether to include one, and for
// "transactions and concurrency" it decided not to, so the lesson shipped with no simulation at all
// and the routing never got a say. One retry only: if the second attempt also comes back without a
// sim the build completes and the lesson says so plainly, because failing the build helps nobody and
// pretending helps less. The topics that ask and do not get one are logged, because that list is what
// says whether the lesson stage can be trusted.
// A lesson with no interactive part is not finished, whatever its blocks look like. The model decides
// whether to include a sim block and sometimes does not: a fresh Ohm's law lesson shipped Ready with a
// clean row, a 10 ms sims stage and nothing to run. The shape router already knows how to pick a shape
// from a title, so presence does not have to depend on the model volunteering one. A missing sim block
// is added here, for the concept the shapes fit best, and the sims stage builds it like any other.
// A heading that repeats the first sentence of its own body makes a whole page look generated.
// Drop the heading when the two say the same thing; the body still reads on its own.
export function dropRepeatedHeadings(lesson) {
  const norm = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9\u0900-\u097f ]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/\.$/, '');
  for (const b of (lesson && lesson.blocks) || []) {
    if (!b || b.type !== 'text' || !b.heading) continue;
    const h = norm(b.heading), body = norm(b.body);
    if (!h) continue;
    // Only an exact repeat counts. "The wall" over "The wall is stiff..." is a heading doing its job.
    if (body === h || h === norm(String(b.body || '').split(/(?<=[.!?])\s+/)[0])) b.heading = '';
  }
  return lesson;
}

// A lesson must not teach the same section twice. The elasticity lesson shipped two text blocks,
// "Price elasticity of demand" and "Price Elasticity of Demand", with the same opening paragraphs: the
// model wrote the section twice in one plan, and the bank's dedupe pass covers questions only. Two
// blocks are the same section when their openings say the same thing; the longer one stays, because a
// truncated second copy is the one that loses content.
export function dropDuplicateSections(lesson) {
  const l = lesson || {};
  const blocks = Array.isArray(l.blocks) ? l.blocks : [];
  const norm = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9\u0900-\u097f ]+/g, ' ').replace(/\s+/g, ' ').trim();
  // 120 characters, not more: the two copies of this section agree for the first two lines and then
  // diverge in wording, so a longer slice understates how alike they are.
  const open = (b) => norm(b && b.body).slice(0, 120);
  const keep = [];
  const dropped = [];
  for (const b of blocks) {
    if (!b || b.type !== 'text') { keep.push(b); continue; }
    const o = open(b);
    if (!o) { keep.push(b); continue; }
    // The concept does NOT have to match. The duplicate this was written for shipped under two
    // different concept names ("Price elasticity of demand" and "Midpoint method for elasticity")
    // with the same opening paragraphs: the model wrote one section twice, not two similar ones.
    const twin = keep.find((k) => k && k.type === 'text' && (open(k) === o || containment(o, open(k)) >= 0.85));
    if (!twin) { keep.push(b); continue; }
    const bLen = String(b.body || '').length, kLen = String(twin.body || '').length;
    if (bLen > kLen) { const at = keep.indexOf(twin); keep[at] = b; dropped.push(kLen); }
    else dropped.push(bLen);
  }
  if (dropped.length) {
    l.blocks = keep;
    for (const b of keep) {
      if (b && b.type === 'text') continue;
    }
    const conceptsWithText = new Set(keep.filter((k) => k && k.type === 'text' && k.concept).map((k) => k.concept));
    const orphan = (l.concepts || []).filter((c) => c && c.id && !conceptsWithText.has(c.id)).map((c) => c.name || c.id);
    if (orphan.length) console.warn('[generate] sections dropped, concepts now without their own text:', orphan.join(', '));
    console.warn('[generate] dropped', dropped.length, 'duplicate section(s) from', String(l.title || '').slice(0, 60));
  }
  return l;
}

export function ensureSimBlocks(lesson) {
  const l = lesson || {};
  const blocks = Array.isArray(l.blocks) ? l.blocks : [];
  if (blocks.some((b) => b && b.type === 'sim')) return l;
  const concepts = Array.isArray(l.concepts) && l.concepts.length ? l.concepts : null;
  if (!concepts) return l;
  const pick = concepts.map((c) => ({ c, shape: specShape({ concept: c.id, title: c.name }, l) }))
    .sort((a, b) => (a.shape === 'freeform' ? 1 : 0) - (b.shape === 'freeform' ? 1 : 0))[0];
  if (!pick) return l;
  const title = String(pick.c.name || l.title || 'Explore the idea').slice(0, 90);
  const id = 'sim' + ((blocks.filter((b) => b && /^sim\d+$/.test(b.id || '')).length) + 1);
  blocks.push({
    id, type: 'sim', concept: pick.c.id, title,
    goal: 'Show ' + title + ' changing as the student moves one control, with the quantity it changes in a readout.',
    explore_prompt: 'Move the control and watch how ' + title.toLowerCase() + ' responds.',
    added_for_presence: true,
  });
  l.blocks = blocks;
  return l;
}

export function needsSim(lesson) {
  const l = lesson || {};
  const text = [l.title, l.subtitle, l.summary, ...(l.concepts || []).map((c) => (c && (c.name + ' ' + (c.reteach && c.reteach.body ? c.reteach.body : ''))) || '')]
    .filter(Boolean).join(' ');
  return SPEC_SIGNAL.test(text) || STATE_SIGNAL.test(text);
}

// The two shapes that are not a single curve against a control. Both are checked before the
// state-machine signal, because a BST concept says "insert" and would otherwise be sent to freeform
// to write HTML from scratch for something a template already draws.
const MEET_SIGNAL = /equilibrium|supply and demand|supply meets demand|market clears|clearing price|two forces|balance point|intersection|where .* cross|meets? .* curve/i;
// A grid of numbers that interact is not a curve, and forcing one into a plot produced a crossing with
// no data behind it. Checked before the meet signal, because "Nash equilibrium" reads as an
// equilibrium to that pattern and a payoff matrix is the opposite of a crossing curve.
const TABLE_SIGNAL = /payoff|payoff matrix|matrix|game theory|prisoner|dominant strateg|nash|best repl|decision table|transition table|contingency table|grid of (numbers|payoffs)|two players? (choose|pick)/i;
const GROW_SIGNAL = /binary search tree|search tree|insert(ed|ing)? (a )?(value|key|node)|tree grows|heap|linked list|stack of|sorted (list|array)|grows as/i;
// Two real topics of three came down the freeform lane with no spec at all, which left the plot gate,
// the declaration rule, the units check and the axis rule governing the lane production mostly does
// not use. So the weak signal below exists: a topic that names a measurable quantity AND something
// that changes it is a curve, even when the title never says "against". It is marked weak on purpose.
// A strong shape that cannot be written refuses the sim (no picture is honest); a weak one falls back
// to freeform, because a false positive there would cost a topic its simulation entirely.
const QUANTITY_SIGNAL = /\b(rate|speed|velocity|force|current|voltage|resistance|pressure|temperature|volume|mass|weight|concentration|intensity|distance|height|length|duration|cost|price|demand|supply|profit|revenue|energy|power|frequency|amplitude|wavelength|angle|acceleration|momentum|density|population|yield|ph|brightness|photon)\b/i;
const CONTROL_SIGNAL = /\b(as|when|while|if|versus|vs|depends? on|responds?|response to|increases?|increasing|decreases?|decreasing|rises?|falls?|changes?|changing|higher|lower|more|less|varies|varying)\b/i;

export function laneFor(block, lesson) {
  const l = lesson || {};
  const concept = (l.concepts || []).find((c) => c && block && c.id === block.concept);
  // The explore prompt is what the STUDENT is told to do, not what the concept is. It says "press the
  // buttons" for almost any sim the model writes, and that word alone sent Ohm's law - a title that
  // literally says "the relationship between voltage, current and resistance" - down the freeform
  // lane at 6.8 s instead of the shape lane at 0.9 s. Only text that describes the concept counts.
  // Two readings, in order. First the CONCEPT and the lesson title: a shape that fits the concept is
  // the answer whatever the model wrote, because the model's own block is where the lane became
  // unreliable - supply and demand took the meet shape at 0.9 s from the concept and went freeform at
  // 11 s when the model's block was read instead. The model's block is only consulted when no shape
  // fits the concept, and then its own words decide between the shapes it names.
  const conceptText = [concept && concept.name, l.title, l.summary].filter(Boolean).join(' ');
  const blockText = [block && block.title, block && block.spec, block && block.goal].filter(Boolean).join(' ');
  const shapeOf = (text) => {
    if (TABLE_SIGNAL.test(text)) return { shape: 'table', why: 'a grid of interacting numbers', strong: true };
    if (MEET_SIGNAL.test(text)) return { shape: 'meet', why: 'two forces crossing', strong: true };
    if (GROW_SIGNAL.test(text)) return { shape: 'grow', why: 'a structure that grows', strong: true };
    // A relationship named in the title outranks a state word: "the relationship between A and B" is
    // a plot whatever buttons the sim happens to have.
    if (SPEC_SIGNAL.test(text)) return { shape: 'plot', why: 'a named relationship or a change against a control', strong: true };
    if (QUANTITY_SIGNAL.test(text) && CONTROL_SIGNAL.test(text)) return { shape: 'plot', why: 'a named quantity with something that changes it', strong: false };
    if (STATE_SIGNAL.test(text)) return { shape: 'freeform', why: 'a sequence, a choice or a state, with no quantity named', strong: true };
    return { shape: 'freeform', why: 'no shape found in the concept or the brief', strong: true };
  };
  const fromConcept = shapeOf(conceptText);
  if (fromConcept.shape !== 'freeform') return { ...fromConcept, from: 'the concept', text: conceptText };
  // A brief the app wrote itself says "changing as the student moves one control" on every block it
  // adds, and that sentence read as a plot signal sent a plant cell down the plot lane: the units
  // check then refused the spec, and because the shape was strong the lesson lost its sim entirely.
  // A machine-written brief is not evidence about the topic, so it does not get a vote.
  if (block && block.added_for_presence) return { shape: 'freeform', why: 'no shape in the concept, and the brief was written by the app, so it cannot decide', strong: true, from: 'the concept', text: conceptText };
  const fromBlock = shapeOf(blockText);
  return { ...fromBlock, from: 'the brief', text: blockText };
}
export function specShape(block, lesson) {
  return laneFor(block, lesson).shape;
}
export function specFitsConcept(block, lesson) {
  return specShape(block, lesson) !== 'freeform';
}

export async function buildSim(block, lesson) {
  const lane = laneFor(block, lesson);
  const shape = lane.shape;
  // Every lane decision says what decided it, because "freeform" with no reason is how two real
  // topics reached the ungated lane and nobody could see it from the log.
  console.log('[sim] lane ' + shape + ': ' + lane.why + ', from ' + lane.from + ' - ' + String(lane.text || '').slice(0, 120));
  // A brief that asks for buttons and a sequence, for a concept that is a crossing, is a rejection and
  // not a build: the two decisions disagree, and the picture that comes out of that disagreement
  // renders cleanly and teaches the opposite of the lesson.
  if (shape === 'meet' && /\b(button|buttons|press|state machine|sequence of steps)\b/i.test(String((block && block.spec) || ''))) {
    console.warn('[sim] refused: the brief asks for buttons and a sequence but the concept is a crossing');
    return { html: '', refused: true, shape, model: null, problems: ['the brief asks for buttons and a sequence, but this concept is a crossing between two quantities: it needs the meet shape, not a state machine'], note: 'no simulation: the brief and the shape disagree' };
  }
  // A server without a browser can still write a sim; it just cannot prove one. Refusing to build at
  // all meant a lesson on a browserless host had no simulation, ever, and the sims stage reported
  // done because there was nothing to do. So: generate, remove the failures the source can see
  // without a browser, and hand the sim back marked unverified. The check that decides is the one in
  // the teacher's browser, and the gate refuses anything without a pass.
  const browser = canCheck() && checkMode() === 'chrome';
  // Fast path first: the spec renderer. The model still writes the content fresh for this topic
  // (title, task, relation, axis labels, readouts); only the shape of the page is fixed, which is
  // what makes it draw reliably in one call instead of five rounds of HTML repair. The freeform
  // HTML generator below stays the fallback, because a topic the spec cannot express must still get
  // a sim, and because a template must never be the only road.
  const specT0 = Date.now();
  const specFirst = shape !== 'freeform';
  try {
    const sp = specFirst ? await buildSpecSim(block, lesson) : { problems: ['not a spec-shaped concept'] };
    if (sp.html && !sp.problems.length) {
      // The browser check is queued by the caller, not run here: a sim that exists is served, and the
      // verdict lands on its row a few seconds later.
      return { html: sp.html, model: sp.model, path: 'spec', shape, spec: sp.spec, verified: null, rounds: 1, ms: Date.now() - specT0, note: 'waiting for the browser check', simKey: null };
    } else {
      console.warn('[sim] spec path rejected:', sp.problems.join(' | '));
    }
  } catch (e) { console.warn('[sim] spec path threw:', e.message); }
  // A shape was chosen for this concept and the spec for it could not be produced, twice. The old
  // fallback wrote HTML from scratch, and for a payoff matrix that produced a slider plot: a picture
  // the student cannot tell is wrong, teaching the opposite of the lesson. No picture is honest, and
  // the lesson says so on its own page. Freeform stays for concepts where no shape fits at all.
  if (specFirst && lane.strong) {
    return { html: '', refused: true, shape, model: null, problems: ['the ' + shape + ' spec could not be produced'], note: 'no simulation: the ' + shape + ' shape could not be written for this topic' };
  }
  if (specFirst) console.warn('[sim] routed to ' + shape + ' on a weak signal (' + lane.why + ') and the spec did not hold: falling back to freeform rather than losing the simulation');
  let fix = '', prev = '', lastR = null;
  for (let round = 0; round < SIM_ROUNDS; round++) {
    const r = await generateSim(block, lesson, fix, prev);
    lastR = r;

    // Only the static gates decide here, because they are instant and a browser is not. The browser
    // check runs after the sim is stored and served, and records its verdict on the row.
    const problems = simSourceProblems(r.html);
    if (!problems.length) return { ...r, path: 'freeform', shape: 'freeform', verified: null, rounds: round + 1, note: 'waiting for the browser check', simKey: null };
    console.warn('[sim] round', round + 1, 'problems:', problems.join(' | '));
    fix = problems.join('\n'); prev = r.html;
  }
  // The browser check is advice now, not a veto. A sim that draws and responds is served even when
  // the check never came back clean, because a rough interactive part beats no interactive part and
  // the verdict is recorded for us to fix the generator from. Only a sim that cannot run at all (no
  // canvas, no axes, an unbounded loop) is refused, because that is a dead box.
  if (prev && !simSourceProblems(prev).length) {
    console.warn('[sim] serving the last candidate unverified:', fix.slice(0, 200));
    return { html: prev, model: (lastR && lastR.model) || '', path: 'freeform', shape: 'freeform', verified: false, rounds: SIM_ROUNDS, note: ('failed the check in all ' + SIM_ROUNDS + ' rounds: ' + fix).slice(0, 220), simKey: null };
  }
  throw new Error('Simulation failed verification in all ' + SIM_ROUNDS + ' rounds: ' + fix.slice(0, 300));
}

const EDIT_SYSTEM = `You edit an existing educational simulation (a single self-contained HTML file) exactly as the teacher asks.
Style the page the quiet classroom way: all text including readouts 15-16px, weight 400 or 600, colour #21242c on white, secondary labels #626569, no giant numbers, no neon or pure-saturated colours, #1865f2 accents only; every plot keeps at least 40px margins on all sides so no axis title or tick label is clipped (right-align the last x tick label so it ends at least 8px inside the right edge); controls start on neutral middle values that do not reveal the answer to the student task.
Rules: output ONLY the complete corrected HTML document. Keep everything the teacher did not mention working and unchanged. Keep it self-contained (no external resources), keep calling the provided global report(name, value) when a control changes (do not define report), keep it animated and responsive from 320px to 900px wide, and keep the physics/maths exact. If the simulation has a plot, keep its axes() call: call the provided global axes({xlabel, ylabel, xticks, yticks}) once with both axis titles and the tick values you draw, and never drop it in a rewrite. Never print the student task inside the simulation: the page above the frame already prints it, so no line in the sim may start with "Your task". If the request would make it scientifically wrong, do the nearest correct thing.`;

async function unmetAsks(before, after, instruction) {
  try {
    const { text } = await chat([{ role: 'system', content: 'You check an edit to an HTML simulation. Split the teacher request into its separate asks (one per adjective or property, for example "larger" and "bold" are two asks). For each ask, find proof in the AFTER code that is not already true in BEFORE: copy the exact changed line of CSS or code as evidence. If you cannot copy a changed line, done is false. Return ONLY JSON {"asks":[{"ask":string,"evidence":string,"done":boolean}]}.' }, { role: 'user', content: `Teacher request: ${instruction}\n\nBEFORE:\n${before.slice(0, 14000)}\n\nAFTER:\n${after.slice(0, 14000)}` }], { max_tokens: 900, temperature: 0, models: FAST });
    console.warn('[judge]', String(text).slice(0, 400)); const j = extractJson(text);
    return (Array.isArray(j.asks) ? j.asks : []).filter((x) => x && (x.done !== true || !String(x.evidence || '').trim() || !after.includes(String(x.evidence).trim().slice(0, 25)))).map((x) => String(x.ask)).slice(0, 6);
  } catch (e) { console.warn('[judge] failed', e.message); return []; }
}

export async function editSim(html, instruction, lesson) {
  let fix = '', cur = html, last;
  for (let round = 0; round < 3; round++) {
    const user = `Lesson: ${lesson.title}\n${topicContext(lesson)}\nTeacher's change request: ${instruction}\n` + (fix ? `\nYour last attempt had these problems when run in a real browser:\n${fix}\n` : '') + `\nCurrent HTML:\n${cur}`;
    const { text, model } = await chat([{ role: 'system', content: EDIT_SYSTEM }, { role: 'user', content: user }], { max_tokens: 9000, temperature: 0.2, models: SIMM, kind: 'edit' });
    const out = extractHtml(text);
    last = out;
    const src = simSourceProblems(out, html);
    if (!canCheck()) return { html: out, problems: src.concat(['not tested in a browser']), model };
    let problems;
    try { problems = src.concat(await checkSim(wrapSim(out))); } catch (e) { return { html: out, problems: src.concat(['The check could not run right now, so this version was not tested.']), model }; }
    if (!problems.length) {
      const unmet = await unmetAsks(html, out, instruction);
      if (!unmet.length || round === 2) return { html: out, problems: [], unmet, model };
      console.warn('[edit] round', round + 1, 'unmet:', unmet.join(' | '));
      fix = 'These parts of the teacher request are not done yet. Do them all, keep everything else:\n' + unmet.join('\n'); cur = out; continue;
    }
    console.warn('[edit] round', round + 1, problems.join(' | '));
    fix = problems.join('\n'); cur = out;
  }
  // Nothing broken ships: when every attempt still has problems, the previous version stays and
  // the teacher is told why, instead of a sim the checker rejected replacing a working one.
  return { html, problems: ['Kept the previous version: the edit did not pass the checks.'].concat(fix.split('\n').filter(Boolean)), model: 'last attempt' };
}

const IMPROVE_SYSTEM = `You revise ONE block of an interactive school assignment exactly as the teacher asks. Return ONLY the revised block as JSON, same "id", same "type" and same "concept" unless the teacher asks for something else. Keep every field the original has.
Block types: text {heading, body}; question {stem, options:[{text, correct, misconception, remedial:{title,body}, explanation}], hint, difficulty} with exactly one correct option and a remedial for every wrong option; graph (live plot with sliders; optional fields: yfit true to fit the y axis to the curve, series[].color as a hex colour, markers [{x, label, series}] (labels must be neutral like Maximum or Marked point and never state the answer the students are meant to find) to mark a point such as a peak with a dashed line, dot and label; expressions use only x, param names, numbers, + - * / ^ ( ) sin cos tan sqrt abs exp ln log pi e); viz {kind, title, caption, data} where kind is one of algo, structure, prob, geo, frac, scatter, games and data follows the same shape as in the original. You may change a viz to a different kind if that teaches the idea better. Facts must be correct.
If the teacher marked boxes (pin.marks, each with x, y, w, h as fractions of the element, the nearest text and a note), each box is a weak part with its own note. If the teacher pointed at a spot, "pin" says where (as fractions of the element width and height) and what text or control was nearest. Treat it as "this part is weak". Every "misconception" phrase is teacher-facing: keep or write it in English even when the lesson is in another language.`;


// What every per-block call is told about the lesson it belongs to. Without
// this a regenerate call only sees the block and drifts to another subject.
function topicContext(lesson) {
  const l = lesson || {};
  const names = (Array.isArray(l.concepts) ? l.concepts : []).map((c) => (c && c.name) || '').filter(Boolean);
  const goals = String(l.summary || l.objectives || '').trim();
  const out = [`This lesson is about: ${l.title || '(untitled)'}${l.level ? ' (' + l.level + ')' : ''}.`];
  if (names.length) out.push(`The ideas it teaches: ${names.join('; ')}.`);
  if (goals) out.push(`By the end students should be able to: ${goals}`);
  out.push('Every sentence you write must stay on this topic. Do not switch to another subject.');
  return out.join('\n');
}

// One source of truth for the equilibrium, enforced after the picture exists.
//
// The lesson that shipped had a text block stating a price of 22.5 and a quantity of 87.5, and a
// crossing sim directly under it whose derived equilibrium was 43.33 and 58.3. Both halves looked
// finished, so the page carried two answers. validateLesson refuses that now, but a refusal on a
// finished build leaves the teacher with nothing. This runs after the simulation is built, finds the
// prose that disagrees with the picture, and rewrites only that prose around the numbers the spec
// derives. The picture is never touched: the spec is four prices that were checked, and the crossing
// is arithmetic from them.
// True when the only thing that changed between two versions of a sentence is its numerals. A
// repaired sentence that also changes its claim is not a repair.
export function rewriteKeepsClaim(before, after) {
  const skeleton = (t) => String(t == null ? '' : t).replace(/[0-9]+(?:[.,][0-9]+)?/g, '#').replace(/\s+/g, ' ').trim();
  return skeleton(before) === skeleton(after);
}
const RECONCILE_SYSTEM = `You correct arithmetic in a school lesson so that its prose agrees with a diagram it already has.
You are given the diagram's own derived numbers and the lesson blocks whose numbers disagree with them.
Rewrite ONLY the parts that state a different equilibrium price or equilibrium quantity, so that they state the given numbers exactly. Keep every other sentence, the voice, the reading level and the structure. If a worked example's steps compute the equilibrium, recompute the steps so they arrive at the given numbers, keeping the method.
Never change the given numbers, never invent a second equilibrium, and never remove a block. Return ONLY JSON: {"blocks":[{"id":string,"heading":string?,"body":string?,"setup":string?,"steps":[string]?,"result":string?}]} with one entry per block you changed.`;
export async function reconcileEquilibrium(lesson) {
  const sim = (lesson.blocks || []).find((b) => b && b.type === 'sim' && b.spec && typeof b.spec === 'object');
  if (!sim || sim.spec.type !== 'meet') return { changed: 0, why: 'no structured meet spec' };
  const at = meetAt(sim.spec, 0);
  if (!at.ok) return { changed: 0, why: 'the spec has no crossing' };
  const near = (text, label) => {
    const out = []; const re = new RegExp(label + '[^0-9\\n]{0,40}?(-?[0-9]+(?:\\.[0-9]+)?)', 'gi');
    let m; while ((m = re.exec(String(text || ''))) !== null) out.push(Number(m[1]));
    return out;
  };
  const proseOf = (b) => [b.heading, b.body, b.setup, b.result, ...(Array.isArray(b.steps) ? b.steps : []), ...(Array.isArray(b.body) ? b.body : [])].filter(Boolean).join(' ');
  const off = (v, t) => Math.abs(v - t) > Math.max(0.05, Math.abs(t) * 0.01);
  const bad = [];
  for (const b of lesson.blocks || []) {
    if (!b || (b.type !== 'text' && b.type !== 'worked_example')) continue;
    const t = proseOf(b);
    const p = near(t, 'equilibrium price').some((v) => off(v, at.p));
    const q = near(t, 'equilibrium quantity').some((v) => off(v, at.q));
    if (p || q) bad.push(b);
  }
  for (const c of lesson.concepts || []) {
    if (c && c.reteach && near(c.reteach.body, 'equilibrium price').some((v) => off(v, at.p))) bad.push({ id: 'reteach:' + c.id, type: 'reteach', body: c.reteach.body, concept: c.id });
  }
  if (!bad.length) return { changed: 0, why: 'prose already agrees' };
  const facts = { equilibriumPrice: Number(at.p.toFixed(2)), equilibriumQuantity: Number(at.q.toFixed(2)) };
  const user = `Lesson: ${lesson.title}\nThe diagram derives: equilibrium price ${facts.equilibriumPrice}, equilibrium quantity ${facts.equilibriumQuantity}.\n\nBlocks whose numbers disagree with those:\n${JSON.stringify(bad, null, 1)}`;
  const { text } = await chat([{ role: 'system', content: RECONCILE_SYSTEM }, { role: 'user', content: user }], { max_tokens: 3000, temperature: 0.2, models: FAST, kind: 'edit' });
  const out = extractJson(text);
  // A rewrite may change the numbers and nothing else. Strip every numeral from the old text and the
  // new one and compare what is left: a sentence that quietly changes its claim to fit the chart is
  // worse than the mismatch it was fixing. Anything else is refused, the block keeps its original
  // text, and the lesson fails the equilibrium check instead of shipping a smoothed-over sentence.
  const sameClaim = rewriteKeepsClaim;
  let changed = 0, refused = 0;
  for (const nb of (out.blocks || [])) {
    if (!nb || !nb.id) continue;
    if (String(nb.id).startsWith('reteach:')) {
      const c = (lesson.concepts || []).find((x) => x.id === String(nb.id).slice(8));
      if (!c || !c.reteach || !nb.body) continue;
      if (!sameClaim(c.reteach.body, nb.body)) { refused++; continue; }
      c.reteach.body = String(nb.body); changed++;
      continue;
    }
    const b = (lesson.blocks || []).find((x) => x && x.id === nb.id);
    if (!b) continue;
    const keys = ['heading', 'body', 'setup', 'result', 'steps'].filter((k) => nb[k] !== undefined);
    const ok = keys.every((k) => Array.isArray(b[k]) && Array.isArray(nb[k])
      ? b[k].length === nb[k].length && b[k].every((v, i) => sameClaim(v, nb[k][i]))
      : sameClaim(b[k], nb[k]));
    if (!ok) { refused++; continue; }
    for (const k of keys) b[k] = nb[k];
    changed++;
  }
  return { changed, refused, facts };
}

export async function improveBlock(block, instruction, pin, lesson) {
  const keep = { id: block.id, type: block.type, concept: block.concept };
  let lastErr, drifts = 0;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const user = `Lesson: ${lesson.title} (${lesson.level || ''})\n${topicContext(lesson)}\n\nCurrent block JSON:\n${JSON.stringify(block)}\n\nTeacher request: ${instruction}\n${pin ? 'Pin: ' + JSON.stringify(pin) + '\n' : ''}` + (attempt ? `\nRejected before: ${lastErr.message}. Return strictly valid JSON.` : '');
      const { text } = await chat([{ role: 'system', content: IMPROVE_SYSTEM }, { role: 'user', content: user }], { max_tokens: 4000, temperature: 0.4, models: FAST, kind: 'edit' });
      const nb = { ...extractJson(text), ...keep };
      if (nb.type === 'viz') checkViz(nb);
      else if (nb.type === 'question') checkQuestion(nb);
      else if (nb.type === 'text') { if (!nb.body) throw new Error('text needs body'); }
      else if (nb.type === 'table') checkTable(nb);
      else if (nb.type === 'graph') { const probe = { title: 'x', concepts: lesson.concepts, blocks: [nb, ...[1, 2, 3].map((i) => ({ type: 'question', id: 'qq' + i, concept: nb.concept, stem: 's', options: [{ text: 'a', correct: true }, { text: 'b', remedial: { body: 'x' } }] }))] }; validateLesson(probe); }
      else throw new Error('cannot improve a ' + nb.type);
      // The revision must still be about this lesson. One retry with the
      // mismatch spelled out, then keep it and flag it for the teacher.
      const off = blockOffTopic(nb, lesson);
      if (off) { drifts++; if (drifts < 2) throw new Error(off); nb._topic_flag = blockOffTopicTeacher(nb, lesson) || off; }
      return nb;
    } catch (e) { lastErr = e; }
  }
  throw new Error('Could not produce a valid revision: ' + lastErr.message);
}

const OTF_SYSTEM = `A student is stuck on one concept in a school lesson. Design ONE small interactive visualization that would make the idea click, different from what the lesson already showed. Return ONLY JSON: {"kind":"graph|algo|structure|prob|geo|frac|scatter|games","title":string,"caption":string (one sentence telling the student what to try),"data":object}.
The kind MUST fit the topic: algo and structure ONLY for computer science sorting, searching and data structures; prob for chance; geo for geometry and coordinates; frac for fractions and ratios; scatter for data and correlation; games (match, order, bucket) for biology, chemistry, history, languages or any facts to sort, sequence or label. data shapes:
algo {"algorithm":"bubble|insertion|selection|merge|quick|binary_search|linear_search","array":[3 to 10 numbers],"target":number}
structure {"structure":"stack|queue|bst|heap|list","items":[up to 8 numbers],"prompt":string}
prob {"experiment":"coin|die|two_dice"} or {"outcomes":[names],"probs":[sum 1]}
geo {"points":[{"name":"A","x":1,"y":1},...],"show":["sides","angles","area","perimeter"],"view":[-1,10,-1,8]} or {"shape":"circle","points":[centre,point]}
frac {"mode":"bar|pie","fractions":[[1,2],[2,4]]}
scatter {"points":[[x,y],...5 to 12],"xlabel":string,"prompt":string}
games {"game":"match","pairs":[[a,b],...3 to 5]} or {"game":"order","items":[in correct order]} or {"game":"bucket","categories":[names],"items":[[item,categoryIndex],...]}
phenom {"title":"The water cycle","caption":"Water leaves the cloth, rises, cools into a cloud, and falls back.","parts":[{"id":"cloth","name":"wet cloth","draws":"cloth"},{"id":"air","name":"vapour","draws":"drops"},{"id":"cloud","name":"cloud","draws":"cloud"},{"id":"back","name":"wet cloth","draws":"cloth"}],"changes":[{"from":"cloth","to":"air"},{"from":"air","to":"cloud"},{"from":"cloud","to":"back"}]}
  A phenom is a labelled picture of the mechanism itself. Return it as parts and changes: up to four parts in the order the process moves, each with a short name in the lesson language and what is drawn there (cloth, drops, cloud, region, surface, or nothing), then one change per step as from and to using the part ids. The renderer places the parts and draws the arrows from your changes, so the arrows point the way you say and cannot point down by accident. If you need finer control you may instead give items, drawn from shapes placed at fractions of the canvas: region, surface, drop, dot, arrow, label. Repeated shapes take n (how many slots) and dx (fraction of the canvas between slots). The example line is the laws of reflection: its words and letters (mirror, normal, angle of incidence, i, r, n) belong to that topic and must not appear in your answer unless the concept itself is reflection. The picture is shown on a phone in a box about 312 by 220 pixels: draw for a wide, short frame, use four or five labels at most, and let the caption carry the rest. Every part you name must also be drawn, not only labelled: a cloud is a region, drops are a repeated dot group, the way back down is an arrow. A picture that is words plus one or two arrows is not a picture of a mechanism, and it will be rejected. It must show THIS topic's mechanism with its own labels in the lesson language: what is where, what moves which way, what forms. Show every process the topic names, not one of them, and draw the path between them with arrows so the student sees one loop rather than unrelated neighbours. Put a short marker on the diagram, one letter or symbol of at most four characters, and carry the words in legend, because four full phrases do not fit around a diagram on a phone; put a full phrase on the diagram only where it sits clear of every line. A ray diagram is the right picture only when the concept is about light rays in a mirror or a lens; for any other mechanism it is the wrong picture. If the mechanism involves an amount, a rate, a temperature or a distance that changes what you see, include control with one slider and at least two targets driven by it; the slider must visibly change the picture, and a control whose targets do not change anything is worse than no control. control.targets holds one to six effects; prop is size, opacity or count; low and high are that property at the slider's low end and high end, worked out from the physics of this topic and not copied from the example. When there is a control, the one slider must drive every part of the loop, not one object: warm air dries the cloth (its water dots leave), fills the air with vapour and empties the surface, while cold air leaves the cloth wet, the air holding little vapour and drops beading on the surface. Anything wet must be drawn with visible water that visibly goes away. Make the change unmistakable, using count and size together and thinning out what gets used up, so the two ends look different from across a room. Never put a state word (cold, warm, hot, fast, slow) in a static label when a slider changes that state: label the object, and let the slider's value say the state. Leave control out when the picture is clearer as a still. Never use phenom for a quantity that belongs on axes.
Complete example of a graph answer (fields at top level, not inside data):
{"kind":"graph","title":"Current against voltage","caption":"Change the resistance and watch the slope.","xlabel":"voltage (V)","ylabel":"current (A)","xmin":0,"xmax":12,"ymin":0,"ymax":6,"params":[{"name":"R","label":"resistance (ohm)","min":2,"max":20,"step":1,"value":5}],"series":[{"label":"I = V / R","expr":"x/R"}]}
If the missed question states concrete numbers, the graph must use those same numbers as parameter values so the picture matches the question. Never add a slider for the x-axis variable itself; to highlight a specific x value, add "markers":[{"x":number,"label":string,"series":0}] so the graph shows a dot on the curve there with its value. Facts must be correct.`;

const VIZ_CACHE_DIR = process.env.IA_DATA_DIR || path.join(process.cwd(), 'data');
const VIZ_CACHE_FILE = path.join(VIZ_CACHE_DIR, 'viz-cache.json');
let vizCache = null;
const vizKey = (lang, concept, misconception) => [lang, String(concept || '').trim().toLowerCase(), String(misconception || '').trim().toLowerCase()].join('|');
function vizCacheLoad() { if (vizCache) return vizCache; try { vizCache = JSON.parse(fs.readFileSync(VIZ_CACHE_FILE, 'utf8')) || {}; } catch { vizCache = {}; } return vizCache; }
function vizCacheSave() {
  try {
    const keys = Object.keys(vizCache);
    if (keys.length > 300) keys.slice(0, keys.length - 300).forEach((k) => { delete vizCache[k]; });
    fs.mkdirSync(VIZ_CACHE_DIR, { recursive: true });
    fs.writeFileSync(VIZ_CACHE_FILE, JSON.stringify(vizCache));
  } catch (e) { console.warn('[viz-cache]', e.message); }
}
export async function generateViz(lesson, concept, stem, misconception) {
  const lang = lessonLanguage(lesson);
  const key = vizKey(lang, concept.name, misconception);
  const hit = vizCacheLoad()[key];
  if (hit) { try { return checkViz(JSON.parse(JSON.stringify(hit))); } catch (e) { console.warn('[viz-cache] stale entry', e.message); delete vizCacheLoad()[key]; } }
  const hasGraph = lesson.blocks.some((b) => b.type === 'graph' && (!b.concept || b.concept === concept.id));
  const stemNumeric = /\d/.test(String(stem || '')) && /(m\/s|km\/h|cm|mm|km|kg|gram|second|minute|hour|°C|degree|newton|joule|volt|amp|ohm|hertz|mol|litre|ml|%|₹|\$)/i.test(String(stem || ''));
  let lastErr; const quant = hasGraph || stemNumeric;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const user = `Lesson: ${lesson.title} (${lesson.level || ''})\nLanguage: ${lessonLanguage(lesson)}. Write every title, axis label, slider label, caption and instruction line in ${lessonLanguage(lesson)}.\nConcept: ${concept.name}\nQuestion they missed: ${stem}\nThe wrong idea they showed: ${misconception || 'unknown'}\nThis lesson is ${quant ? 'quantitative (it already plots a graph), so use kind graph' : 'conceptual, not formula-based: draw the mechanism itself with kind phenom (labelled picture of what happens), never a chart'}.${quant ? '' : ' If a slider would only be a generic knob that could sit on any lesson, draw a still labelled diagram of this mechanism and leave control out.'}\nWhat the lesson already explained: ${String(concept.reteach?.body || '').slice(0, 400)}` + (attempt ? `\nRejected before: ${lastErr.message}. Return strictly valid JSON.` : '');
      const { text } = await chat([{ role: 'system', content: OTF_SYSTEM }, { role: 'user', content: user }], { max_tokens: 2500, temperature: 0.5, models: FAST });
      if (process.env.IA_DEBUG) console.warn('[otf raw]', text.slice(0, 700));
      const v = extractJson(text);
      if (quant && v.kind !== 'graph') throw new Error('this topic is quantitative: the kind must be graph, plotting the relevant formula');
      if (!quant && !['phenom', 'games'].includes(v.kind)) throw new Error('this topic is conceptual: draw the mechanism with kind phenom (a labelled picture), not a chart');
      if (v.kind === 'frac' && !isFracLesson(lesson)) throw new Error('this is not a fractions or ratio topic: frac does not fit; pick graph, prob, geo, scatter or games');
      if ((v.kind === 'algo' || v.kind === 'structure') && !isCSLesson(lesson)) throw new Error('this is not a computer science topic: algo and structure kinds do not fit; pick graph, prob, geo, frac, scatter or games');
      if (v.kind === 'graph') { if (v.data && typeof v.data === 'object') Object.assign(v, v.data); delete v.data; v.type = 'graph'; v.id = 'otfg'; v.concept = concept.id; const probe = { title: 'x', concepts: [concept], blocks: [v, ...[1, 2, 3].map((i) => ({ type: 'question', id: 'qq' + i, concept: concept.id, stem: 's', options: [{ text: 'a', correct: true }, { text: 'b', remedial: { body: 'x' } }] }))] }; validateLesson(probe); v.kind = 'graph'; return v; }
      v.type = 'viz'; v.id = 'otf'; const checked = checkViz(v); const off = vizOffTopic(checked, concept.name, stem); if (off) throw new Error('viz phenom ' + off); vizCacheLoad()[key] = checked; vizCacheSave(); return checked;
    } catch (e) { lastErr = e; if (process.env.IA_DEBUG) console.warn('[otf] attempt', attempt, e.message); }
  }
  throw new Error('no visualization: ' + lastErr.message);
}
