// Per-call counter for every model call the app makes, so "how did the day's calls go"
// is a number and not a guess. Instrumentation only: it never changes a call or its result.
import fs from 'node:fs';
import path from 'node:path';

const dir = () => path.join(process.env.IA_DATA_DIR || 'data', 'usage');
const day = (d = new Date()) => d.toISOString().slice(0, 10);

export function count(kind, provider, model, ok, ms, note = '', tokens = null) {
  try {
    const d = dir();
    fs.mkdirSync(d, { recursive: true });
    fs.appendFileSync(path.join(d, 'usage-' + day() + '.jsonl'),
      JSON.stringify({ ts: new Date().toISOString(), kind, provider, model: String(model || ''), ok: !!ok, ms: ms || 0, note: String(note || '').slice(0, 120), tokens: tokens || null }) + '\n');
  } catch { /* a counter must never break the call it counts */ }
}

export function usageToday(dateStr) {
  const d = dateStr || day();
  const out = { day: d, total: 0, ok: 0, failed: 0, ms: 0, tokens: 0, emptyPaid: 0, by: {} };
  let txt = '';
  try { txt = fs.readFileSync(path.join(dir(), 'usage-' + d + '.jsonl'), 'utf8'); } catch { return out; }
  for (const line of txt.split('\n')) {
    if (!line.trim()) continue;
    let r; try { r = JSON.parse(line); } catch { continue; }
    out.total++; out.ms += r.ms || 0;
    const tk = Number((r.tokens && (r.tokens.total_tokens || r.tokens.totalTokens || r.tokens.total)) || 0);
    out.tokens += tk;
    if (!r.ok && tk) out.emptyPaid += tk;
    r.ok ? out.ok++ : out.failed++;
    const k = r.kind + '/' + r.provider + '/' + (r.model || '-');
    const b = out.by[k] || (out.by[k] = { n: 0, ok: 0, failed: 0, ms: 0, tokens: 0 });
    b.n++; b.ms += r.ms || 0; b.tokens += tk; r.ok ? b.ok++ : b.failed++;
  }
  return out;
}
