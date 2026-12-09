import { gzipSync, gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { db } from './db.js';

const URL_ = process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;
const LEGACY_KEY = 'ia:snapshot';
const P = 'ia:v2:';
const CHUNK_CHARS = Number(process.env.IA_PERSIST_CHUNK) || 400000;
const MAX_REQUEST = 8 * 1024 * 1024;
const TABLES = ['users', 'sessions', 'assignments', 'sims', 'sim_versions', 'resources', 'events', 'meta', 'rooms', 'challenges', 'collab', 'jobs'];
export const enabled = !!(URL_ && TOKEN);

import { alert } from './log.js';
const state = { lastOkAt: 0, lastErrorAt: 0, lastError: '', failures: 0, lastWrites: 0, chunks: 0 };
export const status = () => ({ enabled, ...state, ageSec: state.lastOkAt ? Math.round((Date.now() - state.lastOkAt) / 1000) : null });

const known = new Map();
let manifestHash = '';
let saving = null;
let blocked = false;
export const block = () => { blocked = true; };

async function call(path, body) {
  const r = await fetch(URL_ + path, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok && !Array.isArray(j)) throw new Error(j.error || 'upstash ' + r.status);
  return j;
}
async function cmd(args) {
  const j = await call('', args);
  if (j.error) throw new Error(j.error);
  return j.result;
}
async function pipeline(cmds) {
  if (!cmds.length) return [];
  const j = await call('/pipeline', cmds);
  const bad = j.find((x) => x.error);
  if (bad) throw new Error(bad.error);
  return j.map((x) => x.result);
}

const sha = (s) => createHash('sha1').update(s).digest('hex');
const tick = () => new Promise((r) => setImmediate(r));

function chunkRows(rows) {
  const out = []; let cur = []; let size = 0;
  for (const row of rows) {
    const s = JSON.stringify(row);
    if (cur.length && size + s.length > CHUNK_CHARS) { out.push(cur); cur = []; size = 0; }
    cur.push(row); size += s.length;
  }
  if (cur.length || !out.length) out.push(cur);
  return out;
}

async function collect() {
  const items = []; const counts = {};
  for (const t of TABLES) {
    const chunks = chunkRows(db.prepare(`SELECT * FROM ${t}`).all());
    counts[t] = chunks.length;
    chunks.forEach((rows, i) => { const s = JSON.stringify(rows); items.push({ key: `${P}${t}:${i}`, json: s, hash: sha(s) }); });
    await tick();
  }
  return { items, counts };
}

export async function restore() {
  if (!enabled) return false;
  const have = db.prepare('SELECT COUNT(*) n FROM assignments').get().n + db.prepare('SELECT COUNT(*) n FROM users').get().n;
  if (have) return false;
  const man = await cmd(['GET', P + 'manifest']);
  let data = null;
  if (man) {
    const m = JSON.parse(man);
    data = {};
    for (const t of TABLES) {
      data[t] = [];
      const n = m.tables?.[t] || 0;
      const vals = n ? await pipeline(Array.from({ length: n }, (_, i) => ['GET', `${P}${t}:${i}`])) : [];
      for (const v of vals) {
        if (!v) throw new Error(`snapshot chunk missing for ${t}`);
        data[t].push(...JSON.parse(gunzipSync(Buffer.from(v, 'base64')).toString()));
      }
    }
  } else {
    const v = await cmd(['GET', LEGACY_KEY]);
    if (!v) return false;
    data = JSON.parse(gunzipSync(Buffer.from(v, 'base64')).toString());
  }
  db.exec('BEGIN');
  try {
    for (const t of TABLES) {
      for (const row of data[t] || []) {
        const cols = Object.keys(row);
        db.prepare(`INSERT OR REPLACE INTO ${t}(${cols.join(',')}) VALUES(${cols.map(() => '?').join(',')})`).run(...cols.map((c) => row[c]));
      }
    }
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  return true;
}

async function doSave() {
  const { items, counts } = await collect();
  const changed = items.filter((it) => known.get(it.key) !== it.hash);
  const prevManifest = manifestHash;
  const manifest = JSON.stringify({ v: 2, tables: counts });
  const mh = sha(manifest);
  if (!changed.length && mh === prevManifest) { state.lastOkAt = Date.now(); state.lastWrites = 0; state.chunks = items.length; return false; }
  let batch = []; let size = 0; let writes = 0;
  const flush = async () => { if (batch.length) { await pipeline(batch); writes += batch.length; batch = []; size = 0; } };
  for (const it of changed) {
    const z = gzipSync(it.json).toString('base64');
    if (z.length > MAX_REQUEST) throw new Error(`chunk ${it.key} is ${z.length} chars, over the limit`);
    if (size + z.length > MAX_REQUEST) await flush();
    batch.push(['SET', it.key, z]); size += z.length;
  }
  await flush();
  const old = JSON.parse((await cmd(['GET', P + 'manifest'])) || '{"tables":{}}').tables || {};
  const stale = [];
  for (const t of TABLES) for (let i = counts[t]; i < (old[t] || 0); i++) stale.push(['DEL', `${P}${t}:${i}`]);
  await cmd(['SET', P + 'manifest', manifest]);
  if (stale.length) await pipeline(stale).catch(() => {});
  for (const it of changed) known.set(it.key, it.hash);
  manifestHash = mh;
  state.lastOkAt = Date.now(); state.lastWrites = writes + 1; state.chunks = items.length;
  return true;
}

export function save() {
  if (!enabled || blocked) return Promise.resolve(false);
  if (saving) return saving;
  saving = doSave().catch((e) => {
    state.failures++; state.lastErrorAt = Date.now(); state.lastError = String(e.message).slice(0, 200);
    console.error(JSON.stringify({ level: 'error', msg: 'persist save failed', error: state.lastError, failures: state.failures }));
    if (state.failures >= 3 && state.failures % 3 === 0) alert('persist', `saving to Redis has failed ${state.failures} times: ${state.lastError}`);
    throw e;
  }).finally(() => { saving = null; });
  return saving;
}

export function start(ms = 30000) {
  if (!enabled) return;
  setInterval(() => { save().catch(() => {}); }, ms).unref();
  const flush = () => { save().catch(() => {}).finally(() => process.exit(0)); };
  process.once('SIGTERM', flush);
}
