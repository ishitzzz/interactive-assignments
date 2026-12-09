const buckets = new Map();

export function clientIp(req) {
  const hops = Number(process.env.IA_PROXY_HOPS ?? 1);
  const cf = String(req.headers['cf-connecting-ip'] || '').trim();
  if (hops > 0 && cf) return cf;
  const xff = String(req.headers['x-forwarded-for'] || '').split(',').map((x) => x.trim()).filter(Boolean);
  if (hops > 0 && xff.length) return xff[Math.max(0, xff.length - hops)];
  return req.socket.remoteAddress || 'unknown';
}

export function overLimit(key, max, win) {
  const now = Date.now();
  const a = (buckets.get(key) || []).filter((t) => now - t < win);
  a.push(now);
  buckets.set(key, a.length > max * 2 ? a.slice(-max * 2) : a);
  buckets.get(key).win = win;
  return a.length > max;
}

export function purgeLimits() {
  const now = Date.now();
  for (const [k, a] of buckets) {
    const w = a.win || 3600000;
    if (!a.length || now - a[a.length - 1] > w) buckets.delete(k);
  }
  return buckets.size;
}

setInterval(purgeLimits, 600000).unref();
