import { scryptSync, scrypt, randomBytes, timingSafeEqual } from 'node:crypto';
import { db, newId } from './db.js';

export function hashPw(pw) { const salt = randomBytes(16); return salt.toString('hex') + ':' + scryptSync(pw, salt, 64).toString('hex'); }
export function checkPw(pw, stored) {
  const [s, h] = String(stored).split(':'); if (!s || !h) return false;
  const a = scryptSync(pw, Buffer.from(s, 'hex'), 64), b = Buffer.from(h, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}
const scryptAsync = (pw, salt) => new Promise((res, rej) => scrypt(pw, salt, 64, (e, k) => (e ? rej(e) : res(k))));
export async function hashPwAsync(pw) { const salt = randomBytes(16); return salt.toString('hex') + ':' + (await scryptAsync(String(pw).slice(0, 200), salt)).toString('hex'); }
export async function checkPwAsync(pw, stored) {
  const [s, h] = String(stored).split(':'); if (!s || !h) return false;
  const a = await scryptAsync(String(pw).slice(0, 200), Buffer.from(s, 'hex')), b = Buffer.from(h, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}
const DAY = 864e5;
export function signup(email, name, pw, hashed) {
  email = String(email || '').trim().toLowerCase(); name = String(name || '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Enter a valid email');
  if (!name) throw new Error('Enter your name');
  if (String(pw || '').length < 8) throw new Error('Password must be at least 8 characters');
  if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email)) throw new Error('That email already has an account. Log in instead.');
  const id = newId(6);
  db.prepare('INSERT INTO users(id,email,name,pw,created_at) VALUES(?,?,?,?,?)').run(id, email, name, hashed || hashPw(pw), Date.now());
  return id;
}
export function login(email, pw) {
  const u = db.prepare('SELECT * FROM users WHERE email=?').get(String(email || '').trim().toLowerCase());
  if (!u || !checkPw(String(pw || ''), u.pw)) throw new Error('Wrong email or password');
  return u.id;
}
export function startSession(userId) {
  const t = randomBytes(24).toString('hex');
  db.prepare('INSERT INTO sessions(token,user_id,exp) VALUES(?,?,?)').run(t, userId, Date.now() + 30 * DAY);
  return t;
}
export const cookieFor = (t, secure) => `ia_sess=${t}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${30 * 86400}${secure ? '; Secure' : ''}`;
export const clearCookie = 'ia_sess=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0';
export function userFrom(req) {
  const m = /(?:^|;\s*)ia_sess=([a-f0-9]+)/.exec(req.headers.cookie || ''); if (!m) return null;
  const s = db.prepare('SELECT user_id, exp FROM sessions WHERE token=?').get(m[1]);
  if (!s || s.exp < Date.now()) return null;
  return db.prepare('SELECT id,email,name FROM users WHERE id=?').get(s.user_id) || null;
}
export const endSession = (req) => { const m = /(?:^|;\s*)ia_sess=([a-f0-9]+)/.exec(req.headers.cookie || ''); if (m) db.prepare('DELETE FROM sessions WHERE token=?').run(m[1]); };
export async function loginAsync(email, pw) {
  const u = db.prepare('SELECT * FROM users WHERE email=?').get(String(email || '').trim().toLowerCase());
  if (!u || !(await checkPwAsync(String(pw || ''), u.pw))) throw new Error('Wrong email or password');
  return u.id;
}
export function purgeSessions() { return db.prepare('DELETE FROM sessions WHERE exp < ?').run(Date.now()).changes; }
