const wrap = (level, orig) => (...a) => {
  const first = a[0];
  if (typeof first === 'string' && first.startsWith('{') && a.length === 1) return orig(first);
  const msg = a.map((x) => (x instanceof Error ? x.message : typeof x === 'string' ? x : JSON.stringify(x))).join(' ').slice(0, 1000);
  orig(JSON.stringify({ ts: new Date().toISOString(), level, msg }));
};

export function jsonLogs() {
  if (process.env.IA_TEXT_LOGS) return;
  console.log = wrap('info', console.log.bind(console));
  console.warn = wrap('warn', console.warn.bind(console));
  console.error = wrap('error', console.error.bind(console));
}

const lastSent = new Map();
export async function alert(key, text) {
  const url = process.env.IA_ALERT_URL;
  console.error(JSON.stringify({ ts: new Date().toISOString(), level: 'alert', key, msg: text }));
  if (!url) return false;
  const now = Date.now();
  if (now - (lastSent.get(key) || 0) < 30 * 60000) return false;
  lastSent.set(key, now);
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'AssignLoop: ' + text, content: 'AssignLoop: ' + text }), signal: AbortSignal.timeout(8000) });
    return r.ok;
  } catch { return false; }
}
