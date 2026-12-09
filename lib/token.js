import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { db } from './db.js';

let secret = null;
function key() {
  if (secret) return secret;
  secret = process.env.IA_TOKEN_SECRET || db.prepare("SELECT v FROM meta WHERE k='token_secret'").get()?.v;
  if (!secret) { secret = randomBytes(24).toString('hex'); db.prepare("INSERT OR REPLACE INTO meta(k,v) VALUES('token_secret',?)").run(secret); }
  return secret;
}

export const stats = { ok: 0, bad: 0, issued: 0 };
export const enforcing = () => process.env.IA_TOKEN_ENFORCE === '1';

export const tokenFor = (room, name) => createHmac('sha256', key()).update(room + '\n' + name).digest('hex').slice(0, 32);

export function verify(room, name, tok) {
  const want = Buffer.from(tokenFor(room, name)); const got = Buffer.from(String(tok || ''));
  return want.length === got.length && timingSafeEqual(want, got);
}

export function gate(st, who, tok) {
  if (!st.tokd || !st.tokd[who]) return null;
  if (verify(st.id, who, tok)) { stats.ok++; return null; }
  stats.bad++;
  return enforcing() ? { status: 403, error: 'This name is already in use in this room on another device.' } : null;
}

export function issue(st, who) {
  st.tokd = st.tokd || {};
  if (st.tokd[who]) return null;
  st.tokd[who] = 1; stats.issued++;
  return tokenFor(st.id, who);
}
