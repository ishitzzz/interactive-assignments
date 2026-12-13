// One vision call per image, at generation time. Returns callout marks or null.
// Latency rule: a card never waits on this. Caller passes a deadline and falls back.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { labelProblem } from './figcheck.mjs';

// Gemini through AI Studio only, never Cloud Console. Key comes from the vault file
// (tools vault write-file) or IA_GEMINI_KEY in the environment. Free tier: 15 rpm,
// 500/day shared, so one call per image, cached, and no retry loop.
const VAULT = process.env.IA_GEMINI_KEY_FILE || '/home/sandbox/.vault/ia-gemini-aistudio-free-0bf4a4/password';
const MODEL = process.env.IA_VISION_MODEL || 'gemini-3.5-flash-lite';
const PARTS = 'evaporation, condensation, precipitation, runoff';
// The model is never asked whether the image shows the concept: it says yes to
// whatever it is handed. It is asked to describe the image with no hint of the
// concept, and the caller compares that description against the concept in code.
// The allowed part names used to be a fixed water-cycle list, so every image outside that one topic
// came back with no parts at all and the figure was refused as "an image block with no annotations".
// The parts now come from the concept the picture is for: the model names what it can actually see.
const partsRule = (concept) => concept
  ? 'parts: name the visible things that matter for "' + concept + '", three to six of them, each a short noun phrase of one to four words naming something physically in the picture. No sentences, no verbs, no restating the concept. Omit any part you cannot actually see.'
  : 'parts: name the visible things a reader would point at in this picture, three to six of them, each a short noun phrase of one to four words. No sentences. Omit any part you cannot actually see.';
const prompt = (concept) => 'Return JSON only, no prose, no reasoning: {"describes":"one short factual line saying what this image shows","text":"any words or symbols visible in the image, verbatim and short, or an empty string","prose_lang":"the natural language of any prose visible in the image, as an English language name, or none when the visible text is only notation, numbers, symbols or bare axis labels","script":"the writing system of the visible text, e.g. Latin, Devanagari, Cyrillic, Hangul, Han, Greek, or none","parts":[{"part":"NAME","box":[x0,y0,x1,y1],"on":"short description"}]}. ' +
  'text is only what is baked into the picture: labels, headings, axis titles, formulas. prose_lang is the language of actual prose, judged from the words themselves, not from the concept; a formula such as S = integral f(x) dx, a chemical symbol or a bare number has no prose, so prose_lang is none. ' +
  'describes must name what is physically in the image, in your own words. ' +
  'box is normalised 0-1, tight around the visible thing that shows that part. ' + partsRule(concept);

const OR_VAULT = process.env.IA_OPENROUTER_KEY_FILE || '/home/sandbox/.vault/openrouter-api-key-droid-cli-free-models-only-e4e755/password';
// muse-ember-1.1 was removed: it answers 200 with null content, so every call to it is a
// spent request that produces nothing.
const OR_MODELS = (process.env.IA_VISION_FALLBACK || 'google/gemma-4-26b-a4b-it:free,google/gemma-4-31b-it:free').split(',');
// A provider that has already told us it is out - quota, auth, missing model - is not asked
// again in this process. Without this, every candidate paid a dead Gemini call first.
const DEAD = new Map();
const isDead = (p) => DEAD.has(p);
const markDead = (p, why) => { if (!DEAD.has(p)) { DEAD.set(p, String(why || '').slice(0, 80)); console.warn('[vision] provider out for this run:', p, String(why || '').slice(0, 80)); } };
const OUT_RE = /quota|429|RESOURCE_EXHAUSTED|401|403|unauthor|creds missing|no such model|not found/i;
const key = () => fs.readFileSync(VAULT, 'utf8').trim();
const orKey = () => { try { return fs.readFileSync(OR_VAULT, 'utf8').trim(); } catch { return process.env.OPENROUTER_API_KEY || ''; } };

