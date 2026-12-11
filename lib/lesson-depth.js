const VISUAL = new Set(['table', 'graph', 'viz', 'sim']);
const DYNAMIC = new Set(['graph', 'viz', 'sim']);
const words = (s) => String(s ?? '').match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu)?.length ?? 0;

// Structural gate for new lessons only. It cannot judge factual accuracy or teaching quality.
// stagedText: the teaching-text stage of a staged build. The simulation has not been built yet at
// that point, so a dynamic concept is judged on having a visual that shows what changes (a graph,
// viz or table) instead of on a sim block it is not allowed to write yet.
export function checkLessonDepth(lesson, { maxConcepts = 2, stagedText = false } = {}) {
  const { concepts, blocks } = lesson;
  if (concepts.length > maxConcepts) throw new Error(`Teach at most ${maxConcepts} concepts. Keep each explanation and worked example complete.`);
  if (new Set(concepts.map(c => c.id)).size !== concepts.length) throw new Error('Each concept needs a distinct id.');
  if (blocks.filter(b => b.type === 'sim').length > 1) throw new Error('Use at most one custom simulation. Use a graph or existing visual interaction for other dynamic concepts.');
  for (const c of concepts) {
    const own = blocks.filter(b => b.concept === c.id);
    const lessons = own.filter(b => b.type === 'text' && b.worked_example);
    if (lessons.length !== 1) throw new Error(`${c.id}: include one teaching text block with a structured worked_example.`);
    const [text] = lessons;
    const paragraphs = String(text.body ?? '').trim().split(/\r?\n[\t ]*\r?\n/).filter(p => words(p) >= 18);
    if (paragraphs.length < 3 || paragraphs.reduce((sum,p) => sum+words(p),0) < 85 || new Set(paragraphs.map(p => p.trim())).size < 3) {
      throw new Error(`${c.id}: teach the idea in at least three distinct explanatory paragraphs and 85 words, before the worked example.`);
    }
    const ex = text.worked_example;
    if (words(ex.heading) < 2 || words(ex.setup) < 10 || !Array.isArray(ex.steps) || ex.steps.length < 2 || ex.steps.some(s => words(s) < 7) || words(ex.result) < 8) {
      throw new Error(`${c.id}: worked_example needs a heading, a concrete setup, at least two reasoned steps, and a result that explains what it means.`);
    }
    if (!['visual', 'dynamic', 'abstract'].includes(c.teaching_mode)) throw new Error(`${c.id}: classify the concept as visual, dynamic, or abstract.`);
    const firstQuestion = own.findIndex(b => b.type === 'question');
    const lessonContent = firstQuestion < 0 ? own : own.slice(0, firstQuestion);
    if (!lessonContent.includes(text)) throw new Error(`${c.id}: teach and work an example before asking questions.`);
    if (c.teaching_mode === 'visual' && !lessonContent.some(b=>VISUAL.has(b.type))) throw new Error(`${c.id}: add a relevant visual before the questions, such as a labeled table or diagram.`);
    if (c.teaching_mode === 'dynamic' && !lessonContent.some(b=>(stagedText ? VISUAL : DYNAMIC).has(b.type))) throw new Error(`${c.id}: add an interaction that shows what changes, before the questions.`);
    if (c.teaching_mode === 'abstract' && words(c.visual_reason) < 8) throw new Error(`${c.id}: explain why a visual would not teach this abstract concept; do not use this category to skip useful visuals.`);
  }
  return lesson;
}

export function putWorkedExamplesOnPage(lesson) {
  for (const b of lesson.blocks.filter(b => b.type === 'text' && b.worked_example)) {
    const ex = b.worked_example;
    b.body = [b.body, `**${ex.heading}**`, ex.setup, ...ex.steps.map((s,i)=>`${i+1}. ${s.replace(/^(?:step\s+)?\d+\s*[:.)-]\s*/i, '')}`), ex.result].join('\n\n');
    delete b.worked_example;
  }
  return lesson;
}
