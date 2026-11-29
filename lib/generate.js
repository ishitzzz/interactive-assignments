import { canCheck, checkSim } from './simcheck.js';
import { chat, extractJson, extractHtml, FAST, SIMM } from './llm.js';

const LESSON_SYSTEM = `You design interactive assignments for school teachers. An assignment is ONE shareable lesson that teaches, tests, and diagnoses.
Return ONLY a JSON object, no commentary, with this shape:
{
  "title": string,
  "summary": string (one line, what the student will be able to do),
  "blocks": [ ordered list. Alternate teaching and testing. Block types:
    {"type":"text","heading":string,"body":string}   // 2-5 short paragraphs, plain text, blank line between paragraphs, may use **bold**
    {"type":"sim","id":"sim1","title":string,"goal":string,"spec":string,"explore_prompt":string}
        // an interactive simulation the student plays with. "spec" is a precise description for a programmer: what is drawn, the controls (sliders, buttons), exact formulas, units, ranges, and what the student should observe. "explore_prompt" is a task like "Set X to Y and watch Z".
    {"type":"question","id":"q1","concept":string,"stem":string,"options":[{"text":string,"correct":boolean,"misconception":string,"remedial":{"title":string,"body":string}}],"explanation":string,"hint_after_seconds":number,"hint":string}
  ]
}
Rules:
- 7 to 8 blocks in total: exactly 1 sim and 4 questions, and 2 to 3 text blocks. Put a sim before the questions that depend on it.
- Each question has 4 options with exactly one correct. For every WRONG option, "misconception" names the specific wrong idea that leads a student to pick it (short phrase), and "remedial" is a short targeted mini-lesson (2-4 sentences, plain text) that fixes exactly that wrong idea with a concrete example. For the correct option set misconception to "" and remedial to null.
- "hint" is a nudge (not the answer) shown if the student is stuck for hint_after_seconds (30-90).
- Match the grade level, board/curriculum and language the teacher gave. Be factually exact; use correct formulas and units.
- Questions should test understanding, not recall of wording. Do not reuse the same wrong-answer pattern.`;

export async function generateLesson({ topic, level, board = '', language = 'English', notes = '' }) {
  const user = `Topic: ${topic}\nStudent level: ${level}\nBoard/curriculum: ${board || 'not specified'}\nLanguage: ${language}\nTeacher notes: ${notes || 'none'}`;
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const { text, model } = await chat(
        [{ role: 'system', content: LESSON_SYSTEM }, { role: 'user', content: user + (attempt ? `\nYour previous answer was rejected: ${lastErr.message}. Fix that. Every wrong option MUST have a remedial object with title and body. Return strictly valid JSON.` : '') }],
        { max_tokens: 7000, temperature: 0.4, models: FAST },
      );
      const lesson = validateLesson(extractJson(text));
      lesson.model = model;
      return lesson;
    } catch (e) {
      lastErr = e;
      console.warn('[generate] lesson attempt failed:', e.message);
    }
  }
  throw new Error('lesson generation failed: ' + lastErr.message);
}

export function validateLesson(l) {
  if (!l || !Array.isArray(l.blocks) || !l.title) throw new Error('lesson missing title/blocks');
  let qn = 0, sn = 0;
  l.blocks.forEach((b, i) => {
    if (!['text', 'sim', 'question'].includes(b.type)) throw new Error(`block ${i}: bad type`);
    if (b.type === 'question') {
      qn++;
      b.id = b.id || `q${qn}`;
      if (!Array.isArray(b.options) || b.options.length < 2) throw new Error(`${b.id}: options`);
      const c = b.options.filter((o) => o.correct === true);
      if (c.length !== 1) throw new Error(`${b.id}: need exactly one correct option`);
      b.options.forEach((o) => {
        if (!o.correct && !(o.remedial && o.remedial.body)) throw new Error(`${b.id}: wrong option missing remedial`);
      });
      b.hint_after_seconds = Math.min(120, Math.max(20, Number(b.hint_after_seconds) || 60));
    }
    if (b.type === 'sim') { sn++; b.id = b.id || `sim${sn}`; if (!b.spec) throw new Error('sim missing spec'); }
  });
  if (qn < 2) throw new Error('too few questions');
  for (const b of l.blocks) if (b.type === 'question') for (let i = b.options.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b.options[i], b.options[j]] = [b.options[j], b.options[i]]; }
  return l;
}

