// Per-call counter for every model call the app makes, so "how did the day's calls go"
// is a number and not a guess. Instrumentation only: it never changes a call or its result.
//
// Token counts are stored in one shape whatever the provider calls them, because a day
// cannot be totalled across OpenRouter, Gemini and Cloudflare while each answers with
// different field names. Prompt and completion are kept apart: on every free route the
// request cap is per call, so the only way to know whether a call was expensive is to see
// which side of it was large.
import fs from 'node:fs';
import path from 'node:path';

const dir = () => path.join(process.env.IA_DATA_DIR || 'data', 'usage');
const day = (d = new Date()) => d.toISOString().slice(0, 10);

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

// OpenRouter/OpenAI: prompt_tokens, completion_tokens, prompt_tokens_details.cached_tokens
// Gemini:            promptTokenCount, candidatesTokenCount, cachedContentTokenCount, thoughtsTokenCount
// Cloudflare:        prompt_tokens, completion_tokens (same as OpenAI)
export function normTokens(u) {
  if (!u || typeof u !== 'object') return null;
  // already in the shape this file writes (a row read back from disk)
  if (typeof u.p === 'number' || typeof u.c === 'number') {
    const p = num(u.p), c = num(u.c);
    return { p, c, t: num(u.t) || p + c, cached: num(u.cached), thought: num(u.thought) };
  }
  const prompt = num(u.prompt_tokens ?? u.promptTokenCount ?? u.input_tokens);
  const completion = num(u.completion_tokens ?? u.candidatesTokenCount ?? u.output_tokens);
  const cached = num(
    (u.prompt_tokens_details && u.prompt_tokens_details.cached_tokens)
    ?? u.cached_tokens
    ?? u.cachedContentTokenCount
    ?? u.cache_read_input_tokens,
  );
  const thought = num(u.thoughtsTokenCount ?? (u.completion_tokens_details && u.completion_tokens_details.reasoning_tokens));
  const total = num(u.total_tokens ?? u.totalTokenCount) || prompt + completion;
  if (!prompt && !completion && !total && !cached) return null;
  return { p: prompt, c: completion, t: total, cached, thought };
}

export function count(kind, provider, model, ok, ms, note = '', tokens = null) {
  try {
    const d = dir();
    fs.mkdirSync(d, { recursive: true });
    fs.appendFileSync(path.join(d, 'usage-' + day() + '.jsonl'),
      JSON.stringify({ ts: new Date().toISOString(), kind, provider, model: String(model || ''), ok: !!ok, ms: ms || 0, note: String(note || '').slice(0, 120), tokens: normTokens(tokens) }) + '\n');
  } catch { /* a counter must never break the call it counts */ }
}

const blank = () => ({ n: 0, ok: 0, failed: 0, ms: 0, tokens: 0, prompt: 0, completion: 0, cached: 0, hits: 0 });

export function usageToday(dateStr) {
  const d = dateStr || day();
  const out = {
    day: d, total: 0, ok: 0, failed: 0, ms: 0,
    tokens: 0, prompt: 0, completion: 0, cached: 0, thought: 0, emptyPaid: 0,
    cacheHits: 0, by: {},
  };
  let txt = '';
  try { txt = fs.readFileSync(path.join(dir(), 'usage-' + d + '.jsonl'), 'utf8'); } catch { return out; }
  for (const line of txt.split('\n')) {
    if (!line.trim()) continue;
    let r; try { r = JSON.parse(line); } catch { continue; }
    const tk = normTokens(r.tokens) || { p: 0, c: 0, t: 0, cached: 0, thought: 0 };
    out.total++; out.ms += r.ms || 0;
    out.tokens += tk.t;
    out.prompt += tk.p;
    out.completion += tk.c;
    out.cached += tk.cached;
    out.thought += tk.thought;
    if (tk.cached > 0) out.cacheHits++;
    if (!r.ok && tk.t) out.emptyPaid += tk.t;
    r.ok ? out.ok++ : out.failed++;
    const k = r.kind + '/' + r.provider + '/' + (r.model || '-');
    const b = out.by[k] || (out.by[k] = blank());
    b.n++; b.ms += r.ms || 0; b.tokens += tk.t;
    b.prompt += tk.p; b.completion += tk.c; b.cached += tk.cached;
    if (tk.cached > 0) b.hits++;
    r.ok ? b.ok++ : b.failed++;
  }
  return out;
}

// The same rows, restricted to a time window, so one build's cost is a measured number instead of
// a day total. A build is a burst of calls: pass the moment it started and the moment it ended.
export function usageWindow(fromMs, toMs = Date.now()) {
  const from = Number(fromMs) || 0, to = Number(toMs) || Date.now();
  const out = { from: new Date(from).toISOString(), to: new Date(to).toISOString(), total: 0, ok: 0, failed: 0, ms: 0, prompt: 0, completion: 0, cached: 0, by: {} };
  const days = new Set();
  for (let t = from; t <= to + 864e5; t += 864e5) days.add(new Date(t).toISOString().slice(0, 10));
  days.add(new Date(to).toISOString().slice(0, 10));
  for (const d of days) {
    let txt = '';
    try { txt = fs.readFileSync(path.join(dir(), 'usage-' + d + '.jsonl'), 'utf8'); } catch { continue; }
    for (const line of txt.split('\n')) {
      if (!line.trim()) continue;
      let r; try { r = JSON.parse(line); } catch { continue; }
      const ts = Date.parse(r.ts);
      if (!(ts >= from && ts <= to)) continue;
      const tk = normTokens(r.tokens) || { p: 0, c: 0, t: 0, cached: 0, thought: 0 };
      out.total++; out.ms += r.ms || 0;
      out.prompt += tk.p; out.completion += tk.c; out.cached += tk.cached;
      r.ok ? out.ok++ : out.failed++;
      const k = (r.kind || '?') + '/' + (r.model || '-');
      const b = out.by[k] || (out.by[k] = { n: 0, ok: 0, failed: 0, ms: 0, prompt: 0, completion: 0, cached: 0 });
      b.n++; b.ms += r.ms || 0; b.prompt += tk.p; b.completion += tk.c; b.cached += tk.cached;
      r.ok ? b.ok++ : b.failed++;
    }
  }
  return out;
}
