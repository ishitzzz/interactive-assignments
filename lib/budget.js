// Per provider and model budget for the free tiers, keyed by the UTC day, plus the parking that
// stops us hammering a provider that has already said no.
//
// Two rules this file exists to enforce:
//   1. A call that would take a provider past what it has left today is refused before it is sent,
//      so a build fails early and loudly instead of half-building on fumes.
//   2. A 429 parks that provider until its retry-after (or its reset), and nothing retries the same
//      stage on the same provider twice running.
//
// The day key is UTC on purpose: every provider resets on its own clock, but one key we can reason
// about beats four we cannot, and the log stays comparable across providers.
import fs from 'node:fs';
import path from 'node:path';

const dayKey = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);
const storePath = () => path.join(process.env.IA_DATA_DIR || 'data', 'budget.json');

// Budgets are calls and tokens per provider+model per UTC day. A null value means "not configured",
// which is not the same as zero: an unconfigured provider is allowed and only parked on a 429.
// A hard cap on requests per provider per UTC day, and the level at which we park instead of
// running into the wall mid-build. The cap is the owner's number; the park level is a fraction of
// it, so a build never starts with less than the margin left.
const dailyCap = () => Number(process.env.IA_DAILY_REQUEST_CAP || 0);
const parkAt = () => {
  const cap = dailyCap();
  if (!cap) return 0;
  return Number(process.env.IA_CAP_PARK_AT || Math.floor(cap * 0.8));
};

const DEFAULTS = {
  groq: { calls: null, tokens: null },
  gemini: { calls: null, tokens: null },
  cloudflare: { calls: null, tokens: null },
  openrouter: { calls: 1000, tokens: null },
};

const config = () => {
  try {
    const raw = process.env.IA_BUDGET_JSON;
    if (!raw) return {};
    return JSON.parse(raw);
  } catch {
    return {};
  }
};

const budgetFor = (provider, model) => {
  const cfg = config();
  const key = provider + ':' + model;
  return { ...(DEFAULTS[provider] || { calls: null, tokens: null }), ...(cfg[provider] || {}), ...(cfg[key] || {}) };
};

// The day key follows the time it is asked about, not the wall clock: a caller that asks about a
// past day must get that day's empty record, not today's with its numbers hidden behind a key that
// never matches.
const empty = (now = Date.now()) => ({ day: dayKey(now), used: {}, parked: {} });

export function load(now = Date.now()) {
  const day = dayKey(now);
  let s;
  try { s = JSON.parse(fs.readFileSync(storePath(), 'utf8')); } catch { s = null; }
  if (!s || s.day !== day) return empty(now);
  s.used = s.used || {};
  s.parked = s.parked || {};
  return s;
}

function save(state) {
  try {
    fs.mkdirSync(path.dirname(storePath()), { recursive: true });
    fs.writeFileSync(storePath(), JSON.stringify(state));
  } catch { /* a budget file that cannot be written must not break a call */ }
}

const key = (provider, model) => provider + ':' + model;

export function used(provider, model, now = Date.now()) {
  const s = load(now);
  return s.used[key(provider, model)] || { calls: 0, tokens: 0 };
}

export function remaining(provider, model, now = Date.now()) {
  const b = budgetFor(provider, model);
  const u = used(provider, model, now);
  return {
    calls: b.calls == null ? null : Math.max(0, b.calls - u.calls),
    tokens: b.tokens == null ? null : Math.max(0, b.tokens - u.tokens),
  };
}

// The share a provider may spend right now: what it has left divided by the hours left in the UTC
// day, so one morning build cannot eat the whole day and leave the afternoon with nothing.
export function shareNow(provider, model, now = Date.now()) {
  const r = remaining(provider, model, now);
  const d = new Date(now);
  const hoursLeft = Math.max(0.25, 24 - (d.getUTCHours() + d.getUTCMinutes() / 60));
  return {
    calls: r.calls == null ? null : r.calls / hoursLeft,
    tokens: r.tokens == null ? null : r.tokens / hoursLeft,
    hoursLeft,
  };
}

