const URL_ = 'https://openrouter.ai/api/v1/chat/completions';
export const FAST = ['nvidia/nemotron-3.5-super-vl:free', 'particle-ai/particle-1:free', 'nvidia/nemotron-3-ultra-550b-a55b:free', 'nvidia/nemotron-3.5-lightning:free'];
export const SIMM = ['nvidia/nemotron-3.5-super-vl:free', 'nvidia/nemotron-3-ultra-550b-a55b:free', 'particle-ai/particle-1:free', 'nvidia/nemotron-3.5-lightning:free'];
const MODELS = (process.env.IA_MODELS || 'nvidia/nemotron-3-ultra-550b-a55b:free,nvidia/nemotron-3.5-super-vl:free,particle-ai/particle-1:free,nvidia/nemotron-3.5-lightning:free').split(',');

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

export async function chat(messages, opts = {}) {
  if (process.env.IA_GATEWAY !== '1') return legacyChat(messages, opts);
  const gw = await gateway(); const kind = inferKind(opts);
  const r = await gw.call(messages, { kind, models: opts.models, user: opts.user, temperature: opts.temperature ?? 0.6, max_tokens: opts.max_tokens ?? 6000, cacheable: !!opts.cacheable, fallback: opts.fallback, onToken: opts.onToken, session: opts.session, pv: opts.pv, budgetMs: opts.timeoutMs && kind !== 'helper' ? opts.timeoutMs * 1.2 : undefined });
  llmLog.push({ model: r.model, ok: !r.fallback, ms: r.ms ?? 0 }); if (llmLog.length > 200) llmLog.shift();
  return { text: r.text, model: r.model, fallback: !!r.fallback };
}

export async function legacyChat(messages, { max_tokens = 6000, temperature = 0.6, timeoutMs = 150000, models = MODELS } = {}) {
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
      llmLog.push({ model, ok: true, ms: Date.now() - t0 });
      console.log('[llm] ok', model, Date.now() - t0, 'ms');
      return { text, model };
    } catch (e) {
      lastErr = e;
      const entry = { model, ok: false, ms: Date.now() - t0, error: String(e.message || e).slice(0, 200) };
      llmLog.push(entry);
      console.warn('[llm] fallback:', JSON.stringify(entry));
    }
  }
  throw new Error('all models failed: ' + (lastErr?.message || lastErr));
}

export function extractJson(text) {
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fence ? fence[1] : text;
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0 || end < 0) throw new Error('no JSON object in model output');
  const raw = body.slice(start, end + 1);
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