// Descriptions are cached by image hash on disk: a re-run never re-spends a call on
// an image we have already described, which is what makes a 32-concept run affordable
// and two runs comparable.
const CACHE = path.join(process.env.IA_DATA_DIR || path.join(process.cwd(), 'data'), 'vision-cache.json');
const readCache = () => { try { return JSON.parse(fs.readFileSync(CACHE, 'utf8')) || {}; } catch { return {}; } };
const writeCache = (o) => { try { fs.mkdirSync(path.dirname(CACHE), { recursive: true }); fs.writeFileSync(CACHE, JSON.stringify(o)); } catch {} };
// Identity of an image is the hash of its bytes, and nothing else. Every answer carries the
// hash of the bytes it described, the cache entry stores it, and the caller checks it, so a
// description can never be attached to a candidate it was not asked about.
export const hashOf = (b64) => crypto.createHash('sha1').update(b64).digest('hex');
const CACHE_VER = 'v3';
const cacheKeyOf = (h) => CACHE_VER + ':' + h;
// A cache entry counts only when it was written for these exact bytes and carries a usable
// description. An entry with no describes, or one recorded against different bytes, is no hit.
export const cacheHit = (cache, h) => {
  const e = cache && cache[cacheKeyOf(h)];
  if (!e || e.bytesHash !== h) return null;
  if (!String(e.describes || '').trim() || e.proseLang === undefined) return null;
  return e;
};
export const describesUsable = (d) => String(d || '').trim().length >= 3;

// Fallback: a free vision model on the saved OpenRouter key. Free models only, no NVIDIA.
export async function orVision(b64, mime, model, timeoutMs, concept) {
  const t = Date.now();
  const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + orKey(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, temperature: 0, max_tokens: 500,
      messages: [{ role: 'user', content: [{ type: 'text', text: prompt(concept) }, { type: 'image_url', image_url: { url: 'data:' + mime + ';base64,' + b64 } }] }] }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const j = await r.json();
  if (j.error) { count('vision', 'openrouter', model, false, Date.now() - t, String(j.error.message || '').slice(0, 60)); return { error: String(j.error.message || 'openrouter error').slice(0, 120), status: r.status }; }
  const txt = String(j.choices?.[0]?.message?.content || '');
  count('vision', 'openrouter', model, !!txt.trim(), Date.now() - t, txt.trim() ? 'ok' : 'empty body', j.usage);
  const m = txt.match(/\{[\s\S]*\}/);
  if (!m) return { error: 'no json', empty: !txt.trim(), usage: j.usage };
  const o = JSON.parse(m[0]);
  return { describes: String(o.describes || '').slice(0, 220), parts: o.parts || [], text: String(o.text || '').slice(0, 200), proseLang: String(o.prose_lang || 'none').toLowerCase(), script: String(o.script || 'none').toLowerCase() };
}
function cfSalvage(txt) {
  const t = String(txt || '');
  const tries = [t.match(/\{[\s\S]*\}/), t.match(/\{[\s\S]*$/), t.match(/\{[\s\S]*?\}(?=[^}]*$)/)];
  for (const m of tries) {
    if (!m) continue;
    let body = m[0];
    const open = (body.match(/\{/g) || []).length, close = (body.match(/\}/g) || []).length;
    if (close < open) body = body + '}'.repeat(open - close);
    try { const o = JSON.parse(body); if (o && typeof o === 'object') return o; } catch { /* next */ }
  }
  // last resort: pull the fields out by hand
  const d = t.match(/"describes"\s*:\s*"([^"]{5,})"/);
  if (!d) return null;
  const g = (k) => { const m = t.match(new RegExp('"' + k + '"\\s*:\\s*"([^"]*)"')); return m ? m[1] : ''; };
  return { describes: d[1], text: g('text'), prose_lang: g('prose_lang') || 'none', script: g('script') || 'none' };
}
import { count } from './usage.js';
const clamp01 = (n) => Math.max(0, Math.min(1, Number(n) || 0));

/** Ask the model whether the image shows the concept and, if so, for boxes.
 *  One call, AI Studio endpoint. Never throws. Returns {shows, reason, parts, ms} or {error, ms}. */

