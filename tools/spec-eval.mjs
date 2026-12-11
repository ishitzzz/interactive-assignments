// Failure rate and repair rate for the spec path. Run inside the repo:
//   node tools/spec-eval.mjs                 uses lib/llm.js and lib/simcheck.js
//   node tools/spec-eval.mjs --self-test     runs the scoring logic with a stub model, no API key
import { renderSim } from '../lib/simspec.mjs';
import { TOPICS } from './topics.mjs';

export const PROMPT = (topic) => `You write a small interactive simulation for a school lesson.
Return ONLY JSON, no prose, matching this shape:
{"type":"plot|motion|bars","title":"short","task":"one line telling the student what to move",
 "x":{"name":"variable","label":"what the slider is","unit":"unit","min":number,"max":number,"step":number,"value":number},
 "params":[{"name":"var","label":"...","unit":"...","min":n,"max":n,"step":n,"value":n}],
 "expr":"the quantity on the y axis, in terms of the control and the params",
 "plot":{"xlabel":"... (unit)","ylabel":"... (unit)"},
 "readout":[{"label":"...","expr":"...","unit":"..."}]}
Rules: use + - * / ^, sin cos tan sqrt log, pi, and variable names. Trig is in degrees.
plot draws expr over the slider range; bars uses "bars":[{label,expr}] instead; motion uses
"motion":{"xt":...,"yt":...,"tmax":...}. Keep every number realistic for the topic.
Topic: ${topic.subject} - ${topic.topic}.`;

const NEEDED = ['type', 'title', 'x', 'plot'];
export function validate(spec) {
  const bad = [];
  if (!spec || typeof spec !== 'object') return ['not an object'];
  for (const k of NEEDED) if (!(k in spec)) bad.push('missing ' + k);
  if (!['plot', 'motion', 'bars'].includes(spec.type)) bad.push('type must be plot, motion or bars');
  const x = spec.x || {};
  for (const k of ['label', 'min', 'max', 'value']) if (!(k in x)) bad.push('x.' + k + ' missing');
  if (Number(x.max) <= Number(x.min)) bad.push('x.max must be greater than x.min');
  if (!spec.plot || !spec.plot.xlabel || !spec.plot.ylabel) bad.push('plot needs xlabel and ylabel');
  if (spec.type === 'plot' && !spec.expr) bad.push('plot needs expr');
  if (spec.type === 'bars' && !Array.isArray(spec.bars)) bad.push('bars type needs a bars array');
  if (spec.type === 'motion' && !spec.motion) bad.push('motion type needs a motion object');
  return bad;
}

export async function evaluateTopic(topic, { chat, checkSim }) {
  const tries = [];
  let reason = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    const user = PROMPT(topic) + (attempt ? `\nYour previous attempt failed with: ${reason}. Fix exactly that.` : '');
    let spec = null, problems = [];
    try {
      const { text } = await chat([{ role: 'user', content: user }], { max_tokens: 700, temperature: 0.2 });
      const body = String(text).replace(/^```(?:json)?/m, '').replace(/```$/m, '').trim();
      spec = JSON.parse(body.slice(body.indexOf('{'), body.lastIndexOf('}') + 1));
    } catch (e) {
      reason = 'the reply was not valid JSON (' + String(e.message).slice(0, 60) + ')';
      tries.push({ attempt, ok: false, reason });
      continue;
    }
    const bad = validate(spec);
    if (bad.length) { reason = 'invalid spec: ' + bad.join('; '); tries.push({ attempt, ok: false, reason }); continue; }
    const html = renderSim(spec);
    try { problems = await checkSim(html); } catch (e) { problems = ['the check could not run: ' + e.message]; }
    if (problems.length) { reason = 'the check failed: ' + problems.slice(0, 2).join('; '); tries.push({ attempt, ok: false, reason }); continue; }
    tries.push({ attempt, ok: true, reason: '' });
    return { topic: topic.id, subject: topic.subject, ok: true, firstTry: attempt === 0, tries };
  }
  return { topic: topic.id, subject: topic.subject, ok: false, firstTry: false, tries };
}

export async function runEval(opts) {
  const out = [];
  for (const t of TOPICS.filter((x) => x.shape !== 'none')) out.push(await evaluateTopic(t, opts));
  const first = out.filter((r) => r.firstTry).length;
  const repaired = out.filter((r) => r.ok && !r.firstTry).length;
  const failed = out.filter((r) => !r.ok);
  const reasons = {};
  for (const r of failed) { const k = String(r.tries[r.tries.length - 1].reason).replace(/:[^;]*/g, '').slice(0, 60); reasons[k] = (reasons[k] || 0) + 1; }
  return { n: out.length, first, repaired, failed: failed.length, reasons, rows: out };
}

if (process.argv[1] && process.argv[1].endsWith('spec-eval.mjs')) {
  const selfTest = process.argv.includes('--self-test');
  let chat, checkSim;
  if (selfTest) {
    const good = { type: 'plot', title: 't', x: { label: 'a', min: 0, max: 10, value: 2 }, expr: 'x*2', plot: { xlabel: 'a', ylabel: 'b' } };
    let n = 0;
    chat = async () => {
      n++;
      if (n === 1) return { text: 'not json at all' };
      if (n === 3) return { text: JSON.stringify({ type: 'plot', title: 't' }) };
      return { text: JSON.stringify(good) };
    };
    checkSim = async () => (n % 4 === 0 ? ['the canvas has no visible drawing'] : []);
  } else {
    const { chat: realChat } = await import('../lib/llm.js');
    const { checkSim: realCheck } = await import('../lib/simcheck.js');
    chat = (m, o) => realChat(m, o);
    checkSim = realCheck;
  }
  const r = await runEval({ chat, checkSim });
  console.log(`\nspecs tried: ${r.n}  first-try pass: ${r.first}  repaired by one retry: ${r.repaired}  still failing: ${r.failed}`);
  if (Object.keys(r.reasons).length) console.log('failure reasons:', JSON.stringify(r.reasons));
  for (const row of r.rows) console.log(' ', row.topic.padEnd(16), row.firstTry ? 'first try' : row.ok ? 'repaired' : 'FAILED', row.tries.map((t) => t.reason).filter(Boolean).join(' | ').slice(0, 90));
}
