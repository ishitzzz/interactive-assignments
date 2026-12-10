import { count } from './usage.js';
const URL_ = 'https://openrouter.ai/api/v1/chat/completions';
export const FAST = ['particle-ai/particle-1:free', 'google/gemma-4-31b-it:free', 'google/gemma-4-26b-a4b-it:free'];
export const SIMM = ['particle-ai/particle-1:free', 'google/gemma-4-31b-it:free', 'google/gemma-4-26b-a4b-it:free'];
const MODELS = (process.env.IA_MODELS || 'particle-ai/particle-1:free,google/gemma-4-31b-it:free,google/gemma-4-26b-a4b-it:free').split(',');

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
  if (process.env.IA_GATEWAY !== '1') return legacyChat(messages, opts);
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

export async function legacyChat(messages, { max_tokens = 6000, temperature = 0.6, timeoutMs = 150000, models = MODELS, pv = '' } = {}) {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error('OPENROUTER_API_KEY is not set');
  let lastErr;
  for (const model of models) {
    const t0 = Date.now();
    try {
      const r = await fetch(URL_, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, messages, max_tokens, temperature, reasoning: { enabled: false } }),
        signal: AbortSignal.timeout(timeoutMs),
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
  throw new Error('all models failed: ' + (lastErr?.message || lastErr));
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