// A genuinely independent reader: Cloudflare Workers AI runs its own vision model on its
// own hardware, so when the Google quota is gone this still answers. Same prompt, same
// JSON contract, and the serving model is named on every row.
const CF_MODEL = process.env.IA_CF_MODEL || '@cf/meta/llama-3.2-11b-vision-instruct';
// The small model cannot hold the full marks schema, so it answers the four fields that
// matter for the language rule and marks stay empty: no mark beats a wrong mark.
const CF_PROMPT = 'Return JSON only, no prose: {"describes":"one short factual line saying what this image shows","text":"any words visible in the image, verbatim and short, or an empty string","prose_lang":"the natural language of any prose in that text, as an English language name, or none when the text is only notation, numbers, symbols or bare axis labels","script":"the writing system of the visible text, e.g. Latin, Devanagari, Cyrillic, Hangul, or none"}';
const CF_DIR = process.env.IA_CF_DIR || (process.env.HOME || '/home/sandbox') + '/.vault/cloudflare-workers-ai-assignloop-vision-9d2e14';
const cfCreds = () => {
  try { return { token: fs.readFileSync(CF_DIR + '/password', 'utf8').trim(), account: fs.readFileSync(CF_DIR + '/account', 'utf8').trim() }; } catch { return null; }
};
async function cfVision(b64, mime, timeoutMs) {
  const c = cfCreds();
  if (!c || !c.token || !c.account) return { error: 'cloudflare creds missing' };
  const t = Date.now();
  try {
    const r = await fetch('https://api.cloudflare.com/client/v4/accounts/' + c.account + '/ai/run/' + CF_MODEL, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + c.token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: [
        { type: 'text', text: CF_PROMPT },
        { type: 'image_url', image_url: { url: 'data:' + mime + ';base64,' + b64 } },
      ] }] }),
      signal: AbortSignal.timeout(Math.max(timeoutMs, 20000)),
    });
    const j = await r.json();
    if (!j.success) { count('vision', 'cloudflare', CF_MODEL, false, Date.now() - t, 'api error'); return { error: String((j.errors && j.errors[0] && j.errors[0].message) || 'cloudflare error').slice(0, 120), ms: Date.now() - t }; }
    const raw = j.result && j.result.response;
    const txt = typeof raw === 'string' ? raw : JSON.stringify(raw || {});
    // The small model often wraps the object in prose or drops the closing brace.
    // Salvage it rather than throwing the answer away.
    let o = cfSalvage(txt);
    // Only a body worth salvaging is retried. An empty answer marks the provider out
    // instead: paying twice for nothing is the failure we are fixing.
    if (!o && !String(txt).trim()) {
      markDead('cloudflare', '200 with empty body');
      count('vision', 'cloudflare', CF_MODEL, false, Date.now() - t, 'empty body', j.result && j.result.usage);
      return { error: 'cloudflare empty body', ms: Date.now() - t, raw: String(txt).slice(0, 80) };
    }
    if (!o) {
      // one retry, shorter instruction: ask for the one field that decides the row
      try {
        const r2 = await fetch('https://api.cloudflare.com/client/v4/accounts/' + c.account + '/ai/run/' + CF_MODEL, {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + c.token, 'Content-Type': 'application/json' },
          body: JSON.stringify({ messages: [{ role: 'user', content: [
            { type: 'text', text: 'Answer with JSON only: {"describes":"one short factual line saying what this image shows","text":"visible words verbatim or empty","prose_lang":"language of any prose, or none","script":"writing system, or none"}' },
            { type: 'image_url', image_url: { url: 'data:' + mime + ';base64,' + b64 } },
          ] }] }),
          signal: AbortSignal.timeout(Math.max(timeoutMs, 20000)),
        });
        const j2 = await r2.json();
        const raw2 = j2.result && j2.result.response;
        o = cfSalvage(typeof raw2 === 'string' ? raw2 : JSON.stringify(raw2 || {}));
      } catch { /* fall through to the error below */ }
    }
    if (!o || !o.describes) {
      // A 200 with nothing usable is worse than a 429: it costs a completion and tells us
      // nothing. Treat it as the provider being out, so it is not asked again this run.
      markDead('cloudflare', 'empty body on a 200');
      count('vision', 'cloudflare', CF_MODEL, false, Date.now() - t, 'empty body', j.result && j.result.usage);
      return { error: 'cloudflare empty body', ms: Date.now() - t, raw: txt.slice(0, 160) };
    }
    if (!o.describes) return { error: 'cloudflare no describes', ms: Date.now() - t, raw: txt.slice(0, 160) };
    count('vision', 'cloudflare', CF_MODEL, true, Date.now() - t, 'ok', j.result && j.result.usage);
    return {
      describes: String(o.describes || '').slice(0, 220), parts: o.parts || [],
      text: String(o.text || '').slice(0, 200),
      proseLang: String(o.prose_lang || 'none').toLowerCase(), script: String(o.script || 'none').toLowerCase(),
      model: 'cloudflare:' + CF_MODEL, ms: Date.now() - t,
    };
  } catch (e) { count('vision', 'cloudflare', CF_MODEL, false, Date.now() - t, e.message); return { error: 'cloudflare ' + e.message, ms: Date.now() - t }; }
}

