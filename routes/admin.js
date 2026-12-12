// A read-only view of today's model usage, so the number can be read without shell access on the
// host and without changing anything on the account. Behind the demo teacher key, because a public
// counter is a free map of the product's limits.
import { db } from '../lib/db.js';
import { json } from '../lib/shared.js';
import * as budget from '../lib/budget.js';
import { DEMO } from '../lib/seed.js';
import { usageToday, usageWindow } from '../lib/usage.js';

export default async function (req, res, u, p) {
  if (p !== '/api/admin/llm') return false;
  if (req.method !== 'GET') return json(res, 405, { error: 'read only' });
  const key = u.searchParams.get('key') || req.headers['x-demo-key'] || '';
  if (!key || key !== DEMO.key) return json(res, 403, { error: 'not allowed' });
  const dayStart = Math.floor(Date.now() / 86400000) * 86400000;
  let providers = [];
  try {
    providers = db.prepare("SELECT provider, count(*) n, sum(case when status is null or status < 400 then 1 else 0 end) answered FROM llm_calls WHERE ts >= ? GROUP BY provider ORDER BY n DESC").all(dayStart);
  } catch (e) { providers = [{ provider: 'unreadable', n: 0, note: String(e.message || '').slice(0, 120) }]; }
  const st = budget.load();
  const parked = Object.entries(st.parked || {}).map(([lane, v]) => ({ lane, until: new Date(v.until).toISOString(), reason: v.reason }));
  const cap = Number(process.env.IA_DAILY_REQUEST_CAP || 0) || null;
  // Tokens, not just call counts: what a build costs has to be readable from outside the host.
  // ?from=<epoch ms>&to=<epoch ms> totals one build's calls; without them, the whole day.
  let usage = null;
  try {
    const from = Number(u.searchParams.get('from')) || 0;
    const to = Number(u.searchParams.get('to')) || 0;
    usage = from ? usageWindow(from, to || Date.now()) : usageToday();
  } catch (e) { usage = { error: String(e.message || e).slice(0, 160) }; }
  return json(res, 200, {
    day: new Date(dayStart).toISOString(),
    usage,
    cap,
    parkAt: Number(process.env.IA_CAP_PARK_AT || 0) || (cap ? Math.floor(cap * 0.8) : null),
    total: providers.reduce((s, r) => s + Number(r.n || 0), 0),
    providers,
    parked,
  });
}
