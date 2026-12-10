// One vision call per image, at generation time. Returns callout marks or null.
// Latency rule: a card never waits on this. Caller passes a deadline and falls back.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

// Gemini through AI Studio only, never Cloud Console. Key comes from the vault file
// (tools vault write-file) or IA_GEMINI_KEY in the environment. Free tier: 15 rpm,
// 500/day shared, so one call per image, cached, and no retry loop.
const VAULT = process.env.IA_GEMINI_KEY_FILE || '/home/sandbox/.vault/ia-gemini-aistudio-free-0bf4a4/password';
const MODEL = process.env.IA_VISION_MODEL || 'gemini-3.5-flash-lite';
const PARTS = 'evaporation, condensation, precipitation, runoff';
// The model is never asked whether the image shows the concept: it says yes to
// whatever it is handed. It is asked to describe the image with no hint of the
// concept, and the caller compares that description against the concept in code.
const prompt = () => 'Return JSON only, no prose, no reasoning: {"describes":"one short factual line saying what this image shows","text":"any words or symbols visible in the image, verbatim and short, or an empty string","prose_lang":"the natural language of any prose visible in the image, as an English language name, or none when the visible text is only notation, numbers, symbols or bare axis labels","script":"the writing system of the visible text, e.g. Latin, Devanagari, Cyrillic, Hangul, Han, Greek, or none","parts":[{"part":"NAME","box":[x0,y0,x1,y1],"on":"short description"}]}. ' +
  'text is only what is baked into the picture: labels, headings, axis titles, formulas. prose_lang is the language of actual prose, judged from the words themselves, not from the concept; a formula such as S = integral f(x) dx, a chemical symbol or a bare number has no prose, so prose_lang is none. ' +
  'describes must name what is physically in the image, in your own words. ' +
  'box is normalised 0-1, tight around the visible thing that shows that part. Allowed part names, use only these: ' + PARTS + '. Omit a part you cannot see.';

const OR_VAULT = process.env.IA_OPENROUTER_KEY_FILE || '/home/sandbox/.vault/openrouter-api-key-droid-cli-free-models-only-e4e755/password';
const OR_MODELS = (process.env.IA_VISION_FALLBACK || 'google/gemma-4-26b-a4b-it:free,meta/muse-ember-1.1:free,google/gemma-4-31b-it:free').split(',');
const key = () => fs.readFileSync(VAULT, 'utf8').trim();
const orKey = () => { try { return fs.readFileSync(OR_VAULT, 'utf8').trim(); } catch { return process.env.OPENROUTER_API_KEY || ''; } };

// Descriptions are cached by image hash on disk: a re-run never re-spends a call on
// an image we have already described, which is what makes a 32-concept run affordable
// and two runs comparable.
const CACHE = path.join(process.env.IA_DATA_DIR || path.join(process.cwd(), 'data'), 'vision-cache.json');
const readCache = () => { try { return JSON.parse(fs.readFileSync(CACHE, 'utf8')) || {}; } catch { return {}; } };
const writeCache = (o) => { try { fs.mkdirSync(path.dirname(CACHE), { recursive: true }); fs.writeFileSync(CACHE, JSON.stringify(o)); } catch {} };
const hashOf = (b64) => crypto.createHash('sha1').update(b64).digest('hex').slice(0, 20);

// Fallback: a free vision model on the saved OpenRouter key. Free models only, no NVIDIA.
export async function orVision(b64, mime, model, timeoutMs) {
  const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + orKey(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, temperature: 0, max_tokens: 500,
      messages: [{ role: 'user', content: [{ type: 'text', text: prompt() }, { type: 'image_url', image_url: { url: 'data:' + mime + ';base64,' + b64 } }] }] }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const j = await r.json();
  if (j.error) return { error: String(j.error.message || 'openrouter error').slice(0, 120), status: r.status };
  const txt = String(j.choices?.[0]?.message?.content || '');
  const m = txt.match(/\{[\s\S]*\}/);
  if (!m) return { error: 'no json' };
  const o = JSON.parse(m[0]);
  return { describes: String(o.describes || '').slice(0, 220), parts: o.parts || [], text: String(o.text || '').slice(0, 200), proseLang: String(o.prose_lang || 'none').toLowerCase(), script: String(o.script || 'none').toLowerCase() };
}
const clamp01 = (n) => Math.max(0, Math.min(1, Number(n) || 0));

/** Ask the model whether the image shows the concept and, if so, for boxes.
 *  One call, AI Studio endpoint. Never throws. Returns {shows, reason, parts, ms} or {error, ms}. */