export async function askMarks(imagePath, opts = {}) {
  // expectHash is the hash of the bytes the caller handed us. When the bytes we read do not
  // hash to it, the answer is thrown away: a description can only ever describe the candidate
  // it was asked about.
  const expectHash = opts.expectHash || '';
  const timeoutMs = opts.timeoutMs || 9000;
  const concept = opts.concept || '';
  const t0 = Date.now();
  let lastOr = '';
  try {
    const b64 = fs.readFileSync(imagePath).toString('base64');
    const mime = /\.png$/i.test(imagePath) ? 'image/png' : 'image/jpeg';
    const h = hashOf(b64);
    if (expectHash && h !== expectHash) return { error: 'image bytes changed between fetch and describe (described ' + h.slice(0, 12) + ', expected ' + String(expectHash).slice(0, 12) + ')', unverified: true, ms: Date.now() - t0, model: 'none' };
    // IA_VISION_PRIMARY=openrouter runs the fallback on its own, so the fallback can be
    // measured rather than hoped about.
    const primary = String(process.env.IA_VISION_PRIMARY || 'gemini').toLowerCase();
    const cached = cacheHit(readCache(), h);
    if (cached) return { ...cached, hash: h, ms: 0, cached: true };
    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + MODEL + ':generateContent';
    const body = JSON.stringify({
      contents: [{ parts: [{ text: prompt(concept) }, { inline_data: { mime_type: mime, data: b64 } }] }],
      generationConfig: { temperature: 0, maxOutputTokens: 800, responseMimeType: 'application/json' },
    });
    if (primary === 'openrouter') {
      for (const model of OR_MODELS) {
        const alt = await orVision(b64, mime, model, timeoutMs, concept);
        if (alt.describes) { const out = { describes: alt.describes, parts: alt.parts || [], text: alt.text, proseLang: alt.proseLang, script: alt.script, model: 'openrouter:' + model, ms: Date.now() - t0 }; const c0 = readCache(); c0[cacheKeyOf(h)] = { bytesHash: h, describes: out.describes, parts: out.parts, text: out.text, proseLang: out.proseLang, script: out.script, model: out.model }; writeCache(c0); return { ...out, hash: h }; }
        lastOr = alt.error || 'no answer';
      }
      return { error: 'openrouter chain failed: ' + OR_MODELS.join(',') + ' | ' + String(lastOr || ''), unverified: true, ms: Date.now() - t0, model: 'none' };
    }
    const post = () => fetch(url, { method: 'POST', headers: { 'x-goog-api-key': key(), 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(timeoutMs) });
    const skipGemini = isDead('gemini');
    let r = skipGemini ? { json: async () => ({ error: { message: 'gemini out for this run: ' + DEAD.get('gemini'), status: 'DEAD' } }) } : await post();
    let j = await r.json();
    // A 200 with an empty or unusable body is an error, not an answer: it must fall through
    // to the next provider instead of ending the candidate, and it marks Gemini out for the
    // rest of the run because paying for nothing once is enough.
    const gText0 = String(j.candidates?.[0]?.content?.parts?.map((x) => x.text || '').join('') || '');
    if (!j.error && !gText0.trim()) { markDead('gemini', '200 with empty body'); j = { error: { message: 'gemini empty body on a 200' }, usageMetadata: j.usageMetadata }; }
    if (!skipGemini) count('vision', 'gemini', MODEL, !j.error, Date.now() - t0, j.error ? String(j.error.message || '').slice(0, 60) : 'ok', j.usageMetadata);
    // One retry only, and only when the model is busy: never a retry loop.
    if (!skipGemini && j.error && /high demand|overloaded|503|UNAVAILABLE/i.test(String(j.error.status || '') + ' ' + String(j.error.message || ''))) {
      await new Promise((res2) => setTimeout(res2, 1600));
      r = await post();
      j = await r.json();
    }
    if (j.error) {
      const gErr = String(j.error.message || 'gemini error').slice(0, 120);
      if (OUT_RE.test(gErr)) markDead('gemini', gErr);
      // Independent provider first, then the OpenRouter chain (which proxies the same
      // Google quota, so it is a retry, not a fallback).
      const cf = isDead('cloudflare') ? { error: 'cloudflare out for this run: ' + DEAD.get('cloudflare') } : await cfVision(b64, mime, timeoutMs);
      if (cf.error && OUT_RE.test(String(cf.error))) markDead('cloudflare', cf.error);
      if (cf.describes) {
        const out = { describes: cf.describes, parts: cf.parts || [], text: cf.text, proseLang: cf.proseLang, script: cf.script, model: cf.model, ms: Date.now() - t0 };
        const c4 = readCache(); c4[cacheKeyOf(h)] = { bytesHash: h, describes: out.describes, parts: out.parts, text: out.text, proseLang: out.proseLang, script: out.script, model: out.model }; writeCache(c4);
        return { ...out, hash: h };
      }
      for (const model of OR_MODELS) {
        if (isDead('or:' + model)) { lastOr = 'skipped, out for this run'; continue; }
        const alt = await orVision(b64, mime, model, timeoutMs, concept);
        if (alt.error && (OUT_RE.test(String(alt.error)) || alt.empty)) markDead('or:' + model, alt.empty ? '200 with empty body' : alt.error);
        if (alt.describes) { const out = { describes: alt.describes, parts: alt.parts || [], text: alt.text, proseLang: alt.proseLang, script: alt.script, model: 'openrouter:' + model, ms: Date.now() - t0 }; const c5 = readCache(); c5[cacheKeyOf(h)] = { bytesHash: h, describes: out.describes, parts: out.parts, text: out.text, proseLang: out.proseLang, script: out.script, model: out.model }; writeCache(c5); return { ...out, hash: h }; }
        lastOr = alt.error || 'no answer';
      }
      // allDown only when every provider was out of capacity. A provider that answered
      // badly is a per-candidate rejection, not a reason to stop the whole row.
      const cfErr = String(cf.error || 'no answer');
      const allDown = /quota|429|RESOURCE_EXHAUSTED|unavailable|401|403|creds missing/i.test(cfErr) && /quota|429|RESOURCE_EXHAUSTED|unavailable/i.test(String(lastOr || ''));
      return { error: 'gemini: ' + gErr + ' | cloudflare: ' + cfErr.slice(0, 90) + ' | openrouter: ' + String(lastOr || '').slice(0, 90), unverified: true, allDown, ms: Date.now() - t0, model: 'none' };
    }
    const txt = String(j.candidates?.[0]?.content?.parts?.map((p2) => p2.text || '').join('') || '');
    const m = txt.match(/\{[\s\S]*\}/);
    if (!m) { if (!txt.trim()) markDead('gemini', '200 with empty body'); return { error: 'no json', ms: Date.now() - t0, raw: txt.slice(0, 200), unverified: true }; }
    const o = JSON.parse(m[0]);
    if (!describesUsable(o.describes)) return { error: 'gemini answered with no usable description', unverified: true, ms: Date.now() - t0, model: 'gemini:' + MODEL };
    const out = { describes: String(o.describes || '').slice(0, 220), parts: o.parts || [], text: String(o.text || '').slice(0, 200), proseLang: String(o.prose_lang || 'none').toLowerCase(), script: String(o.script || 'none').toLowerCase(), model: 'gemini:' + MODEL, ms: Date.now() - t0 };
    const c3 = readCache(); c3[cacheKeyOf(h)] = { bytesHash: h, describes: out.describes, parts: out.parts, text: out.text, proseLang: out.proseLang, script: out.script, model: out.model }; writeCache(c3);
    return { ...out, hash: h };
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
    // The part name is judged by its shape, not by a list of four water-cycle words. That list was
    // the second half of the same bug as the prompt: even when the model named a real part, this
    // filter dropped it unless it happened to be evaporation, condensation, precipitation or runoff.
    // labelProblem already refuses a name that is a sentence stub ("If a small") and accepts a noun
    // phrase, which is exactly the distinction that matters here.
    const part0 = String(p.part || '').trim();
    const bad = labelProblem(part0, 24, 'part');
    if (bad && !bad.startsWith('WARN:')) continue;
    const key0 = part0.toLowerCase();
    if (out.some((o) => o.part.toLowerCase() === key0)) continue;
    out.push({ part: part0, box: b, on: String(p.on || '').slice(0, 120) });
  }
  return out.slice(0, 6);
}
