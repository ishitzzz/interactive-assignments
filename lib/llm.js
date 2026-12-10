import { modelFamily } from './model-family.js';
import fs from 'node:fs';
import path from 'node:path';
import { count } from './usage.js';
const URL_ = 'https://openrouter.ai/api/v1/chat/completions';
// particle-ai/particle-1:free was dropped: OpenRouter answers "This model is unavailable for
// free" for that slug now, so it was a dead first entry in every chain.
export const FAST = ['google/gemma-4-31b-it:free', 'google/gemma-4-26b-a4b-it:free'];
export const SIMM = ['google/gemma-4-31b-it:free', 'google/gemma-4-26b-a4b-it:free'];
const MODELS = (process.env.IA_MODELS || 'google/gemma-4-31b-it:free,google/gemma-4-26b-a4b-it:free').split(',');

export const llmLog = [];

// ---- gateway (flag IA_GATEWAY=1). Off by default: the legacy path below is unchanged.
import { Gateway } from './gateway.js';
let _gw = null;
export async function gateway() {
  if (_gw) return _gw;
  let db = null; try { db = (await import('./db.js')).db; } catch {}
  const overflow = (process.env.IA_OVERFLOW === '1' ? (process.env.IA_OVERFLOW_MODELS || '') : '').split(',').map((x) => x.trim()).filter(Boolean); // e.g. groq|<model>,gemini|<model>
  _gw = new Gateway({ db, models: MODELS, overflow, dailyCap: Number(process.env.IA_DAILY_CAP || 500) });
  return _gw;
}
// callers that pass nothing keep working: kind is inferred from the options they already pass
const inferKind = (o) => o.kind || (o.timeoutMs && o.timeoutMs <= 40000 ? 'helper' : (o.max_tokens || 0) >= 9000 ? 'sim' : (o.max_tokens || 0) >= 8000 ? 'lesson' : 'bank');

// First balanced {...} object, string- and escape-aware. Ignores any text before it or after it (model chatter, a second object, stray braces).
export function firstJsonObject(text) {
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/); const body = fence && fence[1].includes('{') ? fence[1] : text;
  const start = body.indexOf('{'); if (start < 0) throw new Error('no JSON object in model output');
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < body.length; i++) {
    const c = body[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true; else if (c === '{') depth++; else if (c === '}' && --depth === 0) return body.slice(start, i + 1);
  }
  throw new Error('unbalanced JSON object (output cut off?)');
}
export function fixLatexEscapes(s) {
  return s.replace(/(?<!\\)\\(?=(?:dfrac|tfrac|frac|forall|theta|times|text|tau|tan|top|triangle|to\b|beta|bar|binom|boldsymbol|rho|rightarrow|right|neq|nabla|ne\b|sqrt|cdot|pm|Delta|omega|alpha|sin|cos|vec|mu\b|lambda|pi\b|sum|int\b|left|leq|geq|le\b|ge\b|approx|infty|circ|degree|mathrm|mathbf|operatorname|ldots|dots|quad|hat|perp|parallel|angle|propto|Rightarrow|Leftarrow|leftrightarrow))/g, '\\\\');
}
export function parseJsonTolerant(text) {
  const raw = fixLatexEscapes(firstJsonObject(text));
  try { return JSON.parse(raw); } catch (e) { const fixed = raw.replace(/,\s*([}\]])/g, '$1'); try { return JSON.parse(fixed); } catch { throw new Error('bad JSON: ' + e.message); } }
}
const wantsJson = (messages, kind) => (kind === 'lesson' || kind === 'bank') && /JSON/.test(String(messages[0]?.content || ''));

export async function chat(messages, opts = {}) {
  if (process.env.IA_GATEWAY !== '1' || opts.excludeFamily || opts.deadline) return legacyChat(messages, opts);
  try { return await gatewayChat(messages, opts); }
  catch (e) { // any gateway failure (not a budget stop) falls back to the proven legacy path once
    if (/daily free budget/.test(e.message)) throw e;
    console.warn('[llm] gateway failed, using legacy path:', e.message);
    const r = await legacyChat(messages, opts); llmLog.push({ model: r.model, ok: true, ms: 0, via: 'legacy-fallback' }); return r;
  }
}