export async function askMarks(imagePath, opts = {}) {
  const timeoutMs = opts.timeoutMs || 9000;
  const concept = opts.concept || '';
  const t0 = Date.now();
  let lastOr = '';
  try {
    const b64 = fs.readFileSync(imagePath).toString('base64');
    const mime = /\.png$/i.test(imagePath) ? 'image/png' : 'image/jpeg';
    const h = hashOf(b64);
    // IA_VISION_PRIMARY=openrouter runs the fallback on its own, so the fallback can be
    // measured rather than hoped about.
    const primary = String(process.env.IA_VISION_PRIMARY || 'gemini').toLowerCase();
    const cached = readCache()[h];
    if (cached && cached.describes && cached.proseLang !== undefined) return { ...cached, ms: 0, cached: true };
    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + MODEL + ':generateContent';
    const body = JSON.stringify({
      contents: [{ parts: [{ text: prompt() }, { inline_data: { mime_type: mime, data: b64 } }] }],
      generationConfig: { temperature: 0, maxOutputTokens: 800, responseMimeType: 'application/json' },
    });
    if (primary === 'openrouter') {
      for (const model of OR_MODELS) {
        const alt = await orVision(b64, mime, model, timeoutMs);
        if (alt.describes) { const out = { describes: alt.describes, parts: alt.parts || [], text: alt.text, proseLang: alt.proseLang, script: alt.script, model: 'openrouter:' + model, ms: Date.now() - t0 }; const c0 = readCache(); c0[h] = { describes: out.describes, parts: out.parts, text: out.text, proseLang: out.proseLang, script: out.script, model: out.model }; writeCache(c0); return out; }
        lastOr = alt.error || 'no answer';
      }
      return { error: 'openrouter chain failed: ' + OR_MODELS.join(',') + ' | ' + String(lastOr || ''), unverified: true, ms: Date.now() - t0, model: 'none' };
    }
    const post = () => fetch(url, { method: 'POST', headers: { 'x-goog-api-key': key(), 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(timeoutMs) });
    let r = await post();
    let j = await r.json();
    // One retry only, and only when the model is busy: never a retry loop.
    if (j.error && /high demand|overloaded|503|UNAVAILABLE/i.test(String(j.error.status || '') + ' ' + String(j.error.message || ''))) {
      await new Promise((res2) => setTimeout(res2, 1600));
      r = await post();
      j = await r.json();
    }
    if (j.error) return { error: String(j.error.message || 'gemini error').slice(0, 120), ms: Date.now() - t0, status: r.status };
    const txt = String(j.candidates?.[0]?.content?.parts?.map((p2) => p2.text || '').join('') || '');
    const m = txt.match(/\{[\s\S]*\}/);
    if (!m) return { error: 'no json', ms: Date.now() - t0, raw: txt.slice(0, 200), unverified: true };
    const o = JSON.parse(m[0]);
    const out = { describes: String(o.describes || '').slice(0, 220), parts: o.parts || [], text: String(o.text || '').slice(0, 200), proseLang: String(o.prose_lang || 'none').toLowerCase(), script: String(o.script || 'none').toLowerCase(), model: 'gemini:' + MODEL, ms: Date.now() - t0 };
    const c3 = readCache(); c3[h] = { describes: out.describes, parts: out.parts, text: out.text, proseLang: out.proseLang, script: out.script, model: out.model }; writeCache(c3);
    return out;
  } catch (e) { return { error: e.message, ms: Date.now() - t0 }; }
}

/** Reject boxes that are not a mark: scale first (models often answer 0-1000), then filter. */
export function acceptMarks(parts, opts) {
  // Gemini answers [ymin,xmin,ymax,xmax] on 0-1000; other models answer [x0,y0,x1,y1]
  const out = [];
  for (const p of parts || []) {
    const raw = (p.box || []).map((n) => clamp01(Number(n) / (Math.max(...(p.box || [0]).map(Number)) > 1.5 ? 1000 : 1)));
    if (raw.length !== 4) continue;
    const [y0, x0, y1, x1] = raw;
    const b = [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)];
    const w0 = b[2] - b[0], h0 = b[3] - b[1];
    if (w0 < 0.05 || h0 < 0.05 || w0 * h0 > 0.35) continue;
    const part0 = String(p.part || '').toLowerCase();
    if (!['evaporation', 'condensation', 'precipitation', 'runoff'].includes(part0)) continue;
    if (out.some((o) => o.part === part0)) continue;
    out.push({ part: part0, box: b, on: String(p.on || '').slice(0, 120) });
    continue;
    const w = x1 - x0, h = y1 - y0;
    if (w < 0.05 || h < 0.05) continue;              // too small to be a part
    if (w * h > 0.35) continue;                       // a box over a third of the frame names nothing
    const part = String(p.part || '').toLowerCase();
    if (!['evaporation', 'condensation', 'precipitation', 'runoff'].includes(part)) continue;
    if (out.some((o) => o.part === part)) continue;
    out.push({ part, box: [x0, y0, x1, y1], on: String(p.on || '').slice(0, 120) });
  }
  return out.slice(0, 3);
}