const SIM_SYSTEM = `You write one self-contained interactive educational simulation as a single HTML file.
Hard requirements:
- Output ONLY the complete HTML document (<!doctype html> ... </html>). No explanation.
- No external resources at all: no CDN, no fonts, no images by URL, no fetch. Inline CSS and JS only.
- Use an HTML <canvas> and/or SVG for the visual, plus real controls (range sliders, buttons, toggles) with live numeric readouts including units.
- The physics/maths must be exact for the spec. Compute from the formulas; nothing pre-recorded or faked.
- Responsive: fit any width from 320px to 900px, height at most 480px. Light background (#fff), readable 15px+ text, colour-blind-safe palette. Touch friendly controls.
- It must be alive the moment it loads: animate continuously with requestAnimationFrame and update instantly when a control moves. Never require a Start/Release button to see an effect. Show a live readout of the key computed quantity, and a small live graph or visual gauge of it when the topic has a relationship to see (for example value versus a control).
- Must run with no console errors. Wrap init in DOMContentLoaded.
- Call the provided global function report(name, value) whenever the student changes a control (name = control label, value = new number/string) so the teacher can see how the student explored. Call it at most 4 times per second (throttle). Do not define report yourself; it is provided.`;

export async function generateSim(block, lesson, fix = '', prevHtml = '') {
  const user = `Lesson: ${lesson.title}\nSimulation title: ${block.title}\nGoal: ${block.goal}\nSpec: ${block.spec}\nStudent task: ${block.explore_prompt}` + (fix ? `\n\nYour previous version had these problems found by running it in a real browser:\n${fix}\nReturn the full corrected HTML.\nPrevious version:\n${prevHtml}` : '');
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const { text, model } = await chat([{ role: 'system', content: SIM_SYSTEM }, { role: 'user', content: user }], { max_tokens: 9000, temperature: 0.3, models: SIMM });
      const html = extractHtml(text);
      if (/\b(src|href)\s*=\s*["']https?:/i.test(html)) throw new Error('external resource in sim');
      if (!/report\s*\(/.test(html)) throw new Error('sim never calls report()');
      if (!/<canvas|<svg/i.test(html)) throw new Error('sim has no canvas/svg');
      return { html, model };
    } catch (e) {
      lastErr = e;
      console.warn('[generate] sim attempt failed:', e.message);
    }
  }
  throw new Error('sim generation failed: ' + lastErr.message);
}

export function wrapSim(html) {
  const shim = `<script>window.report=function(k,v){try{parent.postMessage({ia:'sim',k:String(k),v:v},'*')}catch(e){}};window.addEventListener('error',function(e){parent.postMessage({ia:'simerror',m:String(e.message)},'*')});</script>`;
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (m) => m + shim);
  return shim + html;
}

export async function buildSim(block, lesson) {
  let fix = '', prev = '', last;
  for (let round = 0; round < 3; round++) {
    const r = await generateSim(block, lesson, fix, prev);
    last = r;
    if (!canCheck()) { console.warn('[sim] NOT VERIFIED: no Chrome available to test the simulation'); return { ...r, verified: false }; }
    const problems = await checkSim(wrapSim(r.html));
    if (!problems.length) return { ...r, verified: true, rounds: round + 1 };
    console.warn('[sim] round', round + 1, 'problems:', problems.join(' | '));
    fix = problems.join('\n'); prev = r.html;
  }
  console.warn('[sim] shipped after 3 rounds with unresolved problems:', fix);
  return { ...last, verified: false };
}

const EDIT_SYSTEM = `You edit an existing educational simulation (a single self-contained HTML file) exactly as the teacher asks.
Rules: output ONLY the complete corrected HTML document. Keep everything the teacher did not mention working and unchanged. Keep it self-contained (no external resources), keep calling the provided global report(name, value) when a control changes (do not define report), keep it animated and responsive from 320px to 900px wide, and keep the physics/maths exact. If the request would make it scientifically wrong, do the nearest correct thing.`;

export async function editSim(html, instruction, lesson) {
  let fix = '', cur = html, last;
  for (let round = 0; round < 3; round++) {
    const user = `Lesson: ${lesson.title}\nTeacher's change request: ${instruction}\n` + (fix ? `\nYour last attempt had these problems when run in a real browser:\n${fix}\n` : '') + `\nCurrent HTML:\n${cur}`;
    const { text, model } = await chat([{ role: 'system', content: EDIT_SYSTEM }, { role: 'user', content: user }], { max_tokens: 9000, temperature: 0.2, models: SIMM });
    const out = extractHtml(text);
    last = out;
    if (!canCheck()) return { html: out, problems: ['not tested in a browser'], model };
    const problems = await checkSim(wrapSim(out));
    if (!problems.length) return { html: out, problems: [], model };
    console.warn('[edit] round', round + 1, problems.join(' | '));
    fix = problems.join('\n'); cur = out;
  }
  return { html: last, problems: fix.split('\n'), model: 'last attempt' };
}