// Refuse before sending. estimate is what this call is expected to cost; a call with no configured
// budget is allowed, and an estimate larger than what is left is refused rather than trimmed.
// Requests spent today on a provider, summed over every model on it.
export function dailyUsed(provider, now = Date.now()) {
  const s = load(now);
  let n = 0;
  for (const [k, v] of Object.entries(s.used)) if (k.startsWith(provider + ':')) n += Number(v.calls || 0);
  return n;
}

export function check(provider, model, estimate = {}, now = Date.now()) {
  const p = parked(provider, model, now);
  if (p) return { ok: false, why: `parked until ${new Date(p.until).toISOString()} (${p.reason})` };
  const cap = dailyCap();
  const at = parkAt();
  if (cap && at) {
    const used = dailyUsed(provider, now);
    if (used >= at) return { ok: false, why: `daily cap: ${used} of ${cap} requests spent today, parked at ${at}` };
  }
  const r = remaining(provider, model, now);
  const needCalls = estimate.calls == null ? 1 : estimate.calls;
  const needTokens = estimate.tokens == null ? 0 : estimate.tokens;
  if (r.calls != null && needCalls > r.calls) return { ok: false, why: `needs ${needCalls} calls, ${r.calls} left today` };
  if (r.tokens != null && needTokens > r.tokens) return { ok: false, why: `needs ${needTokens} tokens, ${r.tokens} left today` };
  return { ok: true };
}

export function spend(provider, model, usage = {}, now = Date.now()) {
  const s = load(now);
  const k = key(provider, model);
  const u = s.used[k] || { calls: 0, tokens: 0 };
  u.calls += 1;
  u.tokens += Number((usage && (usage.total_tokens || usage.totalTokens || usage.total)) || 0);
  s.used[k] = u;
  save(s);
  return u;
}

export function park(provider, model, ms, reason = 'rate limited', now = Date.now()) {
  const s = load(now);
  const until = now + Math.max(1000, Number(ms) || 0);
  s.parked[key(provider, model)] = { until, reason: String(reason).slice(0, 120) };
  save(s);
  return until;
}

export function parked(provider, model, now = Date.now()) {
  const s = load(now);
  const p = s.parked[key(provider, model)];
  if (!p) return null;
  return p.until > now ? p : null;
}

export function unpark(provider, model, now = Date.now()) {
  const s = load(now);
  delete s.parked[key(provider, model)];
  save(s);
}

// Before a build: sum what every provider in the chain has left. Under 1.5x the build estimate the
// build is queued instead of half-built.
export function preBuild(estimateTokens, chain, now = Date.now()) {
  let left = 0;
  let configured = 0;
  for (const { provider, model } of chain || []) {
    const r = remaining(provider, model, now);
    if (r.tokens == null) continue;
    configured++;
    left += r.tokens;
  }
  if (!configured) return { ok: true, left: null, need: estimateTokens * 1.5, why: 'no token budgets configured' };
  const need = Math.round(estimateTokens * 1.5);
  return { ok: left >= need, left, need, why: left >= need ? 'enough' : `${left} tokens left against ${need} needed (1.5x ${estimateTokens})` };
}

// Retry-after in milliseconds from a 429 response, falling back to a reset hint, then to a default.
export function retryAfterMs(headers, body, fallback = 60000) {
  const h = headers && typeof headers.get === 'function' ? headers.get('retry-after') : null;
  const secs = Number(h);
  if (Number.isFinite(secs) && secs > 0) return secs * 1000;
  const m = /retry[- ]after[^0-9]{0,12}(\d+(?:\.\d+)?)\s*(s|sec|seconds|ms)?/i.exec(String(body || ''));
  if (m) {
    const n = Number(m[1]);
    return /ms/i.test(m[2] || '') ? n : n * 1000;
  }
  const reset = /reset[^0-9]{0,20}(\d+(?:\.\d+)?)\s*(s|sec|seconds|min|minutes)/i.exec(String(body || ''));
  if (reset) return Number(reset[1]) * (/min/i.test(reset[2]) ? 60000 : 1000);
  return fallback;
}
