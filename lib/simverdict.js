// The verdict on a sim, bound to the exact sim it is about.
//
// The check runs in the teacher's own browser, which means the server never sees the run. What it can
// do is refuse to believe a verdict that is not about the bytes it is holding: the page sends back the
// hash of the sim it ran and a nonce the server issued for that assignment, and the server recomputes
// the hash of the stored HTML and compares.
//
// That does not make a forged client impossible in principle, because the client holds the sim. It
// makes it useless: a forged verdict only serves a sim to the person who forged it.
import { createHash } from 'node:crypto';

export const simHash = (html) => 'sha256:' + createHash('sha256').update(String(html || ''), 'utf8').digest('hex');

const NONCE_TTL_MS = 30 * 60 * 1000;
const nonces = new Map(); // `${aid}/${sid}` -> { nonce, at }

export function issueNonce(aid, sid, now = Date.now()) {
  const nonce = createHash('sha256').update(String(aid) + ':' + String(sid) + ':' + now + ':' + Math.random()).digest('hex').slice(0, 32);
  nonces.set(aid + '/' + sid, { nonce, at: now });
  return nonce;
}

export function nonceOk(aid, sid, nonce, now = Date.now()) {
  const rec = nonces.get(aid + '/' + sid);
  if (!rec || !nonce) return false;
  if (now - rec.at > NONCE_TTL_MS) { nonces.delete(aid + '/' + sid); return false; }
  return rec.nonce === nonce;
}

export function consumeNonce(aid, sid) { nonces.delete(aid + '/' + sid); }

// A verdict is accepted only when it is about the stored bytes, carries a live nonce for this sim,
// and says something definite. `problems` are the checker's own strings.
export function readVerdict(body, storedHtml, aid, sid, now = Date.now()) {
  const b = body || {};
  const hash = String(b.hash || '');
  if (!hash) return { ok: false, why: 'no sim hash in the verdict' };
  if (hash !== simHash(storedHtml)) return { ok: false, why: 'the verdict is about a different sim than the one stored' };
  if (!nonceOk(aid, sid, String(b.nonce || ''), now)) return { ok: false, why: 'the verdict has no live nonce for this sim' };
  if (!Array.isArray(b.problems)) return { ok: false, why: 'the verdict carries no problem list' };
  const problems = b.problems.map((x) => String(x || '')).filter(Boolean).slice(0, 40);
  const notes = Array.isArray(b.notes) ? b.notes.map((x) => String(x || '')).filter(Boolean).slice(0, 20) : [];
  // A check that could not run is not a failed sim. It is recorded as unknown, which the gate
  // refuses exactly like a missing verdict, so nothing unverified is served, but the teacher is
  // told their browser could not run the check rather than that their simulation is broken.
  const couldNotRun = b.couldNotRun === true;
  return { ok: true, verdict: couldNotRun ? 'unknown' : (problems.length ? 'fail' : 'pass'), hash, problems, notes, at: now, couldNotRun };
}
