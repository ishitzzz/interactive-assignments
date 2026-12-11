// LLM gateway for AssignLoop. Replaces the sequential fallback in lib/llm.js when IA_GATEWAY=1.
// No dependencies. Persists metrics to SQLite (db passed in). See README-gateway.md.
import { createHash } from 'node:crypto';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = (o) => createHash('sha256').update(typeof o === 'string' ? o : JSON.stringify(o)).digest('hex').slice(0, 16);
export const PRIO = { helper: 0, lesson: 1, bank: 2, sim: 3, edit: 2 };

// provider endpoints. Overflow providers are OpenAI-compatible; model ids come from env so nothing here goes stale.
const PROVIDERS = {
  openrouter: { url: 'https://openrouter.ai/api/v1/chat/completions', key: () => process.env.OPENROUTER_API_KEY },
  groq: { url: 'https://api.groq.com/openai/v1/chat/completions', key: () => process.env.GROQ_API_KEY },
  gemini: { url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', key: () => process.env.GEMINI_API_KEY },
};
const parseModel = (m) => { const i = m.indexOf('|'); return i > 0 && PROVIDERS[m.slice(0, i)] ? { provider: m.slice(0, i), id: m.slice(i + 1) } : { provider: 'openrouter', id: m }; };

export class Gateway {
  constructor(o = {}) {
    this.db = o.db; this.models = o.models; this.overflow = o.overflow || [];
    this.urlOverride = o.url; this.keyOverride = o.key; this.scale = o.scale ?? 1; // scale: tests only
    this.rpm = o.rpm ?? 18; this.fgReserve = o.fgReserve ?? 5; this.dailyCap = o.dailyCap ?? 500; this.accountReserve = o.accountReserve ?? 50;
    this.maxBg = o.maxBg ?? 6; this.maxFg = o.maxFg ?? 8; // the 18/min limiter protects the free cap; a classroom of 8 asking at once must not queue behind a lane of 3 this.hedgeMs = o.hedgeMs ?? 3000;
    this.sent = []; this.q = []; this.lanes = { fg: 0, bg: 0 }; this.lastServed = new Map();
    this.health = new Map(); this.cache = new Map(); this.inflight = new Map(); this.cacheMax = o.cacheMax ?? 400;
    this.account = { remaining: null, at: 0 };
    this.ownToday = 0; this.ownDay = this.utcDay();
    this.mem = []; // fallback metrics if no db
    if (this.db) {
      this.db.exec(`CREATE TABLE IF NOT EXISTS llm_calls(id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, trace TEXT, kind TEXT, prio INTEGER, usr TEXT, model TEXT, provider TEXT, status INTEGER, ttft_ms INTEGER, total_ms INTEGER, ptok INTEGER, ctok INTEGER, cached_tok INTEGER, attempt INTEGER, hedge INTEGER, cache TEXT, err TEXT, pv TEXT);
        CREATE INDEX IF NOT EXISTS llm_ts ON llm_calls(ts);`);
      this.ownToday = this.db.prepare('SELECT count(*) n FROM llm_calls WHERE ts>=? AND provider=? AND status IS NOT NULL AND cache IS NOT ?').get(this.dayStart(), 'openrouter', 'hit').n;
    }
  }
  t(ms) { return ms / this.scale; }
  utcDay() { return Math.floor(Date.now() / 86400000); }
  dayStart() { return this.utcDay() * 86400000; }
  h(m) { let s = this.health.get(m); if (!s) this.health.set(m, (s = { until: 0, fails: 0, ewma: 3000, ew: { short: 3000, long: 30000 }, dead: false })); return s; }
  rec(r) { try { if (this.db) this.db.prepare('INSERT INTO llm_calls(ts,trace,kind,prio,usr,model,provider,status,ttft_ms,total_ms,ptok,ctok,cached_tok,attempt,hedge,cache,err,pv) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(Date.now(), r.trace, r.kind, r.prio ?? r.prioN, r.user, r.model || '', r.provider || '', r.status ?? null, r.ttft ?? null, r.total ?? null, r.ptok ?? null, r.ctok ?? null, r.cached ?? null, r.attempt ?? 1, r.hedge ? 1 : 0, r.cache || null, r.err ? String(r.err).slice(0, 200) : null, r.pv || ''); else { this.mem.push(r); if (this.mem.length > 500) this.mem.shift(); } } catch (e) { console.warn('[gw] metrics write failed', e.message); } }

  // ---- budget: own 500/day (persisted) + account-wide counter from GET /api/v1/key (reserve 50 for other systems)
  async syncAccount() {
    if (Date.now() - this.account.at < 3600e3 || this.urlOverride) return;
    this.account.at = Date.now();
    try { const r = await fetch('https://openrouter.ai/api/v1/key', { headers: { Authorization: `Bearer ${PROVIDERS.openrouter.key()}` }, signal: AbortSignal.timeout(8000) }); const j = (await r.json()).data; if (j?.free_model_daily_requests) this.account.remaining = j.free_model_daily_requests.remaining; } catch {}
  }
  budgetOk(provider) {
    if (provider !== 'openrouter') return true;
    if (this.utcDay() !== this.ownDay) { this.ownDay = this.utcDay(); this.ownToday = 0; }
    if (this.ownToday >= this.dailyCap) return false;
    if (this.account.remaining !== null && this.account.remaining <= this.accountReserve) return false;
    return true;
  }
  async slot(fg, provider) {
    if (provider !== 'openrouter') return;
    for (;;) {
      const now = Date.now(); this.sent = this.sent.filter((x) => now - x < this.t(60000));
      if (this.sent.length < (fg ? this.rpm : this.rpm - this.fgReserve)) { this.sent.push(now); this.ownToday++; if (this.account.remaining !== null) this.account.remaining--; return; }
      await sleep(Math.max(5, this.sent[0] + this.t(60000) - now + 5));
    }
  }
  // ---- model order: healthy and fast first; cooling models last; overflow providers after all openrouter models
  order(models = this.models, cls = 'short') {
    const now = Date.now(); const all = [...models, ...this.overflow].filter((m) => !this.h(m).dead);
    const score = (m) => (this.h(m).until > now ? 1e9 + this.h(m).until : this.h(m).ew[cls]);
    const main = models.filter((m) => all.includes(m)).sort((a, b) => score(a) - score(b));
    return [...main, ...this.overflow.filter((m) => all.includes(m))];
  }
  noteFail(m, status, retryAfterMs) {
    const s = this.h(m); s.fails++;
    if (status === 400 || status === 404) { s.dead = true; setTimeout(() => (s.dead = false), 3600e3).unref?.(); return; } // bad model id: park an hour
    if (retryAfterMs === undefined && status !== 429 && s.fails < 2) return;            // one blip is not an outage
    const base = retryAfterMs ?? Math.min(this.t(60000), this.t(2000) * 2 ** Math.min(s.fails - 1, 5));
    s.until = Date.now() + base * (0.5 + Math.random() * 0.5);                           // jitter
  }
  // ---- one streamed attempt on one model. Resolves {text, model, ttft, usage}
  async attempt(m, job, ctls, deadline, hedge, attemptNo) {
    const { provider, id } = parseModel(m); const P = PROVIDERS[provider];
    const key = this.keyOverride || P.key(); if (!key) { const e = new Error('no key for ' + provider); e.status = 0; e.skip = true; throw e; }
    if (!this.budgetOk(provider)) { const e = new Error('daily budget used'); e.budget = true; throw e; }
    await this.slot(job.fg, provider);
    const t0 = Date.now(); const ctl = new AbortController(); ctls.push(ctl);
    const ftMs = Math.min(this.t(job.fg ? 8000 : 25000), Math.max(1, deadline - t0)); const cut = deadline - t0 < this.t(job.fg ? 8000 : 25000);
    let ft = setTimeout(() => ctl.abort(), ftMs); let idle = null; const arm = () => { clearTimeout(idle); idle = setTimeout(() => ctl.abort(), this.t(30000)); };
    const done = setTimeout(() => ctl.abort(), Math.max(1, deadline - t0));
    const out = { trace: job.trace, kind: job.kind, prio: job.prioN, user: job.user, model: id, provider, attempt: attemptNo, hedge, pv: job.pv };
    try {
      const r = await fetch(this.urlOverride || P.url, { method: 'POST', signal: ctl.signal,
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(job.cacheable && provider === 'openrouter' ? { 'X-OpenRouter-Cache': 'true' } : {}), ...(job.session && provider === 'openrouter' ? { 'x-session-id': job.session } : {}) },
        body: JSON.stringify({ model: id, messages: job.messages, max_tokens: job.max_tokens, temperature: job.temperature, stream: true, stream_options: { include_usage: true }, ...(provider === 'openrouter' ? { reasoning: { enabled: false }, provider: { sort: 'latency' } } : {}) }) });
      out.status = r.status;
      if (!r.ok) { const ra = Number(r.headers.get('retry-after')) * 1000 || undefined; const e = new Error('HTTP ' + r.status); e.status = r.status; e.retryAfter = ra; try { e.body = (await r.text()).slice(0, 200); } catch {} throw e; }
      if ((r.headers.get('content-type') || '').includes('application/json')) { // cache hit or non-stream reply
        const j = await r.json(); const text = j?.choices?.[0]?.message?.content; if (!text) throw Object.assign(new Error('empty'), { status: 502 });
        clearTimeout(ft); clearTimeout(done); out.total = Date.now() - t0; out.ttft = out.total; out.cache = (r.headers.get('x-openrouter-cache-status') || '').toLowerCase() || null; this.rec(out); return { text, model: id, ttft: out.total, cache: out.cache };
      }
      const rd = r.body.getReader(); const dec = new TextDecoder(); let buf = '', text = '', usage = null, ttft = null; arm();
      for (;;) {
        const { done: dn, value } = await rd.read(); if (dn) break; arm(); buf += dec.decode(value, { stream: true });
        let i; while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
          if (!line.startsWith('data:') || line.includes('[DONE]')) continue;
          let j; try { j = JSON.parse(line.slice(5)); } catch { continue; }
          if (j.error) throw Object.assign(new Error(String(j.error.message || 'stream error')), { status: 502 });
          const d = j.choices?.[0]?.delta?.content; if (d) { if (ttft === null) { ttft = Date.now() - t0; clearTimeout(ft); } text += d; job.onToken?.(d); }
          if (j.usage) usage = j.usage;
        }
      }
      if (!text) throw Object.assign(new Error('empty'), { status: 502 });
      out.total = Date.now() - t0; out.ttft = ttft; out.ptok = usage?.prompt_tokens; out.ctok = usage?.completion_tokens; out.cached = usage?.prompt_tokens_details?.cached_tokens;
      const st = this.h(m); st.fails = 0; st.until = 0; st.ewma = st.ewma * 0.7 + out.total * this.scale * 0.3; st.ew[job.cls] = st.ew[job.cls] * 0.7 + out.total * this.scale * 0.3; // latency is tracked per call class: a 1s helper reply says nothing about a 9000-token lesson
      this.rec(out); return { text, model: id, ttft, usage };
    } catch (e) {
      const lost = ctls.lostHedge; // aborted because another attempt won
      if (!lost) { out.err = e.name === 'AbortError' ? (cut ? 'budget' : 'timeout') : e.message; out.total = Date.now() - t0; this.rec(out); }
      if (!lost && !e.budget && !e.skip && !(e.name === 'AbortError' && cut)) this.noteFail(m, e.status, e.retryAfter && this.t(e.retryAfter));
      throw e;
    } finally { clearTimeout(ft); clearTimeout(idle); clearTimeout(done); }
  }
  // ---- foreground (student helper): hedge to next model after 3s or at once on failure; canned reply at the budget
  runFg(job) {
    const order = this.order(job.models, job.cls); const deadline = Date.now() + this.t(25000); const ctls = []; const retried = new Set();
    return new Promise((resolve, reject) => {
      let finished = false, pending = 0, idx = 0, n = 0, timer = null, hedged = false;
      const end = (fn) => { if (finished) return; finished = true; clearTimeout(timer); clearTimeout(dl); ctls.lostHedge = true; ctls.forEach((c) => c.abort()); fn(); };
      const giveUp = (why) => end(() => job.fallback ? resolve({ text: job.fallback, model: 'canned', fallback: true }) : reject(new Error('gateway: ' + why)));
      const dl = setTimeout(() => giveUp('helper budget used'), Math.max(1, deadline - Date.now()));
      const go = () => {
        if (finished) return; clearTimeout(timer);
        if (idx >= order.length) { if (!pending) giveUp('all models failed'); return; }
        const m = order[idx++]; const isHedge = hedged; hedged = true; pending++; n++;
        this.attempt(m, job, ctls, deadline, isHedge, n).then((r) => end(() => resolve(r)), (e) => { pending--; if (e.budget) return giveUp('budget'); if (e.status >= 500 && e.status !== 429 && !retried.has(m)) { retried.add(m); order.splice(idx, 0, m); } go(); });
        timer = setTimeout(go, this.t(this.hedgeMs));
      };
      go();
    });
  }
  // ---- background: sweep models, then jittered pause, until the job budget ends
  async runBg(job) {
    const budget = this.t(job.budgetMs || 180000); let deadline = null, last, round = 0;
    while (!deadline || Date.now() < deadline) {
      const order = this.order(job.models, job.cls); const retried = new Set();
      for (let i = 0; i < order.length; i++) {
        const m = order[i]; if (!deadline) deadline = Date.now() + budget; if (Date.now() > deadline) break;
        try { return await this.attempt(m, job, [], deadline, false, ++round); }
        catch (e) { last = e; if (e.budget) throw new Error('gateway: daily free budget used, try again after 05:30 IST'); if (e.status >= 500 && e.status !== 429 && !retried.has(m) && this.h(m).until <= Date.now()) { retried.add(m); i--; } }
      }
      if (!deadline) deadline = Date.now() + budget;
      await sleep(Math.random() * this.t(Math.min(8000, 1000 * 2 ** Math.min(round, 4))));
    }
    throw new Error('gateway: budget exhausted: ' + (last?.message || 'n/a'));
  }
  // ---- queue with priority + least-recently-served user (room) fairness
  pump() {
    for (const lane of ['fg', 'bg']) {
      const cap = lane === 'fg' ? this.maxFg : this.maxBg;
      while (this.lanes[lane] < cap) {
        const c = this.q.filter((j) => (j.fg ? 'fg' : 'bg') === lane); if (!c.length) break;
        c.sort((a, b) => a.prioN - b.prioN || (this.lastServed.get(a.user) || 0) - (this.lastServed.get(b.user) || 0) || a.enq - b.enq);
        const job = c[0]; this.q.splice(this.q.indexOf(job), 1); this.lanes[lane]++; this.lastServed.set(job.user, Date.now());
        (job.fg ? this.runFg(job) : this.runBg(job)).then(job.resolve, job.reject).finally(() => { this.lanes[lane]--; this.pump(); });
      }
    }
  }
  /** call(messages, {kind, user, temperature, max_tokens, cacheable, session, fallback, onToken, pv, budgetMs}) -> {text, model} */
  async call(messages, o = {}) {
    this.syncAccount().catch(() => {}); // never block a call on the account counter
    const kind = o.kind || 'bank'; const prioN = PRIO[kind] ?? 2; const fg = prioN === 0;
    const job = { cls: (kind === 'lesson' || kind === 'sim') ? 'long' : 'short', models: o.models, messages, kind, prioN, fg, user: o.user || 'anon', temperature: o.temperature ?? 0.4, max_tokens: o.max_tokens ?? 4000, cacheable: !!o.cacheable, session: o.session, fallback: o.fallback, onToken: o.onToken, budgetMs: o.budgetMs, enq: Date.now(), trace: sha([messages, Date.now(), Math.random()]).slice(0, 10), pv: o.pv || sha(messages[0]?.content || '').slice(0, 8) };
    const key = sha({ messages, t: job.temperature, mt: job.max_tokens });
    if (job.cacheable && !job.onToken) {
      const hit = this.cache.get(key); if (hit) { this.cache.delete(key); this.cache.set(key, hit); this.rec({ ...job, model: hit.model, provider: 'local', status: 200, total: 0, ttft: 0, cache: 'hit' }); return { ...hit, cached: true }; }
      if (this.inflight.has(key)) return this.inflight.get(key);
    }
    const p = new Promise((resolve, reject) => { this.q.push({ ...job, resolve, reject }); this.pump(); });
    if (job.cacheable && !job.onToken) { this.inflight.set(key, p); p.finally(() => this.inflight.delete(key)).catch(() => {}); }
    const res = await p; if (job.cacheable && !res.fallback) { this.cache.set(key, res); if (this.cache.size > this.cacheMax) this.cache.delete(this.cache.keys().next().value); }
    return res;
  }
  /** keep the raw text of a call that later failed to parse, so a failure can be read, not guessed */
  saveRaw(kind, model, err, text) {
    try { if (this.db) { this.db.exec('CREATE TABLE IF NOT EXISTS llm_raw(id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, kind TEXT, model TEXT, err TEXT, len INTEGER, text TEXT)'); this.db.prepare('INSERT INTO llm_raw(ts,kind,model,err,len,text) VALUES(?,?,?,?,?,?)').run(Date.now(), kind || '', model || '', String(err).slice(0, 300), text.length, text.slice(0, 200000)); this.db.exec('DELETE FROM llm_raw WHERE id NOT IN (SELECT id FROM llm_raw ORDER BY id DESC LIMIT 50)'); } } catch (e) { console.warn('[gw] raw save failed', e.message); }
  }
  stats(sinceMs = 3600e3) {
    const rows = this.db ? this.db.prepare('SELECT * FROM llm_calls WHERE ts>=? ORDER BY ts').all(Date.now() - sinceMs) : this.mem;
    const pct = (a, p) => { a = a.filter((x) => x != null).sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))] : null; };
    const by = {}; for (const r of rows) { const k = r.kind; (by[k] ||= { calls: 0, errors: 0, r429: 0, hits: 0, ttft: [], total: [], models: {} }); const b = by[k]; b.calls++; if (r.err) b.errors++; if (r.status === 429) b.r429++; if (r.cache === 'hit') b.hits++; if (!r.err) { b.ttft.push(r.ttft_ms ?? r.ttft); b.total.push(r.total_ms ?? r.total); b.models[r.model] = (b.models[r.model] || 0) + 1; } }
    const kinds = Object.fromEntries(Object.entries(by).map(([k, b]) => [k, { calls: b.calls, errors: b.errors, r429: b.r429, cache_hits: b.hits, ttft_p50: pct(b.ttft, .5), ttft_p95: pct(b.ttft, .95), total_p50: pct(b.total, .5), total_p95: pct(b.total, .95), models: b.models }]));
    return { window_s: sinceMs / 1000, own_today: this.ownToday, own_cap: this.dailyCap, account_remaining: this.account.remaining, queue: this.q.length, health: Object.fromEntries([...this.health].map(([m, s]) => [m, { fails: s.fails, cooling_s: Math.max(0, Math.round((s.until - Date.now()) / 1000)), ewma_ms: Math.round(s.ewma), parked: s.dead }])), kinds };
  }
}