async function gatewayChat(messages, opts = {}) {
  const gw = await gateway(); const kind = inferKind(opts);
  const jsonWanted = wantsJson(messages, kind);
  const r = await gw.call(messages, { kind, models: opts.models, user: opts.user, temperature: opts.temperature ?? 0.6, max_tokens: opts.max_tokens ?? 6000, cacheable: !!opts.cacheable, fallback: opts.fallback, onToken: opts.onToken, session: opts.session, pv: opts.pv, budgetMs: opts.timeoutMs && kind !== 'helper' ? opts.timeoutMs * 1.2 : undefined });
  if (jsonWanted && !r.fallback) { // validate here so a bad parse can fall back before the caller sees it
    try { parseJsonTolerant(r.text); }
    catch (e) { gw.saveRaw(kind, r.model, e.message, r.text); throw new Error('unparseable JSON from ' + r.model + ': ' + e.message); }
  }
  count('llm', 'gateway', r.model, !r.fallback, r.ms ?? 0, opts.pv || '');
  llmLog.push({ model: r.model, ok: !r.fallback, ms: r.ms ?? 0, pv: opts.pv || '' }); if (llmLog.length > 200) llmLog.shift();
  return { text: r.text, model: r.model, fallback: !!r.fallback };
}

// ---- Non-OpenRouter text providers. One capped provider must not take the whole app down:
// OpenRouter's free models are capped per account per day, and until now they were the only
// text path there was. Same rule as vision: a provider that answers with nothing usable is
// marked out for this run and the chain moves on.
const DEAD = new Map();
const isDead = (p) => DEAD.has(p);
const markDead = (p, why) => { if (!DEAD.has(p)) { DEAD.set(p, String(why || '').slice(0, 90)); console.warn('[llm] provider out for this run:', p, String(why || '').slice(0, 90)); } };
const OUT = /quota|429|RESOURCE_EXHAUSTED|401|403|unauthor|not found|no such model/i;
const vaultFile = (dir, f) => { try { const p = dir.startsWith('/') ? path.join(dir, f) : path.join(process.env.HOME || '/home/sandbox', '.vault', dir, f); return fs.readFileSync(p, 'utf8').trim(); } catch { return ''; } };
const CF_TEXT_DIR = process.env.IA_CF_DIR || path.join(process.env.HOME || '/home/sandbox', '.vault', 'cloudflare-workers-ai-assignloop-vision-9d2e14');
const CF_TEXT_MODEL = process.env.IA_CF_TEXT_MODEL || '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const GEM_DIR = process.env.IA_GEMINI_DIR || path.join(process.env.HOME || '/home/sandbox', '.vault', 'ia-gemini-aistudio-free-0bf4a4');
const GEM_TEXT_MODEL = process.env.IA_GEMINI_TEXT_MODEL || 'gemini-3.5-flash-lite';

const splitMessages = (messages) => {
  const sys = messages.find((m) => m.role === 'system');
  const rest = messages.filter((m) => m.role !== 'system').map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n\n');
  return { sys: sys ? String(sys.content) : '', user: rest };
};

async function cfText(messages, maxTokens, temperature, timeoutMs) {
  const token = process.env.CF_API_TOKEN || vaultFile(CF_TEXT_DIR, 'password');
  const account = process.env.CF_ACCOUNT_ID || vaultFile(CF_TEXT_DIR, 'account');
  if (!token || !account) throw new Error('cloudflare creds missing');
  const t0 = Date.now();
  const r = await fetch('https://api.cloudflare.com/client/v4/accounts/' + account + '/ai/run/' + CF_TEXT_MODEL, {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages, max_tokens: Math.min(maxTokens, 8000), temperature }), signal: AbortSignal.timeout(timeoutMs),
  });
  const j = await r.json();
  if (!j.success) throw new Error('cloudflare: ' + String((j.errors && j.errors[0] && j.errors[0].message) || 'error').slice(0, 120));
  const out = j.result && (typeof j.result.response === 'string' ? j.result.response : JSON.stringify(j.result.response || ''));
  return { text: out || '', model: 'cloudflare:' + CF_TEXT_MODEL, ms: Date.now() - t0 };
}

async function geminiText(messages, maxTokens, temperature, timeoutMs) {
  const key = process.env.GEMINI_API_KEY || vaultFile(GEM_DIR, 'password');
  if (!key) throw new Error('gemini key missing');
  const { sys, user } = splitMessages(messages);
  const t0 = Date.now();
  const body = { contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: { temperature, maxOutputTokens: Math.min(maxTokens, 8000), responseMimeType: /JSON/.test(user + sys) ? 'application/json' : 'text/plain' } };
  if (sys) body.systemInstruction = { parts: [{ text: sys }] };
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + GEM_TEXT_MODEL + ':generateContent', { method: 'POST', headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
  const j = await r.json();
  if (j.error) throw new Error('gemini: ' + String(j.error.message || 'error').slice(0, 120));
  const out = String(j.candidates?.[0]?.content?.parts?.map((x) => x.text || '').join('') || '');
  return { text: out, model: 'gemini:' + GEM_TEXT_MODEL, ms: Date.now() - t0 };
}

// Groq, free plan: 30 req/min, 1,000 req/day and 200k tokens/day, counted separately per model.
// 8k tokens/min is the real ceiling, so one call at a time per model; reasoning tokens bill as
// completion, hence reasoning_effort low for the gpt-oss models.
const GROQ_DIR = process.env.IA_GROQ_DIR || path.join(process.env.HOME || '/home/sandbox', '.vault', 'groq-api-key-assignloop-vision-fallback-6c1f3a');
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODELS = (process.env.IA_GROQ_MODELS || 'openai/gpt-oss-120b,openai/gpt-oss-20b,qwen/qwen3.8-27b').split(',').map((x) => x.trim()).filter(Boolean);

async function groqText(messages, maxTokens, temperature, timeoutMs, model) {
  const key = process.env.GROQ_API_KEY || vaultFile(GROQ_DIR, 'password');
  if (!key) throw new Error('groq key missing');
  const t0 = Date.now();
  const body = { model, messages, max_tokens: Math.min(maxTokens, 8000), temperature };
  if (/^openai\//.test(model)) body.reasoning_effort = 'low';
  if (/JSON/.test(String(messages[0] && messages[0].content || ''))) body.response_format = { type: 'json_object' };
  const r = await fetch(GROQ_URL, { method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error('groq: ' + String((j && j.error && j.error.message) || ('HTTP ' + r.status)).slice(0, 140));
  const text = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
  // Groq reports usage on every call; without it the counter stores null and a token cost
  // nobody measured becomes a number someone invents later.
  const u = j && j.usage ? { prompt_tokens: j.usage.prompt_tokens, completion_tokens: j.usage.completion_tokens, total_tokens: j.usage.total_tokens } : null;
  return { text: text || '', model: 'groq:' + model, ms: Date.now() - t0, tokens: u };
}

const CAP_TEXT = 'Every free model we use is out of allowance right now. Your inputs are saved, so nothing is lost. Some of them come back within a few minutes; the OpenRouter free allowance resets at 5:30 AM IST.';

export async function legacyChat(messages, { max_tokens = 6000, temperature = 0.6, timeoutMs = 150000, models = MODELS, pv = '', groqFirst = [], excludeFamily, deadline } = {}) {
  const key = process.env.OPENROUTER_API_KEY;
  let lastErr;
  const limit = (requested) => {
    const remaining = deadline ? deadline - Date.now() : requested;
    if (remaining <= 0) throw new Error('Lesson generation time budget expired.');
    return Math.min(requested, remaining);
  };
  const excluded = (m) => excludeFamily && modelFamily(m) === excludeFamily;

  // Order: Groq (a separate daily bucket per model), then Gemini direct, then Cloudflare Workers AI,
  // then OpenRouter free as the last resort. OpenRouter's free allowance is the one that runs out
  // first and stays out, so it no longer leads the chain.
  // A caller may name the model it wants tried first (the key checker asks for the strongest free
  // model); the rest of the chain still follows, so one rate limit does not lose the call.
  const order = groqFirst && groqFirst.length ? [...groqFirst, ...GROQ_MODELS.filter((m) => !groqFirst.includes(m))] : GROQ_MODELS;
  if (groqFirst && groqFirst.length) console.log('[llm] groq order for this call:', order.join(', '));
  for (const model of order) {
    if (excluded(model)) continue;
    limit(timeoutMs);
    const name = 'groq:' + model;
    if (isDead(name)) { console.log('[llm] groq skip', model, '(cooling after a failure, next in order)'); continue; }
    try {
      const r = await groqText(messages, max_tokens, temperature, limit(Math.max(timeoutMs, 90000)), model);
      if (!r.text || !r.text.trim()) { markDead(name, '200 with empty body'); count('llm', 'groq', model, false, r.ms, 'empty body'); continue; }
      count('llm', 'groq', model, true, r.ms, pv, r.tokens || null);
      llmLog.push({ model: r.model, ok: true, ms: r.ms, pv });
      console.log('[llm] groq ok', model, r.ms, 'ms');
      return { text: r.text, model: r.model };
    } catch (e) {
      lastErr = e;
      if (OUT.test(String(e.message))) markDead(name, e.message);
      count('llm', 'groq', model, false, 0, String(e.message || '').slice(0, 90));
      llmLog.push({ model: name, ok: false, pv, ms: 0, error: String(e.message || e).slice(0, 200) });
      console.warn('[llm] groq failed:', model, e.message);
    }
  }

  for (const [name, fn] of [['gemini', geminiText], ['cloudflare', cfText]]) {
    if (isDead(name) || excluded(name === 'gemini' ? GEM_TEXT_MODEL : CF_TEXT_MODEL)) continue;
    limit(timeoutMs);
    try {
      const r = await fn(messages, max_tokens, temperature, limit(Math.max(timeoutMs, 90000)));
      if (!r.text || !r.text.trim()) { markDead(name, '200 with empty body'); count('llm', name, r.model, false, r.ms, 'empty body'); continue; }
      count('llm', name, r.model, true, r.ms, pv);
      llmLog.push({ model: r.model, ok: true, ms: r.ms, pv });
      console.log('[llm] fallback provider ok', r.model, r.ms, 'ms');
      return { text: r.text, model: r.model };
    } catch (e) {
      lastErr = lastErr || e;
      if (OUT.test(String(e.message))) markDead(name, e.message);
      count('llm', name, name, false, 0, String(e.message || '').slice(0, 90));
      console.warn('[llm] fallback provider failed:', name, e.message);
    }
  }

  for (const model of key ? models : []) {
    if (excluded(model)) continue;
    limit(timeoutMs);
    const t0 = Date.now();
    try {
      const r = await fetch(URL_, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, messages, max_tokens, temperature, reasoning: { enabled: false } }),
        signal: AbortSignal.timeout(limit(timeoutMs)),
      });
      const j = await r.json();
      const text = j?.choices?.[0]?.message?.content;
      if (!text) throw new Error(j?.error?.message || `empty response (${r.status})`);
      count('llm', 'openrouter', model, true, Date.now() - t0, pv);
      llmLog.push({ model, ok: true, ms: Date.now() - t0, pv });
      console.log('[llm] ok', model, Date.now() - t0, 'ms');
      return { text, model };
    } catch (e) {
      lastErr = e;
      count('llm', 'openrouter', model, false, Date.now() - t0, String(e.message || e).slice(0, 90));
      const entry = { model, ok: false, pv, ms: Date.now() - t0, error: String(e.message || e).slice(0, 200) };
      llmLog.push(entry);
      console.warn('[llm] fallback:', JSON.stringify(entry));
    }
  }

  const msg = /free-models-per-day|429|quota|RESOURCE_EXHAUSTED|rate limit/i.test(String(lastErr?.message || '')) ? CAP_TEXT : 'all models failed: ' + (lastErr?.message || lastErr);
  throw new Error(msg);
}

function firstObject(body) {
  const start = body.indexOf('{');
  if (start < 0) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < body.length; i++) {
    const c = body[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}') { depth--; if (!depth) return body.slice(start, i + 1); }
  }
  return null;
}
export function extractJson(text) {
  if (process.env.IA_GATEWAY === '1') return parseJsonTolerant(text);
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fence ? fence[1] : text;
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0 || end < 0) throw new Error('no JSON object in model output');
  const first = firstObject(body);
  const raw = fixLatexEscapes(first || body.slice(start, end + 1));
  try { return JSON.parse(raw); } catch (e) {
    const fixed = raw.replace(/,\s*([}\]])/g, '$1').replace(/[\u0000-\u001f]+/g, (c) => (c === '\n' ? '\\n' : ' '));
    try { return JSON.parse(fixed); } catch { throw new Error('bad JSON: ' + e.message); }
  }
}

export function extractHtml(text) {
  const fence = text.match(/```(?:html)?\s*([\s\S]*?)```/);
  const body = (fence ? fence[1] : text).trim();
  const i = body.search(/<!doctype html|<html/i);
  if (i < 0) throw new Error('no HTML in model output');
  return body.slice(i);
}

